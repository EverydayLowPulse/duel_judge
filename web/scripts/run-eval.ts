/**
 * 小さな評価セットのランナー。
 *
 * 使い方:
 *   npx tsx scripts/run-eval.ts              # 一覧＋JSON検証のみ
 *   npx tsx scripts/run-eval.ts --full       # runJudge まで実行して自動採点
 *   npx tsx scripts/run-eval.ts --id=xxx     # その問題だけ（カンマ区切りで複数。--full と併用可）
 *   npx tsx scripts/run-eval.ts --full --hide-source
 *                                            # 元の記事を見せずに解かせる（source_qa_ids がある問題だけ）
 *   npx tsx scripts/run-eval.ts --full --thinking
 *                                            # 答える前に考えさせる
 *   npx tsx scripts/run-eval.ts --full --times=3
 *                                            # 各問を3回ずつ解かせる（回答は毎回少し変わる）
 *
 * 回答と採点は temp/eval-runs/ に残す。採点だけを見直すときは、解き直さずにこれを使う。
 *
 * 自動採点は補助。最終の正誤は docs/evaluation.md どおり人手。
 */
import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { confirmedCardsOf } from "../src/lib/eval/confirmedCards";
import { judgeConclusion } from "../src/lib/eval/judgeConclusion";
import { scoreAnswer, type EvalGold, type Score } from "../src/lib/eval/scoreAnswer";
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

type Run = {
  id: string;
  /** 何回目か（1から） */
  n: number;
  sec: number;
  score: Score;
  result?: JudgeResponse;
};

/** 公式サイトへの通信は間隔を空けて直列になるので、同時に動くのは主に LLM の待ち時間 */
const CONCURRENCY = 7;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EVAL_DIR = path.join(ROOT, "docs", "eval");

async function loadCases(filterIds?: string[]): Promise<EvalCase[]> {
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
    if (filterIds && !filterIds.includes(raw.id)) continue;
    cases.push(raw);
  }
  return cases;
}

async function scoreCase(
  c: EvalCase,
  result: JudgeResponse,
  hiddenQaIds: string[],
): Promise<Score> {
  if (result.kind !== "answer") {
    const reason = result.kind === "withhold" ? `: ${result.withhold.reason}` : "";
    return failed(`回答なし（${result.kind}）${reason}`);
  }
  const conclusion = await judgeConclusion({
    question: c.question,
    goldSummary: c.gold.conclusion_summary,
    conclusion: result.answer.conclusion,
  });
  return scoreAnswer({
    gold: c.gold,
    answer: result.answer,
    conclusion,
    hiddenQaIds,
  });
}

function failed(reason: string): Score {
  return { ok: false, conclusionOk: false, failures: [reason] };
}

async function runCase(
  c: EvalCase,
  n: number,
  options: { hideSource: boolean; thinking: boolean },
): Promise<Run> {
  const started = Date.now();
  const sec = () => Math.round((Date.now() - started) / 1000);
  const hiddenQaIds = options.hideSource ? (c.source_qa_ids ?? []) : [];
  try {
    const result = await runJudge(
      { question: c.question, confirmedCards: confirmedCardsOf(c) },
      { excludeQaIds: hiddenQaIds, thinking: options.thinking },
    );
    const answeredSec = sec();
    const score = await scoreCase(c, result, hiddenQaIds);
    return { id: c.id, n, sec: answeredSec, score, result };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { id: c.id, n, sec: sec(), score: failed(`エラー: ${message.slice(0, 200)}`) };
  }
}

/** 順番を保ったまま、最大 limit 件ずつ同時に実行する */
async function mapLimited<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]!);
      }
    }),
  );
  return results;
}

function gitCommit(): string {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
  const dirty = git("status", "--porcelain", "web") ? "+未コミットの変更" : "";
  return git("rev-parse", "--short", "HEAD") + dirty;
}

async function main() {
  const args = process.argv.slice(2);
  const valueOf = (name: string) =>
    args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const hideSource = args.includes("--hide-source");
  const thinking = args.includes("--thinking");
  const times = Number(valueOf("times") ?? 1);
  if (!Number.isInteger(times) || times < 1) {
    throw new Error("--times は1以上の整数");
  }
  const filterIds = valueOf("id")?.split(",");

  const loaded = await loadCases(filterIds);
  const cases = hideSource
    ? loaded.filter((c) => (c.source_qa_ids ?? []).length > 0)
    : loaded;
  if (cases.length === 0) {
    throw new Error(`対象の問題がない: ${filterIds ?? "全件"}`);
  }

  if (!args.includes("--full")) {
    for (const c of cases) console.log(`[${c.set}] ${c.id} — ${c.question}`);
    console.log(`\n${cases.length}問。JSON OK。解かせるときは --full を付ける`);
    return;
  }

  const condition = `元の記事: ${hideSource ? "見せない" : "見せる"} / thinking: ${thinking ? "あり" : "なし"}`;
  console.log(`${cases.length}問 × ${times}回（${condition}）`);
  const jobs = cases.flatMap((c) =>
    Array.from({ length: times }, (_, i) => ({ c, n: i + 1 })),
  );
  const runs = await mapLimited(jobs, CONCURRENCY, ({ c, n }) =>
    runCase(c, n, { hideSource, thinking }),
  );

  for (const run of runs) {
    console.log(
      `${run.score.conclusionOk ? "○" : "×"} ${run.id} #${run.n}（${run.sec}秒）`,
    );
    if (run.result?.kind === "answer") {
      console.log(`   結論: ${run.result.answer.conclusion.slice(0, 160)}`);
    }
    for (const f of run.score.failures) console.log(`   - ${f}`);
  }
  const count = (key: "ok" | "conclusionOk") =>
    runs.filter((r) => r.score[key]).length;
  console.log(`\n結論の一致: ${count("conclusionOk")}/${runs.length}`);
  console.log(`出典と確信度も含めた合格: ${count("ok")}/${runs.length}`);
  console.log("※ 結論の一致は LLM が模範解答と比べた結果。最終判定は人手。");

  const finishedAt = new Date().toISOString();
  const outDir = path.join(ROOT, "temp", "eval-runs");
  await mkdir(outDir, { recursive: true });
  const out = path.join(
    outDir,
    `${finishedAt.replace(/[:.]/g, "-")}${hideSource ? "-hidden" : ""}${thinking ? "-thinking" : ""}.json`,
  );
  await writeFile(
    out,
    JSON.stringify(
      { finishedAt, commit: gitCommit(), hideSource, thinking, runs },
      null,
      2,
    ),
    "utf8",
  );
  console.log(`保存先: ${out}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
