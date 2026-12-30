import { AsyncLocalStorage } from "node:async_hooks";

export type LlmTokens = {
  input: number;
  /** input のうち、API のキャッシュが使われた分 */
  cachedInput: number;
  output: number;
};

/** 1回の裁定の中で呼んだ LLM の記録 */
export type LlmCallRecord = {
  provider: "gemini" | "deepseek";
  model: string;
  /** 呼び出し目的（任意） */
  purpose?: string;
  tokens?: LlmTokens;
};

const storage = new AsyncLocalStorage<LlmCallRecord[]>();

/** fn の中で呼んだ LLM を記録する。同時に動く別の裁定とは混ざらない */
export async function captureLlmUsage<T>(
  fn: () => Promise<T>,
): Promise<{ result: T; calls: LlmCallRecord[] }> {
  const calls: LlmCallRecord[] = [];
  const result = await storage.run(calls, fn);
  return { result, calls };
}

export function recordLlmCall(record: LlmCallRecord): void {
  storage.getStore()?.push(record);
}

/** UI向けの短い要約（例: plan=gemini:… → answer=gemini:…） */
export function summarizeLlmUsage(calls: LlmCallRecord[]): string | undefined {
  if (calls.length === 0) return undefined;
  const parts = calls.map((c) => {
    const id = `${c.provider}:${c.model}`;
    return c.purpose ? `${c.purpose}=${id}` : id;
  });
  // 連続重複を畳む
  const compact: string[] = [];
  for (const p of parts) {
    if (compact[compact.length - 1] !== p) compact.push(p);
  }
  return compact.join(" → ");
}
