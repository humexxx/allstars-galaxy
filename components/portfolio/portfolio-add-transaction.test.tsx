// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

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

import PortfolioClientPage from "./portfolio-client";

type Data = ComponentProps<typeof PortfolioClientPage>["data"];

const data: Data = {
  portfolio: { id: "p1", name: "My Main Portfolio" },
  stats: null,
  transactionCount: 0,
  pendingCount: 0,
  holdings: [],
  chartData: [],
  cashFlows: [],
  recentGain: { gain: 0, percent: 0 },
  nextInterest: null,
  methods: [
    {
      id: "m1",
      name: "Steady Income",
      description: null,
      ownerUserId: "someone",
      riskLevel: "Low",
      monthlyRoi: "0.7000",
      enabled: true,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    } as Data["methods"][number],
  ],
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

describe("PortfolioClientPage: Add transaction", () => {
  it("opens on the method list, and again after it is closed", async () => {
    render(<PortfolioClientPage data={data} />);
    const add = screen.getByRole("button", { name: "Add transaction" });
    fireEvent.click(add);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Steady Income");

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(add).toHaveFocus());

    fireEvent.click(add);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Steady Income");
  });

  it("keeps the focus in the form when a method is picked, and returns it when that is closed", async () => {
    render(<PortfolioClientPage data={data} />);
    const add = screen.getByRole("button", { name: "Add transaction" });
    fireEvent.click(add);
    fireEvent.click(await screen.findByRole("button", { name: /Steady Income/ }));

    const form = await screen.findByRole("dialog", { name: "Add transaction" });
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    await waitFor(() => expect(form).toContainElement(document.activeElement as HTMLElement));

    fireEvent.keyDown(form, { key: "Escape" });
    await waitFor(() => expect(add).toHaveFocus());
  });
});

describe("PortfolioClientPage: a method's forms", () => {
  it("give the focus back to the method's Edit button, from the editor and from its allocation form", async () => {
    render(
      <PortfolioClientPage
        data={{
          ...data,
          methodInvestors: [
            { methodId: "m1", methodName: "Steady Income", enabled: true, investors: [], totalInvested: 0, totalHolding: 0 },
          ],
        }}
      />
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Methods" }));
    const edit = screen.getByRole("button", { name: "Edit Steady Income" });

    fireEvent.click(edit);
    fireEvent.keyDown(await screen.findByRole("dialog", { name: "Edit method" }), { key: "Escape" });
    await waitFor(() => expect(edit).toHaveFocus());

    fireEvent.click(edit);
    fireEvent.click(await screen.findByRole("button", { name: "Set allocation" }));
    const allocation = await screen.findByRole("dialog", { name: /Allocation/ });
    await waitFor(() => expect(allocation).toContainElement(document.activeElement as HTMLElement));
    fireEvent.keyDown(allocation, { key: "Escape" });
    await waitFor(() => expect(edit).toHaveFocus());
  });
});
