import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { alignConfidence } from "./confidence";
import type { AnswerPayload, EvidenceItem } from "./types";

function answer(type: EvidenceItem["type"], confidence: AnswerPayload["confidence"]): AnswerPayload {
  return {
    kind: "answer",
    resolved_cards: [],
    evidence: [{ type, label: "", url: "", quote: "" }],
    conclusion: "",
    confidence,
    confidence_note: "",
  };
}

describe("alignConfidence", () => {
  it("Q&Aの引用がなければ low に下げる", () => {
    assert.equal(alignConfidence(answer("rule", "high")).confidence, "low");
  });

  it("Q&Aの引用があれば、モデルの確信度のままにする", () => {
    assert.equal(alignConfidence(answer("qa", "high")).confidence, "high");
    assert.equal(alignConfidence(answer("qa", "low")).confidence, "low");
  });
});
