/**
 * What the debt rules say when they refuse a value. Apart from
 * `schemas/finance.ts` so the debt form can say the same thing without
 * bringing zod and every finance schema into the page.
 */
export const MONTHLY_RATE_TOO_HIGH =
  "Monthly rate is a decimal: 0.02 means 2% per month. Values above 1 (100% a month) aren't valid — divide an annual % by 1200.";

export const SHARE_TOO_HIGH = "Use a decimal between 0 and 1 (0.03 means 3%).";

export const FIXED_DEBT_NEEDS_PAYMENT =
  "Fixed-payment debt with interest needs a non-zero monthly payment.";
