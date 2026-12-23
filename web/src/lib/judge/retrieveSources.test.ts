import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SearchPlan } from "../llm/searchPlanner";
import type { OfficialQa, QaSearchHit } from "../official/qaTypes";
import { retrieveOfficialSources } from "./retrieveSources";

const plan: SearchPlan = {
  entities: [],
  events: [],
  concepts: [],
  cardMentions: [],
  qaQueries: ["検索語"],
  ruleQueries: [],
} as unknown as SearchPlan;

function hit(qaId: string): QaSearchHit {
  return { qaId, url: `https://example.test/${qaId}/`, questionPreview: "" };
}

/** 公式サイトの代わり。本文を取りに行った ID を記録する */
function fakeQaSource(searchResult: string[]) {
  const fetched: string[] = [];
  return {
    fetched,
    search: async () => searchResult.map(hit),
    fetch: async (qaId: string): Promise<OfficialQa> => {
      fetched.push(qaId);
      return { ...hit(qaId), question: "", answer: "", fetchedAt: "" };
    },
  };
}

function ids(result: { qaArticles: OfficialQa[] }) {
  return result.qaArticles.map((a) => a.qaId).sort();
}

describe("retrieveOfficialSources: Q&Aの除外", () => {
  it("指定がなければ、検索結果と固定のQ&Aの両方を返す", async () => {
    const result = await retrieveOfficialSources({
      question: "質問",
      plan,
      seedQaIds: ["1"],
      qaSource: fakeQaSource(["2"]),
    });
    assert.deepEqual(ids(result), ["1", "2"]);
  });

  it("検索で見つかっても、除外したQ&Aは返さない", async () => {
    const result = await retrieveOfficialSources({
      question: "質問",
      plan,
      excludeQaIds: ["2"],
      qaSource: fakeQaSource(["2", "3"]),
    });
    assert.deepEqual(ids(result), ["3"]);
  });

  it("固定のQ&Aに含まれていても、除外したQ&Aは返さず、本文も取りに行かない", async () => {
    const qaSource = fakeQaSource(["3"]);
    const result = await retrieveOfficialSources({
      question: "質問",
      plan,
      seedQaIds: ["1", "2"],
      excludeQaIds: ["1"],
      qaSource,
    });
    assert.deepEqual(ids(result), ["2", "3"]);
    assert.deepEqual(result.seededQaIds, ["2"]);
    assert.ok(!qaSource.fetched.includes("1"));
  });

  it("除外で空いた枠には、次の候補が入る", async () => {
    const result = await retrieveOfficialSources({
      question: "質問",
      plan,
      maxQaArticles: 2,
      excludeQaIds: ["9"],
      qaSource: fakeQaSource(["9", "8", "7"]),
    });
    assert.deepEqual(ids(result), ["7", "8"]);
  });
});
