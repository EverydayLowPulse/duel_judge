import type { AnswerPayload } from "./types";

/**
 * 確信度と根拠の種類をそろえる。
 * Q&Aを引用していない回答は、総合ルールやカードからの推論なので low にする。
 */
export function alignConfidence(answer: AnswerPayload): AnswerPayload {
  const hasQa = answer.evidence.some((e) => e.type === "qa");
  if (!hasQa && answer.confidence !== "low") {
    return {
      ...answer,
      confidence: "low",
      confidence_note: `${answer.confidence_note} / 公式Q&Aの引用がないため、確信度を下げました`,
    };
  }
  return answer;
}
