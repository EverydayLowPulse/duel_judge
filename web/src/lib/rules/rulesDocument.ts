import type { RulesDocument, RuleSection } from "./types";

/**
 * 条文の始まり。例: "111.ゲーム" / "111.1. 本文" / "103.2．本文" / "101.4a 本文"
 * 番号のあとに区切りを求めるのは、折り返しで行頭に来た「603.2e）」や「100 枚」を除くため。
 */
const SECTION_START =
  /^\s*(?:(\d{3})[.．](?!\s?\d)|(\d{3}[.．]\s?\d+[a-zA-Z]{0,2})[.．\s「『])/;

/** 章の見出し。例: "5. ターンの構造" */
const CHAPTER_START = /^\s*(\d)\.\s*[^\s。]{2,15}\s*$/;

/**
 * PDFから取り出した文章を条文ごとに分ける。もくじは除き、本文は1文字も捨てない。
 */
export function splitRuleSections(rawText: string): RuleSection[] {
  const lines = rawText.split("\n");
  const bodyStart = lines.findIndex((line) => /^\s*000[.．]/.test(line));
  const sections: RuleSection[] = [];

  for (const line of lines.slice(Math.max(bodyStart, 0))) {
    const text = line.trim();
    if (!text) continue;
    const ref = sectionRefOf(line);
    const current = sections.at(-1);
    if (ref || !current) {
      sections.push({ ref: ref ?? "", text });
    } else {
      // PDFの折り返しをつなぐ。箇条書きの行だけは改行を残す
      current.text += /^[・●■※]/.test(text) ? `\n${text}` : text;
    }
  }
  return sections;
}

function sectionRefOf(line: string): string | undefined {
  const [, heading, numbered] = line.match(SECTION_START) ?? [];
  if (numbered) return numbered.replace("．", ".").replace(/\s/g, "");
  return heading ?? line.match(CHAPTER_START)?.[1];
}

export function rulesText(doc: RulesDocument): string {
  return doc.sections.map((s) => s.text).join("\n");
}

/**
 * 作成済みの全文を使い回してよいか。
 * 総合ルールのPDFは版ごとにURLが変わり、同じURLの中身は変わらない。
 */
export function canReuseRulesDocument(
  existing: RulesDocument | null,
  pdfUrl: string,
): boolean {
  return Boolean(existing?.sections?.length) && existing?.sourceUrl === pdfUrl;
}

export function parseRulesDocument(raw: string): RulesDocument | null {
  try {
    const parsed = JSON.parse(raw) as RulesDocument;
    return parsed.sections?.length ? parsed : null;
  } catch {
    return null;
  }
}
