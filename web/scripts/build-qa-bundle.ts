/**
 * data/qa/*.json のうち、公式の一覧にある記事を data/qa-mirror.json に固める。
 *
 *   npm run build:qa
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { OfficialQa } from "../src/lib/official/qaTypes";
import { dataRoot, qaCacheDir } from "../src/lib/paths";
import {
  qaMirrorPath,
  QA_MIRROR_VERSION,
  type QaMirrorBundle,
} from "../src/lib/qa/mirror";

export type QaMirrorMeta = { listedAt: string; lastPage: number; ids: string[] };

export function qaMirrorMetaPath(): string {
  return path.join(dataRoot(), "meta", "qa_mirror.json");
}

export async function readQaMirrorMeta(): Promise<QaMirrorMeta | null> {
  try {
    return JSON.parse(await fs.readFile(qaMirrorMetaPath(), "utf8")) as QaMirrorMeta;
  } catch {
    return null;
  }
}

export async function buildQaBundle(): Promise<void> {
  const meta = await readQaMirrorMeta();
  if (!meta) {
    console.warn("[build-qa] 一覧がない。先に npm run mirror:qa を実行する");
    return;
  }

  const articles: OfficialQa[] = [];
  for (const id of meta.ids) {
    try {
      const raw = await fs.readFile(path.join(qaCacheDir(), `${id}.json`), "utf8");
      const article = JSON.parse(raw) as OfficialQa;
      if (article.question && article.answer) articles.push(article);
    } catch {
      // 未取得。下の件数で分かる
    }
  }

  const bundle: QaMirrorBundle = {
    version: QA_MIRROR_VERSION,
    builtAt: new Date().toISOString(),
    articles,
  };
  const out = qaMirrorPath();
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, JSON.stringify(bundle), "utf8");
  console.log(`[build-qa] wrote ${out}（${articles.length}/${meta.ids.length}件）`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  buildQaBundle().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
