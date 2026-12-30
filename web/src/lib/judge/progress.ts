/**
 * 裁定パイプラインの進捗（回答トークンではない）。
 * UI は stage / message / detail を推論過程パネルに載せてよい。
 */
export type JudgeProgressStage =
  | "resolve_card"
  | "resolve_card_web"
  | "plan"
  | "resolve_scenario"
  | "retrieve"
  | "generate_answer"
  | "check_citations"
  | "revise_answer";

/** status=工程 / draft=回答案の中身 / monologue=検証で弾かれたあとの独り言 */
export type JudgeProgressKind = "status" | "draft" | "monologue";

export type JudgeProgressEvent = {
  stage: JudgeProgressStage;
  message: string;
  kind?: JudgeProgressKind;
  /** 回答案の推論・結論など、message より長い本文 */
  detail?: string;
};

export type JudgeProgressHandler = (event: JudgeProgressEvent) => void;

const STAGE_MESSAGES: Record<JudgeProgressStage, string> = {
  resolve_card: "カード名を解決中…",
  resolve_card_web: "wikiで正式名候補を検索中…",
  plan: "質問を分析中…",
  resolve_scenario: "関連カードを取得中…",
  retrieve: "公式Q&Aを検索中…",
  generate_answer: "総合ルールを読んで回答を作成中…",
  check_citations: "出典を照合中…",
  revise_answer: "出典検証で弾かれたので見直し中…",
};

export function progressEvent(
  stage: JudgeProgressStage,
  message?: string,
  extra?: Pick<JudgeProgressEvent, "kind" | "detail">,
): JudgeProgressEvent {
  return {
    stage,
    message: message ?? STAGE_MESSAGES[stage],
    kind: extra?.kind ?? "status",
    detail: extra?.detail,
  };
}
