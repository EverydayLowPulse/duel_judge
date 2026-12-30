import { fetchQaArticle, searchQaHits } from "../official/qa";
import type { OfficialQa, QaSearchHit } from "../official/qaTypes";
import { loadQaMirror, type QaMirror } from "../qa/mirror";

/** Q&Aの検索と本文取得。手元の全件ミラーと公式サイトのどちらかを使う */
export type QaSource = {
  /** 質問文をそのまま検索語にできるか。公式の検索窓は、長い文だとほぼ0件になる */
  acceptsSentence?: boolean;
  search: (query: string) => Promise<QaSearchHit[]>;
  fetch: (qaId: string) => Promise<OfficialQa>;
};

const officialQaSource: QaSource = {
  search: searchQaHits,
  fetch: fetchQaArticle,
};

/** 1つの検索語で見る件数。除外するQ&Aがあっても枠が埋まるよう、採用数より多く見る */
const MIRROR_HITS_PER_QUERY = 30;

export function mirrorQaSource(mirror: QaMirror): QaSource {
  return {
    acceptsSentence: true,
    search: async (query) =>
      mirror
        .search(query, MIRROR_HITS_PER_QUERY)
        .map(({ qaId, url, question }) => ({ qaId, url, questionPreview: question })),
    fetch: async (qaId) => {
      const article = mirror.get(qaId);
      if (!article) throw new Error(`ミラーにないQ&A: ${qaId}`);
      return article;
    },
  };
}

async function defaultQaSource(): Promise<QaSource> {
  const mirror = await loadQaMirror();
  return mirror ? mirrorQaSource(mirror) : officialQaSource;
}

/**
 * 検索語ごとに公式Q&Aを探し、上位の本文を返す。
 *
 * 検索語はそれぞれ別の意図を表すので、各検索語の1位、2位…の順に採る。
 * 同じ順位では、検索語を多く含む質問を優先する。
 */
export async function retrieveQaArticles(input: {
  question: string;
  queries: string[];
  maxArticles: number;
  /** 根拠として渡さない公式Q&A ID（評価用） */
  excludeQaIds?: string[];
  qaSource?: QaSource;
}): Promise<OfficialQa[]> {
  const qaSource = input.qaSource ?? (await defaultQaSource());
  const excluded = new Set(input.excludeQaIds ?? []);

  const queries = qaSource.acceptsSentence
    ? [input.question, ...input.queries]
    : input.queries;

  const best = new Map<string, { rank: number; matched: number }>();
  for (const query of queries) {
    // 順位を付ける前に外す。後から外すと、空いた枠に次の候補が入らない
    const hits = (await qaSource.search(query)).filter(
      (hit) => !excluded.has(hit.qaId),
    );
    for (const [rank, hit] of hits.entries()) {
      const matched = countMatched(hit.questionPreview, input.queries);
      const previous = best.get(hit.qaId);
      if (!previous || rank < previous.rank) {
        best.set(hit.qaId, { rank, matched });
      }
    }
  }

  const ids = [...best]
    .sort(([, a], [, b]) => a.rank - b.rank || b.matched - a.matched)
    .slice(0, input.maxArticles)
    .map(([id]) => id);

  const articles: OfficialQa[] = [];
  for (const id of ids) {
    try {
      articles.push(await qaSource.fetch(id));
    } catch {
      // 1記事の取得失敗で、他の記事まで捨てない
    }
  }
  return articles;
}

function countMatched(text: string, queries: string[]): number {
  const words = new Set(queries.flatMap((q) => q.split(/\s+/)).map(normalize));
  const haystack = normalize(text);
  return [...words].filter((w) => w.length >= 2 && haystack.includes(w)).length;
}

function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[・･\s「」『』《》≪≫]/g, "")
    .toLowerCase();
}
