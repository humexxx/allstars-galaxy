import { STAGGER_MS } from "@/components/ui/motion-clock";

/**
 * The dashboard finance card's load-in, shared by the chart (client) and the
 * figures (server-rendered, counting up on the client): every series sweeps
 * in and every figure counts up on the app's motion clock, small parts first
 * and net worth last. The whole card lands in ~1.4s.
 */

/** When each part starts: cash, portfolio, debt, owed to you, net worth. */
export const DRAW_ORDER = {
  trading: 0,
  investments: 1,
  debt: 2,
  receivables: 3,
  netWorth: 4,
} as const;

export function drawDelay(key: keyof typeof DRAW_ORDER): number {
  return DRAW_ORDER[key] * STAGGER_MS;
}

/**
 * Fired on `window` when a projection chart starts drawing. The card's
 * figures count up from it, not from hydration: the chart arrives in its own
 * chunk and measures itself first, so a count started at hydration ended
 * before the line it names had begun.
 */
export const CHART_START_EVENT = "finance-chart:start";
/** How long a figure waits for that chart before counting anyway (no chart, a slow chunk). */
export const CHART_START_FALLBACK_MS = 600;
