// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/dev-tools/dev-tools-context", () => ({ useRegisterDevTool: vi.fn() }));
vi.mock("@/app/actions/transactions", () => ({ createTransactionAction: vi.fn() }));
vi.mock("@/app/actions/portfolio-snapshots", () => ({
  createManualSnapshotAction: vi.fn(),
  deleteManualSnapshotsAction: vi.fn(),
}));
vi.mock("@/app/actions/allocations", () => ({
  repriceContributionsAction: vi.fn(),
  setAllocationsAction: vi.fn(),
  updateMethodAction: vi.fn(),
}));
vi.mock("@/app/actions/price-refresh", () => ({ refreshPricesAction: vi.fn() }));

import { PHONE_HEADER_SLOT } from "@/components/portal/phone-header";
import { holdingsOf } from "@/components/portfolio/holdings";
import type { PortfolioTransaction } from "@/types/portfolio";

import PortfolioClientPage from "./portfolio-client";

type Data = ComponentProps<typeof PortfolioClientPage>["data"];

const METHOD = {
  id: "m1",
  name: "Steady Income",
  description: null,
  ownerUserId: "me",
  riskLevel: "Low",
  monthlyRoi: "0.7000",
  enabled: true,
  createdAt: new Date(0),
  updatedAt: new Date("2026-01-01"),
} as Data["methods"][number];

const EMPTY_STATS = {
  totalValue: 0,
  costBasis: 0,
  totalWithdrawn: 0,
  allTimeProfit: 0,
  allTimeProfitPercentage: 0,
  totalInvestmentMethods: 0,
  activeTransactions: 0,
};

const base: Data = {
  portfolio: { id: "p1", name: "My Main Portfolio" },
  stats: EMPTY_STATS,
  transactionCount: 0,
  pendingCount: 0,
  holdings: [],
  chartData: [],
  cashFlows: [],
  recentGain: { gain: 0, percent: 0 },
  nextInterest: null,
  methods: [METHOD],
  isAdmin: false,
  users: [],
  methodInvestors: [],
  priceAssets: [],
  methodAllocations: [],
  investorTransactions: [],
  transactionRows: [],
  marginHistory: [],
  marginHistoryInput: {
    contributions: [],
    liabilities: [],
    cashFlows: [],
    prices: [],
    today: "2026-10",
    investors: [],
    methods: [],
  },
  investorBreakdown: [],
  marginStatus: { unconfigured: true, unpriced: 0 },
  priceFreshness: { quotes: [], schedule: null },
  currentUserId: "me",
};

/** A figure's own card: a narrow grid also draws it as a row, one of the two hidden by CSS. */
const inCards = (text: string): HTMLElement => {
  const cards = screen.getAllByText(text).filter((el) => !el.closest("dl"));
  expect(cards).toHaveLength(1);
  return cards[0];
};

describe("PortfolioClientPage — an empty book is the same page at zero", () => {
  it("an owner whose methods hold no money gets the owner figures at $0.00", () => {
    render(
      <PortfolioClientPage
        data={{
          ...base,
          methodInvestors: [
            {
              methodId: "m1",
              methodName: "Steady Income",
              enabled: true,
              investors: [],
              totalInvested: 0,
              totalHolding: 0,
            },
          ],
        }}
      />
    );

    expect(screen.getByText("Owed to investors")).toBeInTheDocument();
    expect(screen.getAllByText("$0.00").length).toBeGreaterThan(0);
  });

  it("an investor with nothing approved gets the same grid, at zero", () => {
    render(<PortfolioClientPage data={base} />);

    expect(screen.getByText("Balance")).toBeInTheDocument();
    expect(screen.getAllByText("Nothing is earning yet").length).toBeGreaterThan(0);
    expect(screen.queryByText("Your portfolio is empty")).not.toBeInTheDocument();
  });

  it("tells an investor what the last 30 days earned, beside the all-time figure", () => {
    render(
      <PortfolioClientPage
        data={{
          ...base,
          stats: { ...EMPTY_STATS, totalValue: 7536.17, costBasis: 6700, allTimeProfit: 836.17, allTimeProfitPercentage: 12.48, activeTransactions: 5 },
          recentGain: { gain: 52.39, percent: 0.7 },
        }}
      />
    );

    expect(inCards("Last 30 days")).toBeInTheDocument();
    expect(inCards("+$52.39")).toBeInTheDocument();
    expect(screen.getByText("$6,700.00 put in")).toBeInTheDocument();
    expect(inCards("Earned in total")).toBeInTheDocument();
    expect(screen.getAllByText("$7,536.17")).toHaveLength(1);
  });

  it("leads with the balance, and lists the other figures as rows of one card", () => {
    render(<PortfolioClientPage data={{ ...base, stats: { ...EMPTY_STATS, totalValue: 7536.17 } }} />);

    expect(screen.getByText("$7,536.17")).toHaveClass("text-3xl");
    const rows = screen.getAllByRole("term").map((term) => term.firstElementChild?.textContent);
    expect(rows).toEqual(["Last 30 days", "Earned in total", "Next interest"]);
  });

  it("puts hide values and the export in the bar on a phone", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const bar = document.createElement("div");
    bar.id = PHONE_HEADER_SLOT;
    document.body.append(bar);
    try {
      render(<PortfolioClientPage data={{ ...base, stats: { ...EMPTY_STATS, totalValue: 7536.17 } }} />);

      fireEvent.click(within(bar).getByRole("button", { name: "Hide values" }));
      expect(screen.queryByText("$7,536.17")).not.toBeInTheDocument();
      expect(within(bar).getByRole("button", { name: "Show values" })).toBeInTheDocument();
      expect(within(bar).getByRole("button", { name: "More portfolio actions" })).toBeInTheDocument();
    } finally {
      bar.remove();
      vi.unstubAllGlobals();
    }
  });

  it("says what the 1st will credit, and at which rate", () => {
    render(
      <PortfolioClientPage
        data={{
          ...base,
          stats: { ...EMPTY_STATS, totalValue: 7536.17, costBasis: 6700, activeTransactions: 5 },
          nextInterest: {
            day: "2027-01-01",
            amount: 52.75,
            methods: [{ name: "Steady Income", monthlyRoi: 0.7 }],
          },
        }}
      />
    );

    expect(inCards("+$52.75")).toBeInTheDocument();
    expect(inCards("On Jan 1 · 0.70% a month in Steady Income")).toBeInTheDocument();
  });

  it("hiding values masks the money and keeps the percentages", () => {
    render(
      <PortfolioClientPage
        data={{
          ...base,
          stats: { ...EMPTY_STATS, totalValue: 7536.17, costBasis: 6700, allTimeProfit: 836.17, allTimeProfitPercentage: 12.48, activeTransactions: 5 },
          recentGain: { gain: 52.39, percent: 0.7 },
          nextInterest: { day: "2027-01-01", amount: 52.75, methods: [{ name: "Steady Income", monthlyRoi: 0.7 }] },
        }}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Hide values" }));

    expect(screen.queryByText("$7,536.17")).not.toBeInTheDocument();
    expect(screen.queryByText("+$52.75")).not.toBeInTheDocument();
    expect(inCards("+0.70%")).toBeInTheDocument();
    expect(inCards("+12.48%")).toBeInTheDocument();
  });

  it("keeps what is held on its own tab, apart from the movements", () => {
    const held = (id: string, methodId: string, name: string, put: string, worth: string): PortfolioTransaction =>
      ({
        id,
        type: "buy",
        amount: put,
        fee: "0.00",
        total: put,
        initialValue: put,
        currentValue: worth,
        date: new Date("2026-09-30T15:00:00Z"),
        status: "approved",
        notes: null,
        sourceTransactionId: null,
        investmentMethod: { ...METHOD, id: methodId, name },
      }) as PortfolioTransaction;
    const transactions = [
      held("t1", "m1", "Steady Income", "3000.00", "3300.00"),
      held("t2", "m2", "Growth", "1000.00", "1100.00"),
    ];
    render(
      <PortfolioClientPage
        data={{
          ...base,
          transactionCount: transactions.length,
          holdings: holdingsOf(transactions),
          transactionRows: transactions.map((t) => ({
            id: t.id,
            date: t.date.toISOString(),
            type: t.type,
            status: t.status,
            total: t.total,
            initialValue: t.initialValue,
            currentValue: t.currentValue,
            methodName: t.investmentMethod.name,
            allocations: [],
          })),
          nextInterest: { day: "2027-01-01", amount: 30.8, methods: [] },
        }}
      />
    );

    expect(screen.queryByText("Where it is")).not.toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Holdings" }));
    const holdings = screen.getByRole("tabpanel", { name: "Holdings" });
    const table = within(holdings).getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByText("$3,300.00")).toBeInTheDocument();
    expect(within(table).getByText("Investment method · 75% of what you hold")).toBeInTheDocument();
    expect(within(table).getByText("+$23.10")).toBeInTheDocument();
    expect(within(table).getAllByText("on Jan 1")).toHaveLength(2);

    fireEvent.click(within(table).getByRole("button", { name: "Details of Steady Income" }));
    const dialog = screen.getByRole("dialog", { name: "Steady Income" });
    expect(within(dialog).getByText("$3,000.00 put in")).toBeInTheDocument();
    expect(within(dialog).getByText("Total")).toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "Escape" });

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Transactions" }));
    const movements = screen.getByRole("tabpanel", { name: "Transactions" });
    expect(within(movements).getAllByText("$3,000.00").length).toBeGreaterThan(0);
    expect(within(movements).queryByText("$3,300.00")).not.toBeInTheDocument();
    expect(within(movements).queryByText("Balance")).not.toBeInTheDocument();
  });

  it("an owner has no Holdings tab", () => {
    render(
      <PortfolioClientPage
        data={{
          ...base,
          methodInvestors: [
            { methodId: "m1", methodName: "Steady Income", enabled: true, investors: [], totalInvested: 0, totalHolding: 0 },
          ],
        }}
      />
    );
    expect(screen.queryByRole("tab", { name: "Holdings" })).not.toBeInTheDocument();
  });

  it("says a first transaction is waiting rather than empty", () => {
    render(
      <PortfolioClientPage
        data={{
          ...base,
          transactionCount: 1,
          pendingCount: 1,
        }}
      />
    );

    expect(screen.getByText(/Your first transaction is waiting for an admin/)).toBeInTheDocument();
    expect(screen.getByText("Balance")).toBeInTheDocument();
  });
});

describe("PortfolioClientPage — transactions tab", () => {
  const investor = (id: string, name: string) => ({
    investorId: id,
    name,
    isOwn: false,
    contributed: 1000,
    withdrawn: 0,
    owed: 1050,
    positions: [],
    positionValue: 800,
    profitLoss: -250,
  });
  const movement = (id: string, investorId: string, investorName: string, status: "approved" | "rejected") => ({
    id,
    date: "2025-09-30T06:00:00.000Z",
    methodName: "Steady Income",
    investorId,
    investorName,
    type: "buy" as const,
    status,
    total: "1000.00",
    initialValue: "1000.00",
    currentValue: "1050.00",
    allocations: [],
  });

  // An owner with no movements of their own and two investors.
  const owner: Data = {
    ...base,
    methodInvestors: [
      {
        methodId: "m1",
        methodName: "Steady Income",
        enabled: true,
        investors: [],
        totalInvested: 2000,
        totalHolding: 1600,
      },
    ],
    investorBreakdown: [investor("y", "Yalena Hume"), investor("m", "María Pérez")],
    investorTransactions: [
      movement("t1", "y", "Yalena Hume", "approved"),
      movement("t2", "y", "Yalena Hume", "rejected"),
      movement("t3", "m", "María Pérez", "approved"),
    ],
  };

  const openTransactions = (): void => {
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Transactions" }));
  };
  const investorTable = () => within(screen.getAllByRole("table").at(-1)!);

  it("has no detailed-view toggle and counts only movements that moved money", () => {
    render(<PortfolioClientPage data={owner} />);
    openTransactions();

    expect(screen.queryByRole("button", { name: /detailed view/i })).not.toBeInTheDocument();
    // Yalena's rejected row is not a movement.
    const yalenaRow = investorTable().getByRole("button", { name: /yalena hume/i }).closest("tr")!;
    expect(within(yalenaRow).getByText("1")).toBeInTheDocument();
  });

  it("filters the investors by name, accents or not", () => {
    render(<PortfolioClientPage data={owner} />);
    openTransactions();

    fireEvent.change(screen.getByRole("textbox", { name: /filter investors/i }), {
      target: { value: "maria" },
    });
    expect(investorTable().getByText("María Pérez")).toBeInTheDocument();
    expect(investorTable().queryByText("Yalena Hume")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: /filter investors/i }), {
      target: { value: "nobody" },
    });
    expect(screen.getByText("No investor matches your filter")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(investorTable().getByText("Yalena Hume")).toBeInTheDocument();
  });

  it("can export the investors' rows when the owner has none of their own", () => {
    render(<PortfolioClientPage data={owner} />);

    expect(screen.getByRole("link", { name: /export csv/i })).toHaveAttribute(
      "href",
      "/api/portfolio/export"
    );
  });
});
