import { z } from "zod";
import { generateJson } from "../llm/generateJson";

/** match: 模範解答と一致 / mismatch: 食い違う / undetermined: 結論を出していない */
export type ConclusionVerdict = "match" | "mismatch" | "undetermined";

const schema = z.object({
  reason: z.string(),
  verdict: z.enum(["match", "mismatch", "undetermined"]),
});

const SYSTEM = `あなたはカードゲームの裁定回答の採点者です。
回答の結論が、模範解答と同じ内容かどうかだけを判定してください。裁定が正しいかを自分で考え直してはいけません。模範解答を常に正しいものとして扱います。

- match: 質問への答えが模範解答と同じで、理由も模範解答と矛盾しない。言い回し、詳しさ、確信度の違いは問わない。模範解答にある理由を省いていても、まったく書いていなくてもよい。
- mismatch: 質問への答えが模範解答と逆、または一部でも食い違う。答えの向きが同じでも、模範解答とは別の理由だけで結論している場合を含む。
- undetermined: 「根拠不足」「確定できない」などとして、答えを一つに決めていない。場合分けをして、どの場合に当たるかを決めていないものも含む。

reason に、質問への答えと理由をそれぞれ模範解答と比べた結果を1〜2文で書いてから、verdict を決めてください。`;

/**
 * 回答の結論を模範解答の要約と比べる。
 * 語句の有無で見ると「できません」と「不可能」、「墓地に置かれず」と「墓地に置かれる」を
 * 見分けるための例外が増え続けるので、意味で比べる。
 */
export async function judgeConclusion(input: {
  question: string;
  goldSummary: string;
  conclusion: string;
}): Promise<{ verdict: ConclusionVerdict; reason: string }> {
  return generateJson({
    system: SYSTEM,
    user: `質問:\n${input.question}\n\n模範解答:\n${input.goldSummary}\n\n採点する回答の結論:\n${input.conclusion}`,
    jsonSchema: {
      type: "object",
      properties: {
        reason: { type: "string" },
        verdict: { type: "string", enum: ["match", "mismatch", "undetermined"] },
      },
      required: ["reason", "verdict"],
    },
    zodSchema: schema,
    temperature: 0,
    purpose: "eval-judge",
  });
}
