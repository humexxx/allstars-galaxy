import { z } from "zod";

import { idSchema } from "./common";

export const attachPlanSheetSchema = z.object({
  planId: idSchema,
  link: z.string().trim().min(1, "Paste the spreadsheet's link").max(500),
});
export type AttachPlanSheetData = z.infer<typeof attachPlanSheetSchema>;

export const resolvePlanSheetSchema = z.object({
  planId: idSchema,
  /** Positions, in the review's list, of the differences to apply. */
  accept: z.array(z.number().int().min(0).max(39)).max(40),
});
export type ResolvePlanSheetData = z.infer<typeof resolvePlanSheetSchema>;
