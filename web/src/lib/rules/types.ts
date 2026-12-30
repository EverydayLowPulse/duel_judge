/** 総合ルールの1条文（見出し・項・枝番ごと） */
export type RuleSection = {
  /** 例: "111" / "111.1" / "100.2a" */
  ref: string;
  /** 番号を含む本文 */
  text: string;
};

/** 総合ルール全文。sections を順につなげると本文になる */
export type RulesDocument = {
  version: string;
  sourceUrl: string;
  builtAt: string;
  sections: RuleSection[];
};
