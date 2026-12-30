import { promises as fs } from "node:fs";
import { withOfficialRateLimit } from "../official/rateLimit";
import { RULE_PDF_URL, RULE_VERSION } from "./constants";
import { extractPdfText } from "./extract";
import { splitRuleSections } from "./rulesDocument";
import type { RulesDocument } from "./types";

export async function downloadRulePdf(dest: string): Promise<void> {
  const buf = await withOfficialRateLimit(async () => {
    const res = await fetch(RULE_PDF_URL, {
      headers: {
        "User-Agent":
          "duel_judge/0.1 (personal research; respectful rate limit)",
      },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`ルールPDF取得失敗: HTTP ${res.status}`);
    }
    return Buffer.from(await res.arrayBuffer());
  });
  await fs.writeFile(dest, buf);
}

/** PDF から総合ルール全文を作る（保存は呼び出し側） */
export async function buildRulesDocument(
  pdfPath: string,
): Promise<RulesDocument> {
  const sections = splitRuleSections(await extractPdfText(pdfPath));
  // 数件しか取れないときは抽出に失敗している。欠けた全文で答えないよう止める
  if (sections.length < 100) {
    throw new Error(`ルールPDFから条文を取り出せませんでした（${sections.length}件）`);
  }
  return {
    version: RULE_VERSION,
    sourceUrl: RULE_PDF_URL,
    builtAt: new Date().toISOString(),
    sections,
  };
}
