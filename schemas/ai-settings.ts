import { z } from "zod";

import { AI_EFFORT_IDS, AI_FEATURE_IDS, AI_MODEL_IDS } from "@/lib/ai/models";
import { isoDateSchema } from "@/schemas/common";

/** What an admin can change about the app's AI: any of its fields. */
export const updateAiSettingsSchema = z
  .object({
    model: z.enum(AI_MODEL_IDS).optional(),
    effort: z.enum(AI_EFFORT_IDS).optional(),
    /** One feature's own model; null hands it back to the app's. */
    featureModel: z
      .object({ feature: z.enum(AI_FEATURE_IDS), model: z.enum(AI_MODEL_IDS).nullable() })
      .optional(),
    /** One feature's own effort; null hands it back to the app's. */
    featureEffort: z
      .object({ feature: z.enum(AI_FEATURE_IDS), effort: z.enum(AI_EFFORT_IDS).nullable() })
      .optional(),
    apiKeyExpiresOn: isoDateSchema.nullable().optional(),
  })
  .refine((v) => Object.values(v).some((field) => field !== undefined), {
    message: "Nothing to change",
  });

export type UpdateAiSettingsData = z.infer<typeof updateAiSettingsSchema>;
