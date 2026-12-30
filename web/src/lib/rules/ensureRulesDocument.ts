import { promises as fs } from "node:fs";
import path from "node:path";
import { rulesDir } from "../paths";
import { buildRulesDocument, downloadRulePdf } from "./buildRulesDocument";
import { RULE_PDF_FILENAME, RULE_PDF_URL, RULES_DOCUMENT_FILENAME } from "./constants";
import { canReuseRulesDocument, parseRulesDocument } from "./rulesDocument";
import type { RulesDocument } from "./types";

let memory: RulesDocument | null = null;

/** デプロイ同梱の総合ルール全文（ビルド時に生成）。Vercel で PDF を読み直さずに済む */
function bundledPath(): string {
  return path.join(process.cwd(), "data", "rules", RULES_DOCUMENT_FILENAME);
}

function cachePath(): string {
  return path.join(rulesDir(), RULES_DOCUMENT_FILENAME);
}

/** 総合ルール全文を返す。メモリ → 同梱 → 実行時キャッシュ → PDF から作成 の順に探す */
export async function ensureRulesDocument(): Promise<RulesDocument> {
  if (memory) return memory;

  for (const file of [bundledPath(), cachePath()]) {
    const existing = await readDocument(file);
    if (existing && canReuseRulesDocument(existing, RULE_PDF_URL)) {
      memory = existing;
      return existing;
    }
  }

  await fs.mkdir(rulesDir(), { recursive: true });
  const pdf = path.join(rulesDir(), RULE_PDF_FILENAME);
  if (!(await fileExists(pdf))) await downloadRulePdf(pdf);
  const built = await buildRulesDocument(pdf);
  await fs.writeFile(cachePath(), JSON.stringify(built), "utf8");
  memory = built;
  return built;
}

async function readDocument(file: string): Promise<RulesDocument | null> {
  try {
    return parseRulesDocument(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function fileExists(file: string): Promise<boolean> {
  return fs.access(file).then(
    () => true,
    () => false,
  );
}
