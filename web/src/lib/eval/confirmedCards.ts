import type { ConfirmedCardInput } from "../judge/types";

/**
 * 評価問題のカード指定を、本番の画面が送るのと同じ確定済みカードの形にする。
 *
 * 指定がない問題はエラーにする。そのまま runJudge に渡すとカード名の推定が動き、
 * カードの取り違えと裁定の誤りを区別できなくなる。
 */
export function confirmedCardsOf(c: {
  id: string;
  confirmed_cards?: Array<{ card_id: string; mention: string }>;
}): ConfirmedCardInput[] {
  if (!c.confirmed_cards) {
    throw new Error(
      `${c.id}: confirmed_cards が必須（特定のカードがなければ [] と書く）`,
    );
  }
  return c.confirmed_cards.map(({ card_id, mention }) => {
    if (!card_id) throw new Error(`${c.id}: confirmed_cards の card_id が空`);
    return { cardId: card_id, mention };
  });
}
