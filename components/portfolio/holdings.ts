import type { PortfolioTransaction } from "@/types/portfolio";

import { monthlyCredit } from "./next-interest";
import { roundCents } from "@/lib/utils/format";

/** What a holding is. One kind today; a new kind is a new builder, not a new page. */
export type HoldingKind = "method";

/** One contribution inside a holding, and what it has become. */
export type HoldingLot = {
  id: string;
  date: Date;
  contributed: number;
  withdrawn: number;
  value: number;
  gain: number;
};

export type Holding = {
  id: string;
  kind: HoldingKind;
  name: string;
  /** What it is worth today. */
  value: number;
  /** Its part of everything held, 0 to 1. */
  share: number;
  contributed: number;
  withdrawn: number;
  /** Value plus what was taken out, less what was put in. */
  gain: number;
  gainPercent: number;
  /** What it pays a month, in percent. */
  monthlyRoi: number;
  /** What the next monthly run credits at today's value. */
  nextCredit: number;
  /** Oldest first. */
  lots: HoldingLot[];
};


/**
 * What an account holds today, biggest first: its settled buys grouped by
 * method. A method drained to nothing is not a holding; its story is in the
 * transactions.
 */
export function holdingsOf(transactions: readonly PortfolioTransaction[]): Holding[] {
  const withdrawnFrom = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== "withdrawal" || t.status !== "approved" || !t.sourceTransactionId) continue;
    withdrawnFrom.set(
      t.sourceTransactionId,
      (withdrawnFrom.get(t.sourceTransactionId) ?? 0) + parseFloat(t.total)
    );
  }

  const byMethod = new Map<string, Holding>();
  for (const t of transactions) {
    if (t.type !== "buy" || (t.status !== "approved" && t.status !== "closed")) continue;
    const value = parseFloat(t.currentValue || "0");
    const contributed = parseFloat(t.initialValue ?? t.total);
    const withdrawn = withdrawnFrom.get(t.id) ?? 0;
    const monthlyRoi = parseFloat(t.investmentMethod.monthlyRoi);
    const holding = byMethod.get(t.investmentMethod.id) ?? {
      id: t.investmentMethod.id,
      kind: "method" as const,
      name: t.investmentMethod.name,
      value: 0,
      share: 0,
      contributed: 0,
      withdrawn: 0,
      gain: 0,
      gainPercent: 0,
      monthlyRoi,
      nextCredit: 0,
      lots: [],
    };
    holding.value += value;
    holding.contributed += contributed;
    holding.withdrawn += withdrawn;
    if (t.status === "approved" && value > 0 && monthlyRoi > 0) {
      holding.nextCredit += monthlyCredit(value, monthlyRoi);
    }
    holding.lots.push({
      id: t.id,
      date: t.date,
      contributed,
      withdrawn,
      value,
      gain: roundCents(value + withdrawn - contributed),
    });
    byMethod.set(holding.id, holding);
  }

  const held = [...byMethod.values()].filter((h) => h.value > 0);
  const total = held.reduce((sum, h) => sum + h.value, 0);
  return held
    .map((h) => {
      const gain = roundCents(h.value + h.withdrawn - h.contributed);
      return {
        ...h,
        value: roundCents(h.value),
        contributed: roundCents(h.contributed),
        withdrawn: roundCents(h.withdrawn),
        nextCredit: roundCents(h.nextCredit),
        gain,
        gainPercent: h.contributed > 0 ? (gain / h.contributed) * 100 : 0,
        share: total > 0 ? h.value / total : 0,
        lots: [...h.lots].sort((a, b) => a.date.getTime() - b.date.getTime()),
      };
    })
    .sort((a, b) => b.value - a.value);
}
