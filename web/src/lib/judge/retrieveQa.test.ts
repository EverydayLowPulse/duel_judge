import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { OfficialQa, QaSearchHit } from "../official/qaTypes";
import { createQaMirror, QA_MIRROR_VERSION } from "../qa/mirror";
import { mirrorQaSource, retrieveQaArticles } from "./retrieveQa";

function hit(qaId: string, questionPreview = ""): QaSearchHit {
  return { qaId, url: `https://example.test/${qaId}/`, questionPreview };
}

/** 公式サイトの代わり。本文を取りに行った ID を記録する */
function fakeQaSource(results: Record<string, QaSearchHit[]>) {
  const fetched: string[] = [];
  return {
    fetched,
    search: async (query: string) => results[query] ?? [],
    fetch: async (qaId: string): Promise<OfficialQa> => {
      fetched.push(qaId);
      return { ...hit(qaId), question: "", answer: "", fetchedAt: "" };
    },
  };
}

const ids = (articles: OfficialQa[]) => articles.map((a) => a.qaId);

describe("retrieveQaArticles", () => {
  it("どの検索語の1位も、他の検索語の2位より先に採る", async () => {
    const articles = await retrieveQaArticles({
      question: "質問文",
      queries: ["a", "b"],
      maxArticles: 3,
      qaSource: fakeQaSource({ a: [hit("1"), hit("2")], b: [hit("3"), hit("4")] }),
    });
    assert.deepEqual(ids(articles), ["1", "3", "2"]);
  });

  it("同じ順位なら、検索語を多く含む質問を先に採る", async () => {
    const articles = await retrieveQaArticles({
      question: "質問文",
      queries: ["侵略", "進化 攻撃"],
      maxArticles: 1,
      qaSource: fakeQaSource({
        侵略: [hit("1", "侵略できますか")],
        "進化 攻撃": [hit("2", "進化して攻撃できますか")],
      }),
    });
    assert.deepEqual(ids(articles), ["2"]);
  });

  it("除外したQ&Aは返さず、本文も取りに行かず、空いた枠に次の候補を入れる", async () => {
    const qaSource = fakeQaSource({ a: [hit("9"), hit("8"), hit("7")] });
    const articles = await retrieveQaArticles({
      question: "質問文",
      queries: ["a"],
      maxArticles: 2,
      excludeQaIds: ["9"],
      qaSource,
    });
    assert.deepEqual(ids(articles), ["8", "7"]);
    assert.ok(!qaSource.fetched.includes("9"));
  });

  it("1記事の取得に失敗しても、残りを返す", async () => {
    const qaSource = fakeQaSource({ a: [hit("1"), hit("2")] });
    const articles = await retrieveQaArticles({
      question: "質問文",
      queries: ["a"],
      maxArticles: 2,
      qaSource: {
        ...qaSource,
        fetch: async (id) => {
          if (id === "1") throw new Error("取得失敗");
          return qaSource.fetch(id);
        },
      },
    });
    assert.deepEqual(ids(articles), ["2"]);
  });
});

describe("mirrorQaSource", () => {
  it("手元のミラーから、検索語に近い記事の本文を返す", async () => {
    const article = (qaId: string, question: string): OfficialQa => ({
      ...hit(qaId),
      question,
      answer: "はい。",
      fetchedAt: "",
    });
    const mirror = createQaMirror({
      version: QA_MIRROR_VERSION,
      builtAt: "",
      articles: [article("1", "手札を捨てますか"), article("2", "侵略できますか")],
    });
    const articles = await retrieveQaArticles({
      question: "質問文",
      queries: ["侵略"],
      maxArticles: 8,
      qaSource: mirrorQaSource(mirror),
    });
    assert.deepEqual(articles.map((a) => a.question), ["侵略できますか"]);
  });
  it("文で検索できる検索元には、質問文も検索語として渡す", async () => {
    const searched = async (acceptsSentence: boolean) => {
      const queries: string[] = [];
      await retrieveQaArticles({
        question: "質問文",
        queries: ["a"],
        maxArticles: 1,
        qaSource: {
          ...fakeQaSource({}),
          acceptsSentence,
          search: async (query) => {
            queries.push(query);
            return [];
          },
        },
      });
      return queries;
    };
    assert.deepEqual(await searched(true), ["質問文", "a"]);
    assert.deepEqual(await searched(false), ["a"]);
  });
});
