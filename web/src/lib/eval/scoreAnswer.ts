import type { AnswerPayload } from "../answer/types";
import { citedHiddenQaIds, withoutHiddenUrls } from "./hiddenSource";
import type { ConclusionVerdict } from "./judgeConclusion";

export type EvalGold = {
  conclusion_summary: string;
  must_cite_urls: string[];
  must_rule_refs: string[];
  allowed_confidence: Array<"high" | "medium" | "low">;
};

export type Score = {
  /** 結論、出典、確信度のすべてを満たしたか */
  ok: boolean;
  /** 結論だけを見たとき、模範解答と一致したか */
  conclusionOk: boolean;
  failures: string[];
};

export function scoreAnswer(input: {
  gold: EvalGold;
  answer: AnswerPayload;
  conclusion: { verdict: ConclusionVerdict; reason: string };
  hiddenQaIds?: string[];
}): Score {
  const { gold, answer, conclusion, hiddenQaIds = [] } = input;
  const failures: string[] = [];

  const conclusionOk = conclusion.verdict === "match";
  if (!conclusionOk) {
    const label =
      conclusion.verdict === "undetermined"
        ? "結論を出していない"
        : "結論が模範解答と違う";
    failures.push(`${label}: ${conclusion.reason}`);
  }

  const evidence = answer.evidence ?? [];
  const urls = evidence.map((e) => e.url);
  const text = [
    answer.conclusion,
    answer.reasoning ?? "",
    ...evidence.map((e) => e.quote),
  ].join("\n");

  for (const id of citedHiddenQaIds(urls, hiddenQaIds)) {
    failures.push(`見せていない記事を引用: qa/${id}`);
  }

  for (const url of withoutHiddenUrls(gold.must_cite_urls, hiddenQaIds)) {
    const qaId = url.match(/\/qa\/(\d+)/)?.[1];
    const cited =
      urls.some((u) => u.includes(url) || url.includes(u)) ||
      (qaId !== undefined &&
        (urls.some((u) => u.includes(qaId)) || text.includes(qaId)));
    if (!cited) failures.push(`must_cite_urls 不足: ${url}`);
  }

  for (const ref of gold.must_rule_refs) {
    const cited = evidence.some((e) => e.rule_ref === ref) || text.includes(ref);
    if (!cited) failures.push(`must_rule_refs 不足: ${ref}`);
  }

  if (
    gold.allowed_confidence.length > 0 &&
    !gold.allowed_confidence.includes(answer.confidence)
  ) {
    failures.push(
      `confidence=${answer.confidence} が許容外 [${gold.allowed_confidence.join(",")}]`,
    );
  }

  return { ok: failures.length === 0, conclusionOk, failures };
}
