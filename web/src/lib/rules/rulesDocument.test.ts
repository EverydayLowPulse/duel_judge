import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canReuseRulesDocument, rulesText, splitRuleSections } from "./rulesDocument";
import type { RulesDocument } from "./types";

const refs = (text: string) => splitRuleSections(text).map((s) => s.ref);

describe("splitRuleSections: 総合ルールを条文番号ごとに分ける", () => {
  it("もくじを除き、見出しから枝番まで順に残す", () => {
    const text = [
      "もくじ",
      "101. 絶対法則",
      "000.この文書の目的",
      "101. 絶対法則",
      "101.1. ルールに勝つ",
      "101.1a 例外です。",
    ].join("\n");
    assert.deepEqual(refs(text), ["000", "101", "101.1", "101.1a"]);
  });

  it("短い条文も捨てない", () => {
    assert.deepEqual(refs("000.目的\n101.1. 短い。"), ["000", "101.1"]);
  });

  it("全角ピリオドの番号も条文として扱う", () => {
    assert.deepEqual(refs("000.目的\n103.2．その後"), ["000", "103.2"]);
  });

  it("番号の直後がかぎ括弧の条文も分ける", () => {
    assert.deepEqual(refs("000.目的\n603.2c「になる」という語"), ["000", "603.2c"]);
  });

  it("折り返しで行頭に来た参照番号は、条文の始まりにしない", () => {
    const sections = splitRuleSections(
      "000.目的\n506.3b 宣言します。（参照\n603.2e）\n続きです。\n100 枚まで。",
    );
    assert.deepEqual(sections.map((s) => s.ref), ["000", "506.3b"]);
    assert.equal(
      sections[1]!.text,
      "506.3b 宣言します。（参照603.2e）続きです。100 枚まで。",
    );
  });
});

describe("rulesText", () => {
  it("条文の順番のまま、全部つなげる", () => {
    assert.equal(
      rulesText(doc({ sections: [{ ref: "1", text: "a" }, { ref: "2", text: "b" }] })),
      "a\nb",
    );
  });
});

const URL_V150 = "https://dm.takaratomy.co.jp/img/dm_rule_20260410_4.pdf";

function doc(overrides: Partial<RulesDocument> = {}): RulesDocument {
  return {
    version: "1.50",
    sourceUrl: URL_V150,
    builtAt: "2026-10-01T00:00:00.000Z",
    sections: [{ ref: "101.4a", text: "…" }],
    ...overrides,
  };
}

describe("canReuseRulesDocument", () => {
  it("同じ版のPDFから作ったものは使い回す", () => {
    assert.equal(canReuseRulesDocument(doc(), URL_V150), true);
  });

  it("ルールが改訂されてPDFのURLが変わったら作り直す", () => {
    const next = "https://dm.takaratomy.co.jp/img/dm_rule_20261001_1.pdf";
    assert.equal(canReuseRulesDocument(doc(), next), false);
  });

  it("ない、または中身が空なら作り直す", () => {
    assert.equal(canReuseRulesDocument(null, URL_V150), false);
    assert.equal(canReuseRulesDocument(doc({ sections: [] }), URL_V150), false);
  });
});
