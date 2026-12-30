import { z } from "zod";

import { MAX_MILESTONES } from "@/lib/finance/milestones";

/** Upper bound on a single milestone — a trillion is well past any plan. */
const MAX_MILESTONE = 1_000_000_000_000;

export const setFinanceMilestonesSchema = z.object({
  milestones: z
    .array(z.number().finite().min(0).max(MAX_MILESTONE))
    .max(MAX_MILESTONES)
    // Sorted + de-duplicated here so the chart never has to care: two equal
    // milestones would stack two labels on the same pixel.
    .transform((values) => [...new Set(values)].sort((a, b) => a - b)),
});

export type SetFinanceMilestonesInput = z.input<
  typeof setFinanceMilestonesSchema
>;
