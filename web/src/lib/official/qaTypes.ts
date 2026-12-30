export type QaSearchHit = {
  qaId: string;
  url: string;
  /** 一覧に出ている質問文（要約） */
  questionPreview: string;
};

export type OfficialQa = {
  qaId: string;
  url: string;
  question: string;
  answer: string;
  fetchedAt: string;
};
