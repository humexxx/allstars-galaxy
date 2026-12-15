import { z } from "zod";

/** Any row id. zod v4's `z.uuid()` (the `z.string().uuid()` form is deprecated). */
export const idSchema = z.uuid();
export type IdData = z.infer<typeof idSchema>;

/**
 * A calendar day, `YYYY-MM-DD`. Postgres `date` columns carry no timezone, so
 * the string form is the value — not a Date, which would pick one up.
 */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Must be a YYYY-MM-DD date")
  // The shape alone lets 2026-13-45 through, and Postgres answers that with
  // an error the user reads as "Action failed".
  .refine((value) => {
    const day = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
  }, "Must be a real calendar day");
export type IsoDateData = z.infer<typeof isoDateSchema>;

/** Non-negative money, up to 2 decimals — mirrors the DB CHECK constraints. */
export const moneySchema = z
  .string()
  .regex(/^\d{1,13}(\.\d{1,2})?$/, "Must be a non-negative number with up to 2 decimals");
export type MoneyData = z.infer<typeof moneySchema>;

/**
 * A web address a page may link to. `z.url()` alone takes `javascript:` and
 * `data:`, and these end up in an `href` on pages anyone with a link can open.
 */
export const httpUrlSchema = z
  .url()
  .max(2000)
  .refine((value) => /^https?:\/\//i.test(value), "Must be an http(s) address");
export type HttpUrlData = z.infer<typeof httpUrlSchema>;

/**
 * A plan's or a trip's colour: a palette slot or a 6-digit hex. The value is
 * written straight into a `style` attribute and an SVG `stroke`, so arbitrary
 * CSS has no business there.
 */
export const colorSchema = z
  .string()
  .regex(/^(#[0-9a-fA-F]{6}|var\(--chart-[1-5]\))$/, "Unsupported colour");
