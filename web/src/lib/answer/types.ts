export type EvidenceItem = {
  type: "qa" | "rule" | "card";
  label: string;
  url: string;
  quote: string;
  rule_ref?: string;
};

export type AnswerPayload = {
  kind: "answer";
  resolved_cards: Array<{
    query: string;
    official_name: string;
    card_id: string;
    detail_url: string;
  }>;
  evidence: EvidenceItem[];
  reasoning?: string;
  conclusion: string;
  confidence: "high" | "medium" | "low";
  confidence_note: string;
};

export type WithholdPayload = {
  kind: "withhold";
  reason: string;
  tried: string[];
  next_hint: string;
};

/** アプリ側で付与する表示用メタ */
export type AnswerDisplayMeta = {
  disclaimer: string;
  last_synced_at: string | null;
};

/** 回答の根拠にしてよい公式の文章1件（条文・Q&A・カード） */
export type EvidenceSource = {
  /** モデルに名指しさせるID。例: "rule:101.4a" / "qa:42363" / "card:dm22ex1-011" */
  id: string;
  type: "qa" | "rule" | "card";
  label: string;
  url: string;
  text: string;
  rule_ref?: string;
};
