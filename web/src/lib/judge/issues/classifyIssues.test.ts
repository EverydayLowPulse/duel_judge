import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ScenarioFacts } from "../facts/types";
import { classifyIssues } from "./classifyIssues";

function facts(question: string, overrides: Partial<ScenarioFacts> = {}): ScenarioFacts {
  return {
    question,
    entities: [],
    actions: [],
    manaZone: [],
    timelineNotes: [],
    ...overrides,
  };
}

function kinds(question: string, overrides: Partial<ScenarioFacts> = {}) {
  return classifyIssues({ question, facts: facts(question, overrides) }).matches.map(
    (m) => m.kind,
  );
}

describe("classifyIssues: マナ支払いの論点", () => {
  it("召喚とマナに触れる質問ではマナ支払いの論点を立てる", () => {
    const q = "マナに光と水のカードが1枚ずつあるとき、光水の多色クリーチャーは召喚できますか";
    assert.ok(kinds(q).includes("mana_payment"));
  });

  it("マナ支払いの論点では多色マナのルール番号を検索に入れる", () => {
    const q = "マナに光と水のカードが1枚ずつあるとき、光水の多色クリーチャーは召喚できますか";
    const result = classifyIssues({ question: q, facts: facts(q) });
    assert.ok(result.ruleRefs.includes("112.2a"));
  });

  it("マナに触れなくても、多色カードを召喚する質問なら論点を立てる", () => {
    const q = "このクリーチャーは召喚できますか";
    const multiColor = {
      mention: "多色クリーチャー",
      civilizations: ["光", "水"],
    };
    assert.ok(
      kinds(q, {
        entities: [
          {
            mention: multiColor.mention,
            card: { civilizations: multiColor.civilizations },
          } as unknown as ScenarioFacts["entities"][number],
        ],
      }).includes("mana_payment"),
    );
  });

  it("召喚も唱えるも出てこない質問ではマナ支払いの論点を立てない", () => {
    const q = "マナゾーンのカードは何枚までタップできますか";
    assert.ok(!kinds(q).includes("mana_payment"));
  });
});

describe("classifyIssues: 進化と同一クリーチャー扱いの論点", () => {
  const withCard = (question: string, cardText: string) =>
    classifyIssues({
      question,
      facts: facts(question),
      cardTexts: [cardText],
    }).matches.map((m) => m.kind);

  it("進化に触れない質問では、カードが引き継ぎに関わる能力を持っていても論点を立てない", () => {
    const q = "マナに光と水のカードが1枚ずつあるとき、光水の多色クリーチャーは召喚できますか";
    assert.deepEqual(withCard(q, "ジャストダイバー W・ブレイカー"), ["mana_payment"]);
    assert.deepEqual(withCard(q, "マッハファイター W・ブレイカー"), ["mana_payment"]);
  });

  it("能力名を聞いているだけで進化に触れない質問では論点を立てない", () => {
    const q = "ジャストダイバーを持つクリーチャーは相手の呪文で選ばれますか";
    assert.ok(!kinds(q).includes("evolution_effect_carry"));
  });

  it("進化した後のことを聞く質問では、カードの能力も手がかりにして論点を立てる", () => {
    const q = "このクリーチャーを進化させたら、相手の呪文で選ばれますか";
    assert.ok(withCard(q, "ジャストダイバー").includes("evolution_effect_carry"));
  });

  it("「侵略」「重ねる」と書かれた質問も進化として扱う", () => {
    for (const q of [
      "ジャストダイバーを持つクリーチャーに侵略したら選ばれますか",
      "ジャストダイバーを持つクリーチャーに重ねたら選ばれますか",
    ]) {
      assert.ok(kinds(q).includes("evolution_effect_carry"), q);
    }
  });
});
