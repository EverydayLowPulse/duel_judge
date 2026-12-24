/**
 * 小さな評価セットのランナー。
 *
 * 使い方:
 *   npx tsx scripts/run-eval.ts              # 一覧＋JSON検証のみ
 *   npx tsx scripts/run-eval.ts --full       # runJudge まで実行して自動採点
 *   npx tsx scripts/run-eval.ts --id=xxx     # 1件だけ（--full と併用可）
 *   npx tsx scripts/run-eval.ts --full --hide-source
 *                                            # 元の記事を見せずに解かせる（source_qa_ids がある問題だけ）
 *
 * 自動採点は補助。最終の正誤は docs/evaluation.md どおり人手。
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { confirmedCardsOf } from "../src/lib/eval/confirmedCards";
import { judgeConclusion } from "../src/lib/eval/judgeConclusion";
import { scoreAnswer, type EvalGold } from "../src/lib/eval/scoreAnswer";
import { runJudge } from "../src/lib/judge/runJudge";
import type { JudgeResponse } from "../src/lib/judge/types";

type EvalCase = {
  id: string;
  set: "A" | "B";
  question: string;
  /** 本番の画面でユーザーが選ぶカード。なければ [] */
  confirmed_cards: Array<{ card_id: string; mention: string }>;
  gold: EvalGold;
  /** 元になった公式Q&Aと、ほぼ同じ質問の記事のID。--hide-source で外す */
  source_qa_ids?: string[];
  notes?: string;
};

type AutoScore = {
  id: string;
  ok: boolean;
  conclusionOk: boolean;
  kind: string;
  failures: string[];
  conclusionPreview?: string;
  llm?: string;
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EVAL_DIR = path.join(ROOT, "docs", "eval");

async function loadCases(filterId?: string): Promise<EvalCase[]> {
  const files = (await readdir(EVAL_DIR))
    .filter((f) => f.endsWith(".json"))
    .sort();
  const cases: EvalCase[] = [];
  for (const file of files) {
    const raw = JSON.parse(
      await readFile(path.join(EVAL_DIR, file), "utf8"),
    ) as EvalCase;
    if (!raw.id || !raw.question || !raw.gold) {
      throw new Error(`${file}: id/question/gold が必須`);
    }
    confirmedCardsOf(raw); // 指定漏れを、LLM を呼ぶ前に見つける
    if (filterId && raw.id !== filterId) continue;
    cases.push(raw);
  }
  return cases;
}

async function scoreCase(
  c: EvalCase,
  result: JudgeResponse,
  hiddenQaIds: string[],
): Promise<AutoScore> {
  if (result.kind !== "answer") {
    return {
      id: c.id,
      ok: false,
      conclusionOk: false,
      kind: result.kind,
      failures: [`kind=${result.kind}（answer 期待）`],
      llm: result.kind === "withhold" ? result.debug?.llm : undefined,
    };
  }
  const conclusion = await judgeConclusion({
    question: c.question,
    goldSummary: c.gold.conclusion_summary,
    conclusion: result.answer.conclusion,
  });
  return {
    id: c.id,
    kind: result.kind,
    ...scoreAnswer({
      gold: c.gold,
      answer: result.answer,
      conclusion,
      hiddenQaIds,
    }),
    conclusionPreview: result.answer.conclusion.slice(0, 120),
    llm: result.debug?.llm,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const full = args.includes("--full");
  const hideSource = args.includes("--hide-source");
  const idArg = args.find((a) => a.startsWith("--id="));
  const filterId = idArg?.slice("--id=".length);

  const loaded = await loadCases(filterId);
  const cases = hideSource
    ? loaded.filter((c) => (c.source_qa_ids ?? []).length > 0)
    : loaded;
  if (cases.length === 0) {
    console.error(
      loaded.length > 0
        ? "source_qa_ids のある問題がない"
        : filterId
          ? `no case id=${filterId}`
          : "no eval cases",
    );
    process.exit(1);
  }

  console.log(`eval cases: ${cases.length} under docs/eval/`);
  for (const c of cases) {
    console.log(
      `  [${c.set}] ${c.id} — ${c.question.slice(0, 40)}${c.question.length > 40 ? "…" : ""}`,
    );
  }

  if (!full) {
    console.log("\nJSON OK. 全文判定は: npx tsx scripts/run-eval.ts --full");
    return;
  }

  // PowerShell Tee-Object は UTF-16 になりがちなので、ランナー側でも UTF-8 ログを残す
  // 2つの条件の点数を混ぜないよう、ログも分ける
  const logPath = path.join(
    ROOT,
    "temp",
    hideSource ? "eval-full-run-hidden.txt" : "eval-full-run.txt",
  );
  const logLines: string[] = [];
  const log = (line: string) => {
    console.log(line);
    logLines.push(line);
  };

  log(`\n--full: runJudge …（元の記事: ${hideSource ? "見せない" : "見せる"}）`);
  const scores: AutoScore[] = [];
  for (const c of cases) {
    process.stdout.write(`→ ${c.id} … `);
    try {
      const hiddenQaIds = hideSource ? (c.source_qa_ids ?? []) : [];
      const result = await runJudge(
        { question: c.question, confirmedCards: confirmedCardsOf(c) },
        { excludeQaIds: hiddenQaIds },
      );
      const score = await scoreCase(c, result, hiddenQaIds);
      scores.push(score);
      const status = score.ok ? "PASS" : `FAIL (${score.failures.join("; ")})`;
      console.log(status);
      logLines.push(`→ ${c.id} … ${status}`);
      if (score.conclusionPreview) {
        const line = `   結論: ${score.conclusionPreview}`;
        console.log(line);
        logLines.push(line);
      }
      if (score.llm) {
        const line = `   モデル: ${score.llm}`;
        console.log(line);
        logLines.push(line);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      scores.push({
        id: c.id,
        ok: false,
        conclusionOk: false,
        kind: "error",
        failures: [message.slice(0, 200)],
      });
      console.log(`ERROR ${message.slice(0, 120)}`);
      logLines.push(`→ ${c.id} … ERROR ${message.slice(0, 120)}`);
    }
  }

  const passed = scores.filter((s) => s.ok).length;
  const conclusionMatched = scores.filter((s) => s.conclusionOk).length;
  log(`\n結論の一致: ${conclusionMatched}/${scores.length}`);
  log(`出典と確信度も含めた合格: ${passed}/${scores.length}`);
  log("※ 最終判定は人手。結論の一致は LLM が模範解答と比べた結果。");
  await writeFile(logPath, logLines.join("\n") + "\n", "utf8");
  console.log(`log: ${logPath}`);
  if (passed < scores.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
