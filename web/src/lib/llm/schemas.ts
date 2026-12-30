import { z } from "zod";

export const searchPlanModelSchema = z.object({
  cardMentions: z
    .array(
      z.object({
        mention: z.string(),
        role: z.enum([
          "attacker",
          "intermediate",
          "ability_source",
          "other",
        ]),
        relevantAbility: z.string(),
      }),
    )
    .default([]),
  qaQueries: z.array(z.string()).default([]),
});
