import "server-only";

import { cache } from "react";

import { db } from "@/db";
import { portfolios, transactions, investmentMethods, users } from "@/db/schema";
import { eq, and, ne, desc, inArray } from "drizzle-orm";
import type { Portfolio, PortfolioTransaction, PortfolioStats, PortfolioAsset, MethodInvestors } from "@/types/portfolio";
import type { TransactionStatus, TransactionType } from "@/types/transaction";

import { methodColumnsFor } from "./method-columns";

/**
 * Request-cached: the plans pages and the projection helpers each look the
 * portfolio up on their own, several times per render.
 */
export const getUserPortfolio = cache(async function getUserPortfolio(
  userId: string
): Promise<Portfolio | null> {
  const portfolio = await db.query.portfolios.findFirst({
    where: eq(portfolios.userId, userId),
  });
  return portfolio || null;
});

export async function createPortfolio(userId: string, name?: string): Promise<Portfolio> {
  const [portfolio] = await db
    .insert(portfolios)
    .values({
      userId,
      name: name || "My Main Portfolio",
    })
    .returning();
  return portfolio;
}

type StatsRow = {
  type: TransactionType;
  status: TransactionStatus;
  total: string | null;
  initialValue: string | null;
  currentValue: string | null;
  investmentMethodId: string;
};

/**
 * The portfolio's figures from its rows, so a page that already loaded the
 * transactions does not read them a second time.
 *
 * Only settled rows count: buys carry the holding and the cost basis,
 * withdrawals the money already taken out. A buy drained by withdrawals flips
 * to "closed" — its cost basis is still real, and dropping it while keeping
 * its withdrawals counted the cash taken out of it as pure profit.
 */
export function portfolioStatsOf(rows: readonly StatsRow[]): PortfolioStats {
  const settled = rows.filter((t) => t.status === "approved" || t.status === "closed");
  const buyTransactions = settled.filter((t) => t.type === "buy");
  const totalWithdrawn = settled
    .filter((t) => t.type === "withdrawal")
    .reduce((sum, t) => sum + parseFloat(t.total || "0"), 0);

  const totalValue = buyTransactions.reduce(
    (sum, t) => sum + parseFloat(t.currentValue || "0"),
    0
  );
  const costBasis = buyTransactions.reduce(
    (sum, t) => sum + parseFloat(t.initialValue || "0"),
    0
  );

  // A withdrawal lowers the holding but not what was put in; without adding
  // it back a buy that grew and was partly cashed out read as a loss.
  const allTimeProfit = totalValue + totalWithdrawn - costBasis;
  const allTimeProfitPercentage = costBasis > 0 ? (allTimeProfit / costBasis) * 100 : 0;

  const open = buyTransactions.filter((t) => t.status !== "closed");

  return {
    totalValue,
    costBasis,
    totalWithdrawn,
    allTimeProfit,
    allTimeProfitPercentage,
    totalInvestmentMethods: new Set(open.map((t) => t.investmentMethodId)).size,
    activeTransactions: open.length,
  };
}

export const getPortfolioStats = cache(async function getPortfolioStats(
  portfolioId: string
): Promise<PortfolioStats> {
  const rows = await db
    .select({
      type: transactions.type,
      status: transactions.status,
      total: transactions.total,
      initialValue: transactions.initialValue,
      currentValue: transactions.currentValue,
      investmentMethodId: transactions.investmentMethodId,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.portfolioId, portfolioId),
        inArray(transactions.status, ["approved", "closed"])
      )
    );
  return portfolioStatsOf(rows);
});

export async function getPortfolioTransactions(portfolioId: string): Promise<PortfolioTransaction[]> {
  const allTransactions = await db
    .select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      fee: transactions.fee,
      total: transactions.total,
      initialValue: transactions.initialValue,
      currentValue: transactions.currentValue,
      date: transactions.date,
      status: transactions.status,
      notes: transactions.notes,
      sourceTransactionId: transactions.sourceTransactionId,
      // Never the owner's expected return: these rows reach the investor.
      investmentMethod: methodColumnsFor(null),
    })
    .from(transactions)
    .leftJoin(
      investmentMethods,
      eq(transactions.investmentMethodId, investmentMethods.id)
    )
    .where(eq(transactions.portfolioId, portfolioId))
    .orderBy(transactions.date);

  return allTransactions.filter(
    (t): t is PortfolioTransaction => t.investmentMethod !== null
  );
}

export const getPortfolioAssets = cache(async function getPortfolioAssets(
  portfolioId: string
): Promise<PortfolioAsset[]> {
  const allTransactions = await db
    .select({
      investmentMethodId: transactions.investmentMethodId,
      type: transactions.type,
      amount: transactions.amount,
      total: transactions.total,
      initialValue: transactions.initialValue,
      currentValue: transactions.currentValue,
      status: transactions.status,
      // Never the owner's expected return: these rows reach the investor.
      investmentMethod: methodColumnsFor(null),
    })
    .from(transactions)
    .leftJoin(
      investmentMethods,
      eq(transactions.investmentMethodId, investmentMethods.id)
    )
    .where(eq(transactions.portfolioId, portfolioId));

  const groupedAssets = allTransactions.reduce<Record<string, PortfolioAsset>>((acc, transaction) => {
    if (!transaction.investmentMethod) return acc;

    const methodId = transaction.investmentMethodId;
    if (!acc[methodId]) {
      acc[methodId] = {
        investmentMethod: transaction.investmentMethod,
        totalInvested: 0,
        totalWithdrawn: 0,
        holdingAmount: 0,
        approvedAmount: 0,
        pendingAmount: 0,
        hasPendingTransactions: false,
        profitLoss: 0,
        profitLossPercentage: 0,
      };
    }

    const amount = parseFloat(transaction.total);

    // "closed" is a buy drained by withdrawals: its cost is still part of what
    // was invested, or the withdrawals taken out of it read as profit.
    if (transaction.status === "approved" || transaction.status === "closed") {
      if (transaction.type === "buy") {
        const initialValue = parseFloat(transaction.initialValue || "0");
        const currentValue = parseFloat(transaction.currentValue || "0");
        
        acc[methodId].totalInvested += initialValue;
        acc[methodId].holdingAmount += currentValue;
        acc[methodId].approvedAmount += currentValue;
      } else if (transaction.type === "withdrawal") {
        acc[methodId].totalWithdrawn += amount;
      }
    } else if (transaction.status === "pending") {
      acc[methodId].hasPendingTransactions = true;
      if (transaction.type === "buy") {
        acc[methodId].pendingAmount += amount;
      } else if (transaction.type === "withdrawal") {
        acc[methodId].pendingAmount -= amount;
      }
    }

    return acc;
  }, {} as Record<string, PortfolioAsset>);

  // Calculate profit/loss for each asset
  const assets = Object.values(groupedAssets).map((asset) => {
      const profitLoss = asset.holdingAmount + asset.totalWithdrawn - asset.totalInvested;
    const profitLossPercentage = asset.totalInvested > 0 
      ? (profitLoss / asset.totalInvested) * 100 
      : 0;
    
    return {
      ...asset,
      profitLoss,
      profitLossPercentage,
    };
  });

  return assets.filter((asset) => asset.holdingAmount > 0 || asset.pendingAmount > 0);
});

/**
 * Who is invested in the methods a given admin owns, and how much.
 *
 * The per-investor maths mirrors `getPortfolioAssets` exactly — approved buys
 * contribute `initialValue` to invested and `currentValue` to holdings,
 * approved withdrawals accumulate separately. Diverging here would show the
 * admin a different number than the investor sees in their own portfolio,
 * which is worse than showing nothing.
 *
 * This is a READ-ONLY aggregate. It never feeds net worth: third-party capital
 * is not the admin's patrimony.
 */
export const getMethodInvestors = cache(async function getMethodInvestors(
  ownerUserId: string
): Promise<MethodInvestors[]> {
  const rows = await db
    .select({
      methodId: investmentMethods.id,
      methodName: investmentMethods.name,
      methodEnabled: investmentMethods.enabled,
      investorId: users.id,
      investorEmail: users.email,
      investorName: users.fullName,
      type: transactions.type,
      status: transactions.status,
      total: transactions.total,
      initialValue: transactions.initialValue,
      currentValue: transactions.currentValue,
    })
    .from(investmentMethods)
    .leftJoin(
      transactions,
      eq(transactions.investmentMethodId, investmentMethods.id)
    )
    .leftJoin(portfolios, eq(transactions.portfolioId, portfolios.id))
    .leftJoin(users, eq(portfolios.userId, users.id))
    .where(eq(investmentMethods.ownerUserId, ownerUserId));

  const byMethod = new Map<string, MethodInvestors>();

  for (const r of rows) {
    if (!byMethod.has(r.methodId)) {
      byMethod.set(r.methodId, {
        methodId: r.methodId,
        methodName: r.methodName,
        enabled: r.methodEnabled,
        investors: [],
        totalInvested: 0,
        totalHolding: 0,
      });
    }
    // A method with no transactions still belongs in the list — "nobody has
    // invested yet" is information the owner wants.
    // "closed" buys (drained by withdrawals) still count as invested — their
    // withdrawals are counted, so dropping the buy would net them negative.
    if (!r.investorId || (r.status !== "approved" && r.status !== "closed")) continue;

    const method = byMethod.get(r.methodId)!;
    let investor = method.investors.find((i) => i.userId === r.investorId);
    if (!investor) {
      investor = {
        userId: r.investorId,
        email: r.investorEmail,
        fullName: r.investorName,
        invested: 0,
        holding: 0,
        withdrawn: 0,
      };
      method.investors.push(investor);
    }

    if (r.type === "buy") {
      investor.invested += parseFloat(r.initialValue || "0");
      investor.holding += parseFloat(r.currentValue || "0");
    } else if (r.type === "withdrawal") {
      investor.withdrawn += parseFloat(r.total || "0");
    }
  }

  for (const method of byMethod.values()) {
    method.investors.sort((a, b) => b.holding - a.holding);
    method.totalInvested = method.investors.reduce((s, i) => s + i.invested, 0);
    method.totalHolding = method.investors.reduce((s, i) => s + i.holding, 0);
  }

  return [...byMethod.values()].sort((a, b) => b.totalHolding - a.totalHolding);
});

export type InvestorTransaction = {
  id: string;
  date: Date;
  methodName: string;
  investorId: string;
  investorName: string;
  investorEmail: string | null;
  type: TransactionType;
  status: TransactionStatus;
  amount: string;
  fee: string;
  total: string;
  initialValue: string | null;
  currentValue: string | null;
  /** The buy a withdrawal was taken from. */
  sourceTransactionId: string | null;
};

/**
 * Every transaction other people made in the methods this user runs.
 *
 * Pending and rejected rows are kept: the owner needs to see what is waiting
 * on them, not only what already settled.
 * The owner's OWN transactions are excluded because they already appear in
 * their personal history — listing them twice would double the totals a reader
 * adds up by eye.
 */
export async function getInvestorTransactions(
  ownerUserId: string
): Promise<InvestorTransaction[]> {
  const rows = await db
    .select({
      id: transactions.id,
      date: transactions.date,
      methodName: investmentMethods.name,
      investorId: users.id,
      investorName: users.fullName,
      investorEmail: users.email,
      type: transactions.type,
      status: transactions.status,
      amount: transactions.amount,
      fee: transactions.fee,
      total: transactions.total,
      initialValue: transactions.initialValue,
      currentValue: transactions.currentValue,
      sourceTransactionId: transactions.sourceTransactionId,
    })
    .from(investmentMethods)
    .innerJoin(transactions, eq(transactions.investmentMethodId, investmentMethods.id))
    .innerJoin(portfolios, eq(transactions.portfolioId, portfolios.id))
    .innerJoin(users, eq(portfolios.userId, users.id))
    .where(
      and(
        eq(investmentMethods.ownerUserId, ownerUserId),
        ne(portfolios.userId, ownerUserId)
      )
    )
    .orderBy(desc(transactions.date));

  return rows.map((r) => ({
    ...r,
    date: new Date(r.date),
    investorName: r.investorName || r.investorEmail?.split("@")[0] || "Unknown",
  }));
}
