/**
 * 総合ルール全文をビルドして data/rules/rules-document.json に書く。
 * Vercel / ローカルの `npm run build` 前に実行し、実行時 PDF 抽出を避ける。
 *
 * 同じ版のPDF（RULE_PDF_URL）から作った全文が手元か .next/cache にあれば、
 * ダウンロードせずに使い回す。.next/cache は Vercel が次のビルドへ引き継ぐ。
 * ルールが改訂されたら constants.ts の RULE_PDF_URL を新しい版に変えれば作り直される。
 *
 *   npx tsx scripts/build-rules-document.ts
 */
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildRulesDocument,
  downloadRulePdf,
} from "../src/lib/rules/buildRulesDocument";
import { RULE_PDF_FILENAME, RULE_PDF_URL } from "../src/lib/rules/constants";
import {
  canReuseRulesDocument,
  parseRulesDocument,
} from "../src/lib/rules/rulesDocument";
import type { RulesDocument } from "../src/lib/rules/types";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "rules", "rules-document.json");
const CACHE = path.join(ROOT, ".next", "cache", "duel-rules", "rules-document.json");

async function readDocument(file: string): Promise<RulesDocument | null> {
  try {
    return parseRulesDocument(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function writeDocument(file: string, raw: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, raw, "utf8");
}

async function main() {
  const started = Date.now();
  console.log("[build-rules-document] start");

  if (canReuseRulesDocument(await readDocument(OUT), RULE_PDF_URL)) {
    // 次のビルド（Vercel）でも使えるよう、キャッシュにも置いておく
    await writeDocument(CACHE, await fs.readFile(OUT, "utf8"));
    console.log("[build-rules-document] same PDF version; reuse");
    return;
  }
  if (canReuseRulesDocument(await readDocument(CACHE), RULE_PDF_URL)) {
    await writeDocument(OUT, await fs.readFile(CACHE, "utf8"));
    console.log("[build-rules-document] same PDF version; restored from build cache");
    return;
  }

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "duel-rules-"));
  const pdf = path.join(workDir, RULE_PDF_FILENAME);
  try {
    console.log("[build-rules-document] download PDF…");
    await downloadRulePdf(pdf);
    console.log("[build-rules-document] extract…");
    const doc = await buildRulesDocument(pdf);
    const raw = JSON.stringify(doc);
    await writeDocument(OUT, raw);
    await writeDocument(CACHE, raw);
    const sizeMb = ((await fs.stat(OUT)).size / (1024 * 1024)).toFixed(2);
    console.log(
      `[build-rules-document] wrote ${OUT} (条文=${doc.sections.length}, ${sizeMb} MB, ${Date.now() - started}ms)`,
    );
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
