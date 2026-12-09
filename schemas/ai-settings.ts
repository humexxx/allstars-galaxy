import { z } from "zod";

import { AI_EFFORT_IDS, AI_MODEL_IDS } from "@/lib/ai/models";
import { isoDateSchema } from "@/schemas/common";

/** What an admin can change about the app's AI: any of its fields. */
export const updateAiSettingsSchema = z
  .object({
    model: z.enum(AI_MODEL_IDS).optional(),
    effort: z.enum(AI_EFFORT_IDS).optional(),
    apiKeyExpiresOn: isoDateSchema.nullable().optional(),
  })
  .refine((v) => v.model !== undefined || v.effort !== undefined || v.apiKeyExpiresOn !== undefined, {
    message: "Nothing to change",
  });

export type UpdateAiSettingsData = z.infer<typeof updateAiSettingsSchema>;
