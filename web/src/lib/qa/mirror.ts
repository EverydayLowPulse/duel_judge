import { promises as fs } from "node:fs";
import path from "node:path";
import type { OfficialQa } from "../official/qaTypes";
import { createQaSearch, type QaSearch } from "./search";

/**
 * 公式Q&Aの全件ミラー。
 * `npm run mirror:qa` で data/qa/ に本文を貯め、web/data/qa/bundled-qa.json に固めて
 * デプロイへ同梱する。
 * 本文は公式の著作物なので、git には入れない。
 */
export const QA_MIRROR_VERSION = 1;

export type QaMirrorBundle = {
  version: typeof QA_MIRROR_VERSION;
  builtAt: string;
  /** 公式の一覧の順（新しい順） */
  articles: OfficialQa[];
};

export function parseQaMirrorBundle(raw: string): QaMirrorBundle | null {
  try {
    const data = JSON.parse(raw) as Partial<QaMirrorBundle>;
    if (data.version !== QA_MIRROR_VERSION || !Array.isArray(data.articles)) {
      return null;
    }
    return data as QaMirrorBundle;
  } catch {
    return null;
  }
}

/** デプロイ同梱のミラー */
export function bundledQaMirrorPath(): string {
  return path.join(process.cwd(), "data", "qa", "bundled-qa.json");
}

export type QaMirror = {
  search: QaSearch;
  get: (qaId: string) => OfficialQa | null;
};

export function createQaMirror(bundle: QaMirrorBundle): QaMirror {
  const byId = new Map(bundle.articles.map((a) => [a.qaId, a]));
  return {
    search: createQaSearch(bundle.articles),
    get: (qaId) => byId.get(qaId) ?? null,
  };
}

let loading: Promise<QaMirror | null> | null = null;

/** 全件ミラーを1回だけ読む。未生成なら null を返し、呼び出し側は公式サイトの検索を使う */
export function loadQaMirror(): Promise<QaMirror | null> {
  loading ??= fs
    .readFile(bundledQaMirrorPath(), "utf8")
    .then((raw) => {
      const bundle = parseQaMirrorBundle(raw);
      return bundle ? createQaMirror(bundle) : null;
    })
    .catch(() => null);
  return loading;
}
