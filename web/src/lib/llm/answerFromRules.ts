import { z } from "zod";
import type { Citation } from "../answer/citations";
import type { EvidenceSource } from "../answer/types";
import { generateJson } from "./generateJson";

export type DraftAnswer = {
  reasoning: string;
  evidence: Citation[];
  conclusion: string;
  confidence: "high" | "medium" | "low";
  confidence_note: string;
};

const answerSchema = z.object({
  issue: z.string().default(""),
  reasoning: z.string(),
  evidence: z.array(z.object({ source_id: z.string(), quote: z.string() })),
  conclusion: z.string(),
  confidence: z.enum(["high", "medium", "low"]),
  confidence_note: z.string(),
});

/** 上から順に書かせる。結論を先に書くと、推論が結論の後付けになる */
const answerJsonSchema = {
  type: "object",
  properties: {
    issue: { type: "string", description: "質問が聞いていること。1文" },
    reasoning: {
      type: "string",
      description: "条文番号を示しながら、起きることを順に追った説明",
    },
    evidence: {
      type: "array",
      items: {
        type: "object",
        properties: {
          source_id: {
            type: "string",
            description: "rule:条文番号 / qa:番号 / card:番号。例: rule:101.1",
          },
          quote: { type: "string", description: "出典から一字一句写した、ひと続きの文" },
        },
        required: ["source_id", "quote"],
      },
    },
    conclusion: { type: "string", description: "質問への答えと決め手の理由。1〜2文" },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    confidence_note: { type: "string", description: "確信度の理由。短く" },
  },
  required: [
    "issue",
    "reasoning",
    "evidence",
    "conclusion",
    "confidence",
    "confidence_note",
  ],
};

/**
 * どの質問にも同じ手順だけを書く。
 * 特定の能力・カード・論点への答えや注意は書かない（AGENTS.md）。
 */
const INSTRUCTIONS = `あなたはデュエル・マスターズの裁定を確認するアシスタントです。
上の総合ルール全文と、このあと渡すカードの能力・公式Q&Aだけを根拠に、質問に答えてください。

手順:
1. 質問が聞いていること（論点）を1つに絞る。質問に起きたこととして書かれている出来事は、成立したものとして扱う。成立するかを確かめたり、疑ったりしない。
2. カードの能力を読み、論点に関わる部分がどの種類の能力か、いつ、何を条件に働くかを確かめる。
3. 総合ルール全文から、論点に関わる条文を探す。総則だけで決めず、個別の条文、例外、参照先の条文も確かめる。
4. ゲームで起きることを順に追い、それぞれの時点の状態を条文と能力に当てはめる。
5. 公式Q&Aは、質問と状況が同じならその答えに従う。状況が違うなら、答えだけを写さず、理由の部分が今回にも当てはまるかを確かめて使う。
6. 結論が、カードの能力・条文・Q&Aのどれとも食い違わないかを確かめる。

書き方:
- reasoning には手順2〜6の考えを、使った条文番号とともに書く。
- evidence には結論を支える根拠だけを入れる（目安は1〜4件）。quote は出典の文を一字一句そのまま写し、省略や言い換え、離れた文の連結をしない。
- conclusion は質問に直接答え、決め手の理由を添える。
- confidence は、同じ状況の公式Q&Aがあれば high、似た状況のQ&Aから当てはめたなら medium、総合ルールとカードの能力だけから導いたなら low にする。
- 資料から答えを決められないときは、evidence を空にし、conclusion に何が分からないかを書く。
- 免責文は書かない。`;

/**
 * 総合ルール全文を渡して回答を作る。
 * 全文と手順を先頭に固定し、質問ごとに変わるものを後ろに置く（先頭が同じだと API のキャッシュが使える）。
 */
export async function answerFromRules(input: {
  question: string;
  rulesText: string;
  /** カードと公式Q&A */
  sources: EvidenceSource[];
  /** 1回目の引用が出典になかったときの、照合の結果 */
  citationFailures?: string[];
  thinking?: boolean;
}): Promise<DraftAnswer> {
  const sources = input.sources
    .map((s) => `[${s.id}] ${s.label}\n${s.text}`)
    .join("\n\n");
  const retry = input.citationFailures?.length
    ? `\n\n前回の回答は、引用が出典の文と一致しませんでした。\n${input.citationFailures
        .map((f) => `- ${f}`)
        .join("\n")}\n出典の文をそのまま写し直してください。`
    : "";

  return generateJson({
    system: `# デュエル・マスターズ総合ゲームルール（全文）\n\n${input.rulesText}\n\n# 指示\n\n${INSTRUCTIONS}`,
    user: `# カードと公式Q&A\n\n${sources || "（なし）"}\n\n# 質問\n\n${input.question}${retry}`,
    jsonSchema: answerJsonSchema,
    zodSchema: answerSchema,
    temperature: 0.2,
    thinking: input.thinking,
    purpose: "answer",
  });
}
