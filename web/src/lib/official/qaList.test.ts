import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseQaListHtml } from "./qa";

const item = (id: string, question: string) =>
  `<li><p class="tit01"><a href="https://dm.takaratomy.co.jp/rule/qa/${id}/">${question}</a></p></li>`;

describe("parseQaListHtml", () => {
  it("質問と記事ID、最後のページ番号を読む", () => {
    const list = parseQaListHtml(`<ul>${item("12", "質問1<br />\n続き")}${item("11", "質問2")}</ul>
      <div class="wp-pagenavi">
        <a class="page larger" href="https://dm.takaratomy.co.jp/rule/qa/page/2/">2</a>
        <a class="last" href="https://dm.takaratomy.co.jp/rule/qa/page/418/">最後のページ</a>
      </div>`);
    assert.deepEqual(
      list.hits.map((h) => [h.qaId, h.questionPreview]),
      [["12", "質問1 続き"], ["11", "質問2"]],
    );
    assert.equal(list.lastPage, 418);
  });

  it("最後のページでは、今のページ番号を最後とみなす", () => {
    const list = parseQaListHtml(`${item("1", "質問")}
      <div class="wp-pagenavi">
        <a href="https://dm.takaratomy.co.jp/rule/qa/page/2/">2</a><span class="current">3</span>
      </div>`);
    assert.equal(list.lastPage, 3);
  });

  it("ページ送りがなければ1ページ", () => {
    assert.equal(parseQaListHtml(item("1", "質問")).lastPage, 1);
  });

  it("同じ記事へのリンクが重なっても1件にする", () => {
    assert.equal(parseQaListHtml(item("1", "質問") + item("1", "質問")).hits.length, 1);
  });
});
