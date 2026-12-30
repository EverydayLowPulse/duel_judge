import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { OfficialQa } from "../official/qaTypes";
import { createQaSearch } from "./search";

const qa = (qaId: string, question: string, answer = "はい、できます。"): OfficialQa => ({
  qaId,
  url: `https://example.test/${qaId}/`,
  question,
  answer,
  fetchedAt: "",
});

const ids = (articles: OfficialQa[]) => articles.map((a) => a.qaId);

describe("createQaSearch", () => {
  it("一覧の並びではなく、検索語に近い順に返す", () => {
    const search = createQaSearch([
      qa("1", "侵略はいつ使えますか？"),
      qa("2", "手札を捨てられますか？"),
      qa("3", "侵略した後に、革命チェンジを使えますか？"),
    ]);
    assert.deepEqual(ids(search("侵略 革命チェンジ", 10)), ["3", "1"]);
  });

  it("回答の文にも一致する", () => {
    const search = createQaSearch([
      qa("1", "どうなりますか？", "召喚酔いで攻撃できません。"),
      qa("2", "どうなりますか？", "墓地に置きます。"),
    ]);
    assert.deepEqual(ids(search("召喚酔い", 10)), ["1"]);
  });

  it("中黒や全角・半角の違いを無視する", () => {
    const search = createQaSearch([qa("1", "「ニンジャ・ストライク７」は使えますか？")]);
    assert.deepEqual(ids(search("ニンジャストライク7", 10)), ["1"]);
  });

  it("多くの記事に出る語より、少ない記事にだけ出る語を重く見る", () => {
    const search = createQaSearch([
      qa("1", "攻撃と攻撃と攻撃"),
      qa("2", "攻撃の途中"),
      qa("3", "攻撃の終わり"),
      qa("4", "封印を外す"),
    ]);
    assert.equal(ids(search("攻撃 封印", 10))[0], "4");
  });

  it("件数の上限を守り、一致しなければ空を返す", () => {
    const search = createQaSearch([qa("1", "侵略"), qa("2", "侵略")]);
    assert.equal(search("侵略", 1).length, 1);
    assert.deepEqual(search("封印", 10), []);
    assert.deepEqual(search("", 10), []);
  });
});
