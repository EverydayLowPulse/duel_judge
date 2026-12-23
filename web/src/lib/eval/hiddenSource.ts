/**
 * 評価で「元の記事を見せない」条件を使うときの採点の補助。
 * 理由は docs/adr/0001-separate-holdout-evaluation.md。
 */

function qaIdOf(url: string): string | undefined {
  return url.match(/\/qa\/(\d+)/)?.[1];
}

/** 見せていない記事は引用できないので、必須出典から外す */
export function withoutHiddenUrls(
  urls: string[],
  hiddenQaIds: string[],
): string[] {
  return urls.filter((url) => {
    const id = qaIdOf(url);
    return !id || !hiddenQaIds.includes(id);
  });
}

/** 見せていないのに引用された記事。渡した資料にない出典を書いたことになる */
export function citedHiddenQaIds(
  citedUrls: string[],
  hiddenQaIds: string[],
): string[] {
  const cited = citedUrls.map(qaIdOf);
  return hiddenQaIds.filter((id) => cited.includes(id));
}
