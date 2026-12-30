/** 公式サイトの取り込みスクリプト（mirror-cards / mirror-qa）の共通処理 */
import { promises as fs } from "node:fs";
import path from "node:path";

const RETRY_DELAYS_MS = [5_000, 15_000, 45_000];

export function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : "true";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (e) {
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay == null) throw e;
      console.warn(
        `[mirror] ${label} 失敗、${delay / 1000}秒後に再試行: ${e instanceof Error ? e.message : e}`,
      );
      await sleep(delay);
    }
  }
}

export async function writeJson(file: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}
