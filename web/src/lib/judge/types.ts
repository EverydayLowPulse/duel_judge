import type { AnswerDisplayMeta, AnswerPayload, WithholdPayload } from "../answer/types";
import type { LlmCallRecord } from "../llm/usage";
import type { ResolveCardNameResult } from "../resolve/types";
import type { JudgeProgressEvent, JudgeProgressHandler } from "./progress";

/** 送信前にユーザーが選び切ったカード1枚 */
export type ConfirmedCardInput = {
  cardId: string;
  /** ユーザーが検索に使った表記。略称辞書の学習と事実抽出に使う */
  mention?: string;
};

export type JudgeRequest = {
  question: string;
  cardQuery?: string;
  cardId?: string;
  /**
   * 送信前にユーザーが確定したカード。配列があればカード名解決を行わない。
   * 空配列は「特定のカードが関わらない質問」の明示（推定はしない）。
   */
  confirmedCards?: ConfirmedCardInput[];
  /** カタログのモデルID（推奨）。指定時は provider より優先 */
  model?: string;
  /** 未指定ならサーバの LLM_PROVIDER。model 未指定時の後方互換 */
  provider?: "auto" | "gemini" | "deepseek";
};

/** runJudge の実行オプション（HTTP JSON には載せない） */
export type RunJudgeOptions = {
  onProgress?: JudgeProgressHandler;
  /** 評価用。根拠として渡さない公式Q&A ID */
  excludeQaIds?: string[];
  /** 答える前に LLM に考えさせる（DeepSeek のみ） */
  thinking?: boolean;
};

/** 推論過程パネル用（SSE progress と同型。最終応答にも残す） */
export type ProcessTraceEntry = Pick<
  JudgeProgressEvent,
  "stage" | "message" | "kind" | "detail"
>;

type JudgeDebug = {
  /** LLM に渡したカードと公式Q&AのID（総合ルールは常に全文なので含めない） */
  sourceIds: string[];
  /** 出典と一致しなかった引用 */
  citationFailures?: string[];
  processTrace?: ProcessTraceEntry[];
  /** 例: plan=deepseek:deepseek-flash → answer=deepseek:deepseek-flash */
  llm?: string;
  llmCalls?: LlmCallRecord[];
};

export type JudgeResponse =
  | {
      kind: "answer";
      answer: AnswerPayload;
      display: AnswerDisplayMeta;
      debug?: JudgeDebug;
    }
  | {
      kind: "clarify";
      resolve: Extract<ResolveCardNameResult, { kind: "clarify" }>;
    }
  | {
      kind: "not_found";
      resolve: Extract<ResolveCardNameResult, { kind: "not_found" }>;
    }
  | {
      kind: "withhold";
      withhold: WithholdPayload;
      display: AnswerDisplayMeta;
      debug?: JudgeDebug;
    };
