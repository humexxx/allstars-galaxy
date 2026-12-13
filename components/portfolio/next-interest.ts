import type { PortfolioTransaction } from "@/types/portfolio";

export type NextInterest = {
  /** The day it is credited, `YYYY-MM-DD`: the 1st of next month. */
  day: string;
  /** What the balances held today would be credited at their methods' rates. */
  amount: number;
  /** The methods paying it, biggest credit first. */
  methods: { name: string; monthlyRoi: number }[];
};

/** One buy's monthly credit, rounded to the cent as the monthly run rounds it. */
export function monthlyCredit(held: number, monthlyRoi: number): number {
  // In whole cents and millionths of a percent: the run rounds exact numerics,
  // and a float product lands a cent under it on a half-cent tie.
  const cents = BigInt(Math.round(held * 100));
  const rate = BigInt(Math.round(monthlyRoi * 1_000_000));
  return Number((cents * rate + BigInt(50_000_000)) / BigInt(100_000_000)) / 100;
}

/**
 * The interest the 1st of next month credits, estimated from today: every
 * approved buy still holding money, at its method's monthly rate, rounded per
 * buy as the monthly run rounds it. An estimate because a contribution or a
 * withdrawal before then changes it. Null when nothing is earning.
 *
 * `today` is the UTC day, not the reader's: the run fires at 00:00 UTC, so a
 * reader west of Greenwich has been credited hours before their own 1st.
 */
export function nextInterest(
  transactions: readonly Pick<PortfolioTransaction, "type" | "status" | "currentValue" | "investmentMethod">[],
  today: string
): NextInterest | null {
  const byMethod = new Map<string, { name: string; monthlyRoi: number; credit: number }>();
  for (const t of transactions) {
    if (t.type !== "buy" || t.status !== "approved") continue;
    const held = parseFloat(t.currentValue || "0");
    const rate = parseFloat(t.investmentMethod.monthlyRoi);
    if (!(held > 0) || !(rate > 0)) continue;
    const method = byMethod.get(t.investmentMethod.id) ?? { name: t.investmentMethod.name, monthlyRoi: rate, credit: 0 };
    method.credit += monthlyCredit(held, rate);
    byMethod.set(t.investmentMethod.id, method);
  }
  if (byMethod.size === 0) return null;

  const [year, month] = today.split("-").map(Number);
  const first = new Date(Date.UTC(year, month, 1));
  const methods = [...byMethod.values()].sort((a, b) => b.credit - a.credit);
  return {
    day: first.toISOString().slice(0, 10),
    amount: Math.round(methods.reduce((sum, m) => sum + m.credit, 0) * 100) / 100,
    methods: methods.map(({ name, monthlyRoi }) => ({ name, monthlyRoi })),
  };
}
