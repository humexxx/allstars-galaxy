import type { PortfolioTransaction } from "@/types/portfolio";

export type MethodShare = {
  methodId: string;
  name: string;
  /** What the account holds in the method today. */
  value: number;
  /** Its part of everything held, 0 to 1. */
  share: number;
  /** Buys still holding money in it. */
  positions: number;
  /** What it pays a month, in percent. */
  monthlyRoi: number;
};

/**
 * What an account holds in each method, biggest first: its settled buys'
 * current value, the same sum the Balance card shows (a buy drained by
 * withdrawals holds nothing and counts as no position).
 */
export function methodDistribution(transactions: readonly PortfolioTransaction[]): MethodShare[] {
  const byMethod = new Map<string, MethodShare>();
  for (const t of transactions) {
    if (t.type !== "buy" || (t.status !== "approved" && t.status !== "closed")) continue;
    const value = parseFloat(t.currentValue || "0");
    if (!(value > 0)) continue;
    const held = byMethod.get(t.investmentMethod.id) ?? {
      methodId: t.investmentMethod.id,
      name: t.investmentMethod.name,
      value: 0,
      share: 0,
      positions: 0,
      monthlyRoi: parseFloat(t.investmentMethod.monthlyRoi),
    };
    held.value += value;
    held.positions += 1;
    byMethod.set(held.methodId, held);
  }
  const total = [...byMethod.values()].reduce((sum, m) => sum + m.value, 0);
  return [...byMethod.values()]
    .map((m) => ({ ...m, share: total > 0 ? m.value / total : 0 }))
    .sort((a, b) => b.value - a.value);
}
