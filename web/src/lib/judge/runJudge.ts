import { resolveCitations } from "../answer/citations";
import { alignConfidence } from "../answer/confidence";
import type { AnswerDisplayMeta, EvidenceSource } from "../answer/types";
import { isKeywordName } from "../cards/keywordNames";
import { answerFromRules } from "../llm/answerFromRules";
import { planSearchWithGemini } from "../llm/searchPlanner";
import {
  captureLlmUsage,
  summarizeLlmUsage,
  type LlmCallRecord,
} from "../llm/usage";
import { fetchCardDetail } from "../official/card";
import type { OfficialQa } from "../official/qaTypes";
import type { OfficialCard } from "../official/types";
import {
  resolveCardById,
  resolveCardName,
} from "../resolve/resolveCardName";
import type { ResolveCardNameResult } from "../resolve/types";
import { RULE_PDF_URL } from "../rules/constants";
import { ensureRulesDocument } from "../rules/ensureRulesDocument";
import { rulesText } from "../rules/rulesDocument";
import type { RuleSection } from "../rules/types";
import { retrieveQaArticles } from "./retrieveQa";
import {
  buildConfirmedScenarioCards,
  resolveScenarioCards,
  type ScenarioCard,
} from "./scenarioCards";
import { progressEvent } from "./progress";
import type {
  ConfirmedCardInput,
  JudgeRequest,
  JudgeResponse,
  ProcessTraceEntry,
  RunJudgeOptions,
} from "./types";

export type { JudgeRequest, JudgeResponse, RunJudgeOptions } from "./types";
export type { JudgeProgressEvent, JudgeProgressStage } from "./progress";

/** 1回の回答に渡す公式Q&Aの上限 */
const MAX_QA_ARTICLES = 8;

const DISCLAIMER =
  "本回答は公式裁定の代替ではありません。大会ではジャッジに確認してください。";

function displayMeta(): AnswerDisplayMeta {
  return {
    disclaimer: DISCLAIMER,
    last_synced_at: null,
  };
}

function withDebug(
  result: JudgeResponse,
  processTrace: ProcessTraceEntry[],
  calls: LlmCallRecord[],
): JudgeResponse {
  if (result.kind !== "answer" && result.kind !== "withhold") return result;
  return {
    ...result,
    debug: {
      sourceIds: [],
      ...result.debug,
      processTrace,
      llm: summarizeLlmUsage(calls),
      llmCalls: calls,
    },
  };
}

function citationFailureMonologue(failures: string[]): string {
  return `引用が出典の文と一致しなかった（${failures.slice(0, 3).join(" / ")}）。出典を写し直す。`;
}

/**
 * 裁定の流れ:
 * カードの確定 → 公式Q&Aの検索 → 総合ルール全文・カード・Q&Aを渡して回答 → 引用の照合
 *
 * 質問の論点を分類して処理を分けることはしない。どの質問にも同じ資料の渡し方と手順を使う。
 *
 * options.onProgress で段階進捗を受け取れる（回答トークンのストリームではない）。
 */
export async function runJudge(
  req: JudgeRequest,
  options?: RunJudgeOptions,
): Promise<JudgeResponse> {
  const processTrace: ProcessTraceEntry[] = [];
  const { result, calls } = await captureLlmUsage(() =>
    runJudgePipeline(req, {
      ...options,
      onProgress: (event) => {
        processTrace.push({
          stage: event.stage,
          message: event.message,
          kind: event.kind,
          detail: event.detail,
        });
        options?.onProgress?.(event);
      },
    }),
  );
  return withDebug(result, processTrace, calls);
}

async function runJudgePipeline(
  req: JudgeRequest,
  options?: RunJudgeOptions,
): Promise<JudgeResponse> {
  const report = (
    stage: Parameters<typeof progressEvent>[0],
    message?: string,
    extra?: Parameters<typeof progressEvent>[2],
  ) => {
    options?.onProgress?.(progressEvent(stage, message, extra));
  };

  const question = req.question.trim();
  if (!question) {
    return {
      kind: "withhold",
      withhold: {
        kind: "withhold",
        reason: "質問が空です",
        tried: [],
        next_hint: "裁定したい状況を書いてください。",
      },
      display: displayMeta(),
    };
  }

  let cardQuery = req.cardQuery?.trim();
  let resolve: ResolveCardNameResult | null = null;

  // 送信前にユーザーが確定していれば名前解決は一切しない。
  // 読み仮名・ひらがな表記は正式名と一致せず、公式への空打ちを積み上げるだけになる。
  let confirmed: ConfirmedCard[] | null = null;
  if (req.confirmedCards) {
    report("resolve_card", "確定したカードを読み込み中…");
    confirmed = await loadConfirmedCards(req.confirmedCards);
  } else {
    // カード解決（公式0件時は内部で dmwiki 補助→公式再検索）
    if (req.cardId && cardQuery) {
      report("resolve_card", "指定カードを取得中…");
      resolve = await resolveCardById(cardQuery, req.cardId);
    } else if (cardQuery) {
      report("resolve_card");
      resolve = await resolveCardName(cardQuery);
    }

    if (resolve?.kind === "clarify") {
      return { kind: "clarify", resolve };
    }
    if (resolve?.kind === "not_found") {
      return { kind: "not_found", resolve };
    }
  }

  const card =
    confirmed?.[0]?.card ??
    (resolve?.kind === "resolved" ? resolve.card : undefined);
  if (confirmed && !cardQuery) {
    cardQuery =
      confirmed
        .map((item) => item.mention ?? item.card.officialName)
        .join(" / ") || undefined;
  }
  report("plan");
  const plan = await planSearchWithGemini({
    question,
    card,
    cards: confirmed?.map((item) => item.card),
  });

  let scenarioCards: ScenarioCard[];
  if (confirmed) {
    scenarioCards = buildConfirmedScenarioCards({ plan, cards: confirmed });
  } else {
    report("resolve_scenario");
    const scenarioResolved = await resolveScenarioCards({
      plan,
      primaryCard: card,
    });
    scenarioCards = scenarioResolved.cards;

    // 解決できなかった言及は推測で進めず聞き返す
    const askWithCandidates = scenarioResolved.askAbout.filter(
      (a) => a.candidates.length > 0,
    );
    if (askWithCandidates.length > 0) {
      const first = askWithCandidates[0]!;
      return {
        kind: "clarify",
        resolve: {
          kind: "clarify",
          query: first.mention,
          source: "official_search",
          note: first.note,
          questions: askWithCandidates.map((a) => ({
            about: a.mention,
            candidates: a.candidates.map((c) => ({
              official_name: c.officialName,
              card_id: c.cardId,
              detail_url: c.detailUrl,
              cost: c.cost,
              civilizations: c.civilizations,
              card_type: c.cardType,
            })),
          })),
          candidates: first.candidates,
        },
      };
    }
    const askUnresolved = scenarioResolved.askAbout.filter(
      (a) => a.candidates.length === 0,
    );
    if (askUnresolved.length > 0) {
      return {
        kind: "not_found",
        resolve: {
          kind: "not_found",
          query: askUnresolved.map((a) => a.mention).join(" / "),
          note: askUnresolved.map((a) => a.note).join(" "),
        },
      };
    }

    // カード語句で指定したカードに、略称メンションを安全に紐づける
    // （ドッコイ等の別カードには付けない。名前の包含／部分列、または略称辞書で判定）
    if (card) {
      for (const mention of plan.cardMentions) {
        if (mention.role === "other") continue;
        const alreadyResolved = scenarioCards.some(
          (resolved) =>
            normalizeCardName(resolved.mention) ===
              normalizeCardName(mention.mention) ||
            normalizeCardName(resolved.card.officialName) ===
              normalizeCardName(mention.mention),
        );
        if (alreadyResolved) continue;
        // 読み仮名略称は正式名の部分列にならないことがある（ダーバンデ ↛ Drache）
        // その場合は resolveScenarioCards 側の略称辞書解決に任せる
        if (!looksLikeCardMention(mention.mention, card.officialName)) continue;
        scenarioCards.push({
          mention: mention.mention,
          role: mention.role,
          relevantAbility: mention.relevantAbility,
          card,
        });
      }
    }

    const unresolvedMentions = plan.cardMentions.filter(
      (mention) =>
        mention.role !== "other" &&
        !isKeywordName(mention.mention) &&
        !scenarioCards.some(
          (resolved) =>
            normalizeCardName(resolved.mention) ===
              normalizeCardName(mention.mention) ||
            normalizeCardName(resolved.card.officialName) ===
              normalizeCardName(mention.mention) ||
            looksLikeCardMention(mention.mention, resolved.card.officialName),
        ),
    );
    if (unresolvedMentions.length > 0) {
      return {
        kind: "not_found",
        resolve: {
          kind: "not_found",
          query: unresolvedMentions.map((item) => item.mention).join(" / "),
          note: `次のカードを公式DBで確定できませんでした: ${unresolvedMentions
            .map((item) => item.mention)
            .join("、")}。正式名を「カード語句」に入れて、同じ質問をもう一度送ってください。`,
        },
      };
    }
  }
  const cards = uniqueCards(scenarioCards.map((item) => item.card));

  report("retrieve");
  const [rules, qaArticles] = await Promise.all([
    ensureRulesDocument(),
    retrieveQaArticles({
      question,
      queries: plan.qaQueries,
      maxArticles: MAX_QA_ARTICLES,
      excludeQaIds: options?.excludeQaIds,
    }),
  ]);
  const sources: EvidenceSource[] = [
    ...cards.map(cardSource),
    ...qaArticles.map(qaSource),
  ];
  const citable = [...sources, ...rules.sections.map(ruleSource)];
  const sourceIds = sources.map((s) => s.id);

  const draftInput = {
    question,
    rulesText: rulesText(rules),
    sources,
    thinking: options?.thinking,
  };
  report("generate_answer");
  let draft = await answerFromRules(draftInput);
  report("check_citations");
  let citations = resolveCitations(draft.evidence, citable);

  // 引用の写し間違いだけなら直せるので、1回だけ書き直させる
  if (draft.evidence.length > 0 && citations.failures.length > 0) {
    report("revise_answer", citationFailureMonologue(citations.failures), {
      kind: "monologue",
    });
    draft = await answerFromRules({
      ...draftInput,
      citationFailures: citations.failures,
    });
    report("check_citations", "見直し後の出典を再照合中…");
    citations = resolveCitations(draft.evidence, citable);
  }

  if (citations.failures.length > 0) {
    const undecided = draft.evidence.length === 0;
    return {
      kind: "withhold",
      withhold: {
        kind: "withhold",
        reason: undecided
          ? draft.conclusion || "資料から答えを決められませんでした"
          : "引用が公式の文章と一致しないため、回答を保留しました",
        tried: ["公式Q&A検索", "総合ルール全文の参照", "引用の照合"],
        next_hint:
          "関係するカードをすべて選び、状況を具体的に書いて、もう一度試してください。",
      },
      display: displayMeta(),
      debug: { sourceIds, citationFailures: citations.failures },
    };
  }

  return {
    kind: "answer",
    answer: alignConfidence({
      kind: "answer",
      resolved_cards: cards.map((item) => ({
        query:
          scenarioCards.find((s) => s.card.cardId === item.cardId)?.mention ??
          item.officialName,
        official_name: item.officialName,
        card_id: item.cardId,
        detail_url: item.detailUrl,
      })),
      evidence: citations.evidence,
      reasoning: draft.reasoning,
      conclusion: draft.conclusion,
      confidence: draft.confidence,
      confidence_note: draft.confidence_note,
    }),
    display: displayMeta(),
    debug: { sourceIds },
  };
}

function cardSource(card: OfficialCard): EvidenceSource {
  return {
    id: `card:${card.cardId}`,
    type: "card",
    label: card.officialName,
    url: card.detailUrl,
    text: cardText(card),
  };
}

function qaSource(article: OfficialQa): EvidenceSource {
  return {
    id: `qa:${article.qaId}`,
    type: "qa",
    label: "公式Q&A",
    url: article.url,
    text: `Q: ${article.question}\nA: ${article.answer}`,
  };
}

function ruleSource(section: RuleSection): EvidenceSource {
  return {
    id: `rule:${section.ref}`,
    type: "rule",
    label: `総合ルール ${section.ref}`,
    url: RULE_PDF_URL,
    text: section.text,
    rule_ref: section.ref,
  };
}

type ConfirmedCard = { card: OfficialCard; mention?: string };

/**
 * 送信前に確定したカードを cardId から読む（詳細はキャッシュ優先）。
 *
 * ユーザーが検索に使った表記は略称辞書へ 1対N で追記する。手書きシードを増やさずに
 * 「この表記はこのカード」を確認済み事実として蓄積し、次回の名前解決を通す。
 */
async function loadConfirmedCards(
  items: ConfirmedCardInput[],
): Promise<ConfirmedCard[]> {
  const out: ConfirmedCard[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    if (seen.has(item.cardId)) continue;
    seen.add(item.cardId);

    if (item.mention) {
      const resolved = await resolveCardById(item.mention, item.cardId);
      if (resolved.kind === "resolved") {
        out.push({ card: resolved.card, mention: item.mention });
        continue;
      }
    }
    out.push({ card: await fetchCardDetail(item.cardId) });
  }

  return out;
}

function cardText(card: OfficialCard): string {
  const faceSummary =
    card.faces?.length > 1
      ? `面数: ${card.faces.length}（ツインパクト等。質問が指す面だけを使う）\n`
      : "";
  return `${card.officialName}
カード種類: ${card.cardType ?? "不明"}
${faceSummary}文明: ${card.civilizations.join("/") || "不明"}
パワー: ${card.power ?? "不明"}
コスト: ${card.cost ?? "不明"}
マナ: ${card.manaValue ?? "不明"}
種族: ${card.races.join("/") || "不明"}
${card.abilityText}`;
}

function uniqueCards(cards: OfficialCard[]): OfficialCard[] {
  const map = new Map<string, OfficialCard>();
  for (const card of cards) {
    if (!map.has(card.officialName)) map.set(card.officialName, card);
  }
  return [...map.values()];
}

function normalizeCardName(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[・･\s　「」『』《》≪≫:：]/g, "")
    .toLowerCase();
}

/**
 * 略称が正式名を指すかのゆるい判定。
 * 例: 「ワルプリS」→「ワルスラ・プリンスS」（文字の部分列）
 */
function looksLikeCardMention(mention: string, officialName: string): boolean {
  const m = normalizeCardName(mention);
  const n = normalizeCardName(officialName);
  if (m.length < 3) return false;
  if (n === m || n.includes(m) || m.includes(n)) return true;
  let i = 0;
  for (const ch of n) {
    if (ch === m[i]) i += 1;
    if (i >= m.length) return true;
  }
  return false;
}
