import type { OfficialCard } from "../official/types";
import { extractSearchKeywords } from "../judge/extractKeywords";
import { isKeywordName } from "../cards/keywordNames";
import { generateJson } from "./generateJson";
import { searchPlanModelSchema } from "./schemas";

export type SearchPlan = {
  /** 質問に出てくるカード名・略称。カードの確定に使う */
  cardMentions: Array<{
    mention: string;
    role: "attacker" | "intermediate" | "ability_source" | "other";
    relevantAbility: string;
  }>;
  /** 公式Q&Aの検索窓に1件ずつ渡す短い検索語 */
  qaQueries: string[];
};

const searchPlanSchema = {
  type: "object",
  properties: {
    cardMentions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          mention: { type: "string" },
          role: {
            type: "string",
            enum: ["attacker", "intermediate", "ability_source", "other"],
          },
          relevantAbility: { type: "string" },
        },
        required: ["mention", "role", "relevantAbility"],
      },
    },
    qaQueries: { type: "array", items: { type: "string" } },
  },
  required: ["cardMentions", "qaQueries"],
};

const SYSTEM = `あなたはデュエル・マスターズの公式Q&Aを探すための検索語を作ります。
裁定の結論は出しません。「可能」「不可能」のような結論も検索語に入れません。

cardMentions:
- 質問に出てくるカード名・略称を、質問の表記のまま mention に入れる。別の名前に置き換えない。
- キーワード能力の名前（侵略、S・トリガーなど）はカード名ではないので入れない。
- role は質問での役割。分からなければ other。relevantAbility はそのカードの関係する能力名。なければ空文字。

qaQueries:
- 公式Q&Aの質問文に出てきそうな語を、1〜3語の短い検索語にして3〜5件作る。
- 質問に出てくる能力名での検索と、起きていることを一般的な言葉にした検索の両方を入れる。
- 動詞は「選ぶ」「唱える」「攻撃する」のような基本形にする。
- 与えられていないカード名を作らない。`;

/**
 * 質問から、カード名と公式Q&Aの検索語を取り出す。
 * 生成結果は検索にだけ使い、回答の evidence には使わない。
 */
export async function planSearchWithGemini(input: {
  question: string;
  card?: OfficialCard;
  /** 送信前にユーザーが確定した全カード。指定時は能力テキストを全件渡す */
  cards?: OfficialCard[];
}): Promise<SearchPlan> {
  const contextCards =
    input.cards && input.cards.length > 0
      ? input.cards
      : input.card
        ? [input.card]
        : [];
  const cardContext =
    contextCards.length > 0
      ? contextCards
          .map(
            (card) =>
              `確定カード: ${card.officialName}\n能力テキスト:\n${card.abilityText}`,
          )
          .join("\n\n")
      : "確定カード: なし";

  try {
    const parsed = await generateJson({
      system: SYSTEM,
      user: `ユーザー質問:\n${input.question}\n\n${cardContext}`,
      jsonSchema: searchPlanSchema,
      zodSchema: searchPlanModelSchema,
      temperature: 0.1,
      purpose: "plan",
    });
    return sanitizePlan(parsed, { cards: contextCards });
  } catch {
    // 検索プランナーの混雑・一時障害で裁定全体を止めない。
    return deterministicFallback({
      question: input.question,
      cards: contextCards,
    });
  }
}

function sanitizePlan(
  raw: Partial<SearchPlan>,
  input: { cards: OfficialCard[] },
): SearchPlan {
  const rawMentions = cleanCardMentions(raw.cardMentions);
  const keywordMentions = rawMentions
    .filter((m) => isKeywordName(m.mention))
    .map((m) => m.mention);
  const cardMentions = rawMentions
    .filter((m) => !isKeywordName(m.mention))
    .slice(0, 6);
  const qaQueries = unique([
    ...cleanList(raw.qaQueries).slice(0, 5),
    ...input.cards.map((card) => card.officialName),
    ...keywordMentions,
  ]).slice(0, 10);

  return { cardMentions, qaQueries };
}

function deterministicFallback(input: {
  question: string;
  cards: OfficialCard[];
}): SearchPlan {
  return {
    cardMentions: input.cards.map((card) => ({
      mention: card.officialName,
      role: "other" as const,
      relevantAbility: "",
    })),
    qaQueries: unique([
      ...input.cards.map((card) => card.officialName),
      ...extractSearchKeywords(input.question),
    ]).slice(0, 8),
  };
}

function cleanCardMentions(value: unknown): SearchPlan["cardMentions"] {
  if (!Array.isArray(value)) return [];
  const roles = new Set([
    "attacker",
    "intermediate",
    "ability_source",
    "other",
  ]);
  return value
    .filter((v): v is Record<string, unknown> => !!v && typeof v === "object")
    .map((v) => ({
      mention: typeof v.mention === "string" ? v.mention.trim() : "",
      role: roles.has(String(v.role))
        ? (v.role as SearchPlan["cardMentions"][number]["role"])
        : ("other" as const),
      relevantAbility:
        typeof v.relevantAbility === "string"
          ? v.relevantAbility.trim()
          : "",
    }))
    .filter((v) => v.mention.length >= 2);
}

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.replace(/\s+/g, " ").trim())
    .filter((v) => v.length >= 2 && v.length <= 80);
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))];
}
