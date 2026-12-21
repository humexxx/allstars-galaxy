// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { MarginHistoryInput } from "@/types/margin";

import { MarginChart, withMarginBands } from "./margin-chart";

// Recharts needs layout, which jsdom does not do; the chart body is not what
// these assertions are about.
vi.mock("recharts", () => {
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    Area: Stub, AreaChart: Stub, CartesianGrid: Stub, Legend: Stub,
    ReferenceLine: Stub, XAxis: Stub, YAxis: Stub,
  };
});
vi.mock("@/components/ui/chart", () => ({
  ChartContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  ChartTooltip: () => null,
  ChartTooltipContent: () => null,
}));

// cmdk scrolls the active option into view; jsdom has no layout to scroll.
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

const INPUT: MarginHistoryInput = {
  contributions: [
    { month: "2025-08", assetId: "ada", quantity: 1000, amount: 800, investorId: "y", methodId: "m1" },
    { month: "2025-09", assetId: "ada", quantity: 1000, amount: 800, investorId: "j", methodId: "m1" },
  ],
  liabilities: [
    { month: "2025-08", currentValue: 900, monthlyRoi: 0, isOwn: false, investorId: "y", methodId: "m1" },
    { month: "2025-09", currentValue: 900, monthlyRoi: 0, isOwn: true, investorId: "j", methodId: "m1" },
  ],
  cashFlows: [
    { month: "2025-08", amount: 800, investorId: "y", methodId: "m1" },
    { month: "2025-09", amount: 800, investorId: "j", methodId: "m1" },
  ],
  prices: [
    ["ada|2025-08", 0.8], ["ada|2025-09", 0.7], ["ada|2025-10", 0.6],
    ["ada|2025-11", 0.5], ["ada|2025-12", 0.4],
  ],
  today: "2025-12",
  investors: [
    { id: "y", name: "Yalena", isOwn: false },
    { id: "j", name: "Jason", isOwn: true },
  ],
  methods: [{ id: "m1", name: "Safe Investment" }],
};

describe("MarginChart", () => {
  it("offers a date range beside the filters", () => {
    render(<MarginChart input={INPUT} />);

    expect(screen.getByRole("group", { name: "Date range" })).toBeInTheDocument();
    for (const label of ["3M", "6M", "1Y", "5Y", "All"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText("Filters")).toBeInTheDocument();
  });

  it("heads the chart with today's allocations, and the margin under them", () => {
    // 2000 ADA at 0.40 = 800 deployed, against 900 owed to Yalena. Jason's own
    // 900 is capital, not debt.
    render(<MarginChart input={INPUT} />);

    expect(screen.getAllByText("Allocations")[0]).toBeInTheDocument();
    expect(screen.getByText("$800.00")).toBeInTheDocument();
    expect(screen.getByText("-$100.00")).toBeInTheDocument();
  });

  it("measures both against last month", () => {
    // November: 2000 ADA at 0.50 = 1000 deployed, a margin of +100.
    render(<MarginChart input={INPUT} />);

    expect(screen.getByText(/-\$200\.00 · vs Nov/)).toHaveAttribute("title", "Against November 2025");
    expect(screen.getByText(/· -\$200\.00 vs Nov/)).toBeInTheDocument();
  });

  it("shows a first month's figures with nothing to compare them to", () => {
    render(
      <MarginChart
        input={{
          ...INPUT,
          contributions: [{ ...INPUT.contributions[0], month: "2025-12" }],
          liabilities: [{ ...INPUT.liabilities[0], month: "2025-12" }],
          cashFlows: [{ ...INPUT.cashFlows[0], month: "2025-12" }],
        }}
      />
    );

    expect(screen.getByText("$400.00")).toBeInTheDocument();
    expect(screen.getByText("-$500.00")).toBeInTheDocument();
    expect(screen.queryByText(/vs /)).not.toBeInTheDocument();
    expect(screen.getByText(/not enough history/i)).toBeInTheDocument();
  });

  it("masks the amounts but keeps the chart readable", () => {
    const { container } = render(<MarginChart input={INPUT} hideValues />);

    expect(container.textContent).not.toContain("$800.00");
    expect(container.textContent).not.toContain("$200.00");
    expect(container.textContent).toMatch(/•{3,}/);
    // The direction of the month gives no balance away.
    expect(container.textContent).toContain("vs Nov");
  });

  it("filters by several investors, picked by typing, shown as chips", () => {
    render(<MarginChart input={INPUT} />);
    fireEvent.click(screen.getByRole("button", { name: /^filters/i }));

    // Nothing picked: everybody.
    expect(screen.getByText("All investors")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Add investor" }), {
      target: { value: "yal" },
    });
    // Only the match is offered; Jason is filtered out by the search.
    expect(screen.queryByRole("option", { name: /jason/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "Yalena" }));

    const chips = within(screen.getByRole("list", { name: "Selected investors" }));
    expect(chips.getByText("Yalena")).toBeInTheDocument();
    // Yalena alone: 1000 ADA at 0.40 = 400 deployed against her 900.
    expect(screen.getByText("-$500.00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^filters/i })).toHaveTextContent("1");

    // A second pick adds a chip rather than replacing the first.
    fireEvent.click(screen.getByRole("option", { name: "Jason (you)" }));
    expect(chips.getAllByRole("listitem")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Remove Yalena" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Jason (you)" }));
    expect(screen.getByText("All investors")).toBeInTheDocument();
    expect(screen.getByText("-$100.00")).toBeInTheDocument();
  });

  it("says so when a filter leaves nothing to plot", () => {
    render(
      <MarginChart
        input={{ ...INPUT, contributions: [], liabilities: [], cashFlows: [] }}
      />
    );

    expect(screen.getByText(/not enough history/i)).toBeInTheDocument();
  });
});

describe("withMarginBands", () => {
  const point = (deployed: number, liability: number) => ({
    month: "2025-01",
    deployed,
    liability,
    ownPosition: 0,
    margin: deployed - liability,
    invested: 0,
  });

  it("spans the gap above Owed when Allocations clear it, and leaves the other band flat", () => {
    const [p] = withMarginBands([point(1200, 900)]);
    expect(p.ahead).toEqual([900, 1200]);
    expect(p.behind).toEqual([900, 900]);
  });

  it("spans the shortfall below Owed when Allocations fall short", () => {
    const [p] = withMarginBands([point(700, 900)]);
    expect(p.ahead).toEqual([900, 900]);
    expect(p.behind).toEqual([700, 900]);
  });
});

describe("MarginChart legend", () => {
  it("names both lines beside the note, out of the plot", () => {
    render(<MarginChart input={INPUT} />);

    const legend = screen.getByRole("list", { name: "Legend" });
    expect(within(legend).getByText("Allocations")).toBeInTheDocument();
    expect(within(legend).getByText("Owed to investors")).toBeInTheDocument();
  });
});
