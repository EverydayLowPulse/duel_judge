/**
 * 公式Q&A（現行分）の全件取り込み。
 *
 *   npm run mirror:qa                   # 一覧の列挙 → 未取得の本文だけ取得 → 検索用ファイル生成
 *   npm run mirror:qa -- --limit=20     # 試運転（新規取得を20件で止める）
 *   npm run mirror:qa -- --relist       # 一覧を必ず取り直す（Q&Aの追加時）
 *   npm run mirror:qa -- --interval-ms=1500
 *
 * - 何度止めても再開できる（取得から30日以内の本文は飛ばす。古いものは回答の修正に備えて取り直す）
 * - 公式への間隔は既定1秒
 * - 連続失敗が続いたら打ち切る（ブロック・障害時に叩き続けない）
 */
import { readQaCache } from "../src/lib/cache/qaCache";
import { fetchQaArticle, fetchQaListPage } from "../src/lib/official/qa";
import { setOfficialMinIntervalMs } from "../src/lib/official/rateLimit";
import {
  buildQaBundle,
  qaMirrorMetaPath,
  readQaMirrorMeta,
  type QaMirrorMeta,
} from "./build-qa-bundle";
import { arg, withRetry, writeJson } from "./mirror-util";

const LIST_REUSE_MS = 24 * 60 * 60 * 1000;
const MAX_CONSECUTIVE_FAILURES = 20;

async function listAllIds(relist: boolean): Promise<string[]> {
  const existing = await readQaMirrorMeta();
  if (
    !relist &&
    existing &&
    Date.now() - Date.parse(existing.listedAt) < LIST_REUSE_MS
  ) {
    console.log(`[mirror] 一覧は ${existing.listedAt} のものを再利用（${existing.ids.length}件）`);
    return existing.ids;
  }

  const first = await withRetry("list p1", () => fetchQaListPage(1));
  const ids = new Set(first.hits.map((h) => h.qaId));
  for (let page = 2; page <= first.lastPage; page += 1) {
    const { hits } = await withRetry(`list p${page}`, () => fetchQaListPage(page));
    if (hits.length === 0) throw new Error(`一覧 ${page} ページ目が空。ページの形が変わった可能性`);
    for (const hit of hits) ids.add(hit.qaId);
    if (page % 50 === 0) console.log(`[mirror] 一覧 ${page}/${first.lastPage}`);
  }
  const meta: QaMirrorMeta = {
    listedAt: new Date().toISOString(),
    lastPage: first.lastPage,
    ids: [...ids],
  };
  console.log(`[mirror] 一覧: ${meta.lastPage}ページ、${meta.ids.length}件`);
  await writeJson(qaMirrorMetaPath(), meta);
  return meta.ids;
}

async function main() {
  const intervalMs = Number(arg("interval-ms") ?? 1000);
  const limit = arg("limit") ? Number(arg("limit")) : Infinity;
  setOfficialMinIntervalMs(intervalMs);

  const ids = await listAllIds(arg("relist") === "true");
  const pending: string[] = [];
  for (const id of ids) {
    const cached = await readQaCache(id);
    if (!cached?.question || !cached.answer) pending.push(id);
  }
  const target = pending.slice(0, limit);
  console.log(
    `[mirror] 取得済み ${ids.length - pending.length} / 未取得 ${pending.length} / 今回 ${target.length}（間隔 ${intervalMs}ms）`,
  );

  const failures: string[] = [];
  let consecutiveFailures = 0;
  const started = Date.now();
  for (const [i, id] of target.entries()) {
    try {
      await withRetry(id, () => fetchQaArticle(id));
      consecutiveFailures = 0;
    } catch (e) {
      failures.push(id);
      consecutiveFailures += 1;
      console.warn(`[mirror] ${id} を飛ばす: ${e instanceof Error ? e.message : e}`);
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        console.error(`[mirror] ${MAX_CONSECUTIVE_FAILURES}件連続で失敗したので中断する`);
        break;
      }
    }
    const done = i + 1;
    if (done % 200 === 0 || done === target.length) {
      const etaMin = Math.round(((target.length - done) * (Date.now() - started)) / done / 60_000);
      console.log(`[mirror] ${done}/${target.length}（失敗 ${failures.length}、残り約${etaMin}分）`);
    }
  }

  await buildQaBundle();
  if (failures.length > 0) {
    console.warn(`[mirror] 失敗 ${failures.length}件（${failures.join(", ")}）。再実行すると取り直す`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
