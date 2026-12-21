import { z } from "zod";

import { httpUrlSchema, idSchema } from "@/schemas/common";
import { INTEGRATION_REQUEST_STATUSES } from "@/types/integration-requests";

/** Blank optional fields arrive as "" from the form and are stored as null. */
const blankToNull = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? null : value;

export const suggestIntegrationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the service's name")
    .max(80, "Keep the name under 80 characters"),
  purpose: z.preprocess(
    blankToNull,
    z.string().trim().max(500, "Keep it under 500 characters").nullable().default(null)
  ),
  url: z.preprocess(
    blankToNull,
    z
      .string()
      .trim()
      .refine((value) => httpUrlSchema.safeParse(value).success, "Enter a full link, like https://example.com")
      .nullable()
      .default(null)
  ),
});
export type SuggestIntegrationInput = z.input<typeof suggestIntegrationSchema>;
export type SuggestIntegrationData = z.infer<typeof suggestIntegrationSchema>;

export const integrationRequestStatusSchema = z.enum(INTEGRATION_REQUEST_STATUSES);

export const updateIntegrationRequestStatusSchema = z.object({
  id: idSchema,
  status: integrationRequestStatusSchema,
});
export type UpdateIntegrationRequestStatusData = z.infer<typeof updateIntegrationRequestStatusSchema>;
