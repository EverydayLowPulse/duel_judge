import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { citedHiddenQaIds, withoutHiddenUrls } from "./hiddenSource";

const url = (id: string) => `https://dm.takaratomy.co.jp/rule/qa/${id}/`;

describe("元の記事を見せない条件の採点", () => {
  it("見せていない記事は、必須出典から外す", () => {
    assert.deepEqual(
      withoutHiddenUrls([url("42363"), url("46492")], ["42363"]),
      [url("46492")],
    );
  });

  it("見せていない記事を引用していたら検出する", () => {
    assert.deepEqual(
      citedHiddenQaIds([url("42363"), url("46492")], ["42363"]),
      ["42363"],
    );
  });

  it("IDの一部だけが一致する記事は、別の記事として扱う", () => {
    assert.deepEqual(citedHiddenQaIds([url("142363")], ["42363"]), []);
  });

  it("Q&A以外のURLは無視する", () => {
    const rule = "https://dm.takaratomy.co.jp/rule/rulechange/";
    assert.deepEqual(withoutHiddenUrls([rule], ["42363"]), [rule]);
    assert.deepEqual(citedHiddenQaIds([rule], ["42363"]), []);
  });
});
