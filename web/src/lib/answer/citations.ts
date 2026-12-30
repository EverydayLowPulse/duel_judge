import { containsNormalized, normalizeForMatch } from "./normalize";
import type { EvidenceItem, EvidenceSource } from "./types";

/** モデルが返す引用。URLや条文番号は書かせず、出典のIDだけを選ばせる */
export type Citation = { source_id: string; quote: string };

/** これより短い引用は、無関係な出典にも偶然一致しうる */
const MIN_LENGTH_TO_RELOCATE = 10;

/**
 * 引用が、名指しした出典に実在するかを確かめる。
 * 出典を取り違えただけなら実在する出典へ直し、どこにもなければ失敗として返す。
 */
export function resolveCitations(
  citations: Citation[],
  sources: EvidenceSource[],
): { evidence: EvidenceItem[]; failures: string[] } {
  if (citations.length === 0) {
    return { evidence: [], failures: ["根拠が1件もない"] };
  }

  const evidence: EvidenceItem[] = [];
  const failures: string[] = [];
  for (const { source_id, quote } of citations) {
    const source = findSource(source_id, quote, sources);
    if (!source) {
      failures.push(`${source_id} に次の引用はない: 「${quote.slice(0, 80)}」`);
      continue;
    }
    evidence.push({
      type: source.type,
      label: source.label,
      url: source.url,
      quote,
      ...(source.rule_ref ? { rule_ref: source.rule_ref } : {}),
    });
  }
  return { evidence, failures };
}

function findSource(
  id: string,
  quote: string,
  sources: EvidenceSource[],
): EvidenceSource | undefined {
  const matches = (source: EvidenceSource) => containsNormalized(source.text, quote);
  const named = sources.find((s) => s.id === id && matches(s));
  if (named) return named;
  if (normalizeForMatch(quote).length < MIN_LENGTH_TO_RELOCATE) return undefined;
  return sources.find(matches);
}
