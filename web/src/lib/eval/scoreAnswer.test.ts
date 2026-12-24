import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AnswerPayload } from "../answer/types";
import { scoreAnswer, type EvalGold } from "./scoreAnswer";

const url = (id: string) => `https://dm.takaratomy.co.jp/rule/qa/${id}/`;

const gold: EvalGold = {
  conclusion_summary: "不可能。",
  must_cite_urls: [url("11111")],
  must_rule_refs: ["100.1"],
  allowed_confidence: ["high"],
};

function answer(overrides: Partial<AnswerPayload> = {}): AnswerPayload {
  return {
    kind: "answer",
    resolved_cards: [],
    evidence: [
      { type: "qa", label: "公式Q&A", url: url("11111"), quote: "引用" },
      {
        type: "rule",
        label: "総合ルール",
        url: "https://dm.takaratomy.co.jp/rule.pdf",
        quote: "引用",
        rule_ref: "100.1",
      },
    ],
    conclusion: "できません。",
    confidence: "high",
    confidence_note: "",
    ...overrides,
  };
}

const match = { verdict: "match", reason: "同じ" } as const;

describe("scoreAnswer", () => {
  it("結論、出典、確信度がそろえば合格", () => {
    const score = scoreAnswer({ gold, answer: answer(), conclusion: match });
    assert.deepEqual(score, { ok: true, conclusionOk: true, failures: [] });
  });

  it("結論が模範解答と食い違えば不合格にし、理由を残す", () => {
    const score = scoreAnswer({
      gold,
      answer: answer(),
      conclusion: { verdict: "mismatch", reason: "答えが逆" },
    });
    assert.equal(score.ok, false);
    assert.equal(score.conclusionOk, false);
    assert.match(score.failures[0]!, /答えが逆/);
  });

  it("結論を出していない回答も不合格にする", () => {
    const score = scoreAnswer({
      gold,
      answer: answer(),
      conclusion: { verdict: "undetermined", reason: "根拠不足" },
    });
    assert.equal(score.conclusionOk, false);
  });

  it("確信度だけが外れたときは、結論は合っていたと分かる", () => {
    const score = scoreAnswer({
      gold,
      answer: answer({ confidence: "low" }),
      conclusion: match,
    });
    assert.equal(score.ok, false);
    assert.equal(score.conclusionOk, true);
  });

  it("必須の出典が引用されていなければ不合格", () => {
    const score = scoreAnswer({
      gold,
      answer: answer({ evidence: [] }),
      conclusion: match,
    });
    assert.equal(score.failures.length, 2);
    assert.equal(score.conclusionOk, true);
  });

  it("見せていない記事は必須にせず、引用していれば不合格にする", () => {
    const hiddenQaIds = ["11111"];
    const cited = scoreAnswer({
      gold,
      answer: answer(),
      conclusion: match,
      hiddenQaIds,
    });
    assert.match(cited.failures.join(), /見せていない記事/);

    const notCited = scoreAnswer({
      gold,
      answer: answer({ evidence: answer().evidence.slice(1) }),
      conclusion: match,
      hiddenQaIds,
    });
    assert.equal(notCited.ok, true);
  });
});
