import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { confirmedCardsOf } from "./confirmedCards";

describe("評価問題のカード指定", () => {
  it("本番の画面と同じ、確定済みカードの形にする", () => {
    assert.deepEqual(
      confirmedCardsOf({
        id: "q1",
        confirmed_cards: [{ card_id: "dm00-001", mention: "略称" }],
      }),
      [{ cardId: "dm00-001", mention: "略称" }],
    );
  });

  it("空の配列は「特定のカードなし」として、そのまま渡す", () => {
    assert.deepEqual(confirmedCardsOf({ id: "q1", confirmed_cards: [] }), []);
  });

  it("指定がない問題は、カード名の推定に回さずエラーにする", () => {
    assert.throws(() => confirmedCardsOf({ id: "q1" }), /q1.*confirmed_cards/);
  });

  it("card_id が空の指定はエラーにする", () => {
    assert.throws(
      () =>
        confirmedCardsOf({
          id: "q1",
          confirmed_cards: [{ card_id: "", mention: "略称" }],
        }),
      /q1.*card_id/,
    );
  });
});
