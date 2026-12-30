import type { OfficialQa } from "../official/qaTypes";

export type QaSearch = (query: string, limit: number) => OfficialQa[];

/** BM25 の標準的な値。評価問題に合わせて調整しない */
const K1 = 1.2;
const B = 0.75;

/**
 * Q&Aの全文検索。
 *
 * 日本語は語の切れ目がないので、連続する2文字の組で照合する。
 * 記事への出やすさで重みを付ける（BM25）ので、「攻撃」のようなどこにでもある語より、
 * 珍しい語が一致した記事が上に来る。
 */
export function createQaSearch(articles: OfficialQa[]): QaSearch {
  const postings = new Map<string, Array<{ doc: number; count: number }>>();
  const lengths = articles.map((article, doc) => {
    const terms = bigrams(`${article.question}\n${article.answer}`);
    const counts = new Map<string, number>();
    for (const term of terms) counts.set(term, (counts.get(term) ?? 0) + 1);
    for (const [term, count] of counts) {
      const list = postings.get(term);
      if (list) list.push({ doc, count });
      else postings.set(term, [{ doc, count }]);
    }
    return terms.length;
  });
  const averageLength =
    lengths.reduce((sum, n) => sum + n, 0) / Math.max(1, lengths.length);

  return (query, limit) => {
    const scores = new Map<number, number>();
    for (const term of new Set(bigrams(query))) {
      const list = postings.get(term) ?? [];
      const idf = Math.log(
        1 + (articles.length - list.length + 0.5) / (list.length + 0.5),
      );
      for (const { doc, count } of list) {
        const norm = K1 * (1 - B + (B * lengths[doc]!) / averageLength);
        const score = (idf * count * (K1 + 1)) / (count + norm);
        scores.set(doc, (scores.get(doc) ?? 0) + score);
      }
    }
    return [...scores]
      .sort(([a, x], [b, y]) => y - x || a - b)
      .slice(0, limit)
      .map(([doc]) => articles[doc]!);
  };
}

/** 中黒と長音以外の記号は語の切れ目とみなし、またいで組を作らない */
function bigrams(text: string): string[] {
  const words = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[・･]/g, "")
    .split(/[^\p{L}\p{N}ー]+/u);
  return words.flatMap((word) => {
    const chars = [...word];
    return chars.slice(1).map((ch, i) => chars[i]! + ch);
  });
}
