import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveCitations } from "./citations";
import type { EvidenceSource } from "./types";

const RULE_URL = "https://dm.takaratomy.co.jp/img/rule.pdf";
const sources: EvidenceSource[] = [
  { id: "rule:101.1", type: "rule", label: "総合ルール 101.1", url: RULE_URL, rule_ref: "101.1", text: "101.1. カードの効果はルールに勝つ" },
  { id: "rule:101.2", type: "rule", label: "総合ルール 101.2", url: RULE_URL, rule_ref: "101.2", text: "101.2. できない効果が優先されます。" },
  { id: "qa:1", type: "qa", label: "公式Q&A", url: "https://dm.takaratomy.co.jp/rule/qa/1/", text: "Q: できますか？\nA: はい、できます。" },
];

describe("resolveCitations: 引用が本当にその出典にあるかを確かめる", () => {
  it("引用が出典にあれば、URLと条文番号をプログラムが付ける", () => {
    const { evidence, failures } = resolveCitations(
      [{ source_id: "rule:101.2", quote: "できない効果が優先されます。" }],
      sources,
    );
    assert.deepEqual(failures, []);
    assert.deepEqual(evidence, [
      { type: "rule", label: "総合ルール 101.2", url: RULE_URL, rule_ref: "101.2", quote: "できない効果が優先されます。" },
    ]);
  });

  it("出典の取り違えは、引用が実際にある出典へ直す", () => {
    const { evidence, failures } = resolveCitations(
      [{ source_id: "rule:101.1", quote: "できない効果が優先されます" }],
      sources,
    );
    assert.deepEqual(failures, []);
    assert.equal(evidence[0]!.rule_ref, "101.2");
  });

  it("どの出典にもない引用は失敗にする", () => {
    const { evidence, failures } = resolveCitations(
      [{ source_id: "qa:1", quote: "いいえ、できません。" }],
      sources,
    );
    assert.deepEqual(evidence, []);
    assert.equal(failures.length, 1);
  });

  it("短すぎて別の出典にも偶然ある引用は、出典の取り違えを直さない", () => {
    const { failures } = resolveCitations(
      [{ source_id: "rule:101.1", quote: "はい" }],
      sources,
    );
    assert.equal(failures.length, 1);
  });

  it("空の引用は失敗にする", () => {
    assert.equal(
      resolveCitations([{ source_id: "qa:1", quote: " " }], sources).failures.length,
      1,
    );
  });

  it("根拠が1件もなければ失敗にする", () => {
    assert.equal(resolveCitations([], sources).failures.length, 1);
  });
});
