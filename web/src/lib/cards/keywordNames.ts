/**
 * カード名と取り違えやすい能力名・ルール用語。
 * カード名の候補を出すときに除くためだけに使い、裁定の判断には使わない。
 */
export const KEYWORD_NAMES: string[] = [
  "侵略",
  "革命チェンジ",
  "革命・チェンジ",
  "G-NEO",
  "GNEO",
  "G-NEO進化",
  "GNEO進化",
  "スター進化",
  "スター・進化",
  "ニンジャ・ストライク",
  "ニンジャストライク",
  "ニンジャ",
  "使用宣言",
  "宣言タイミング",
  "S・トリガー",
  "Sトリガー",
  "シールドトリガー",
  "Zラッシュ",
  "Z・ラッシュ",
  "Z-ラッシュ",
  "無月の門",
  "ジャストダイバー",
  "Just Diver",
  "置換効果",
  "かわりに",
  "誘発型能力",
  "封印",
  "封印する",
];

const KEYS = new Set(KEYWORD_NAMES.map(normalize));

/**
 * 語句そのものが能力名か。
 * 部分一致は使わない（「轟く侵略 レッドゾーン」を誤って除かないため）。
 */
export function isKeywordName(mention: string): boolean {
  return KEYS.has(normalize(mention));
}

function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[・･\s　「」『』《》≪≫\-－]/g, "")
    .toLowerCase();
}
