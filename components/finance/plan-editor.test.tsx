// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/finance-plans", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("./use-plan-dev-tools", () => ({ usePlanDevTools: vi.fn() }));
vi.mock("./projection-chart", () => ({ ProjectionChart: () => null }));
vi.mock("./sheet/plan-sheet-card", () => ({ PlanSheetCard: () => null }));

import { projectPlan } from "@/lib/finance/projection";
import type { FinancePlanWithLines } from "@/types/finance";

import { PlanEditor } from "./plan-editor";

const plan = {
  id: "plan-1",
  userId: "user-1",
  name: "Base",
  description: null,
  startMonth: new Date(Date.UTC(2026, 0, 1)),
  monthsAhead: 12,
  initialSavings: "1000",
  monthlySavingsRate: "0",
  includePortfolio: false,
  surplusToDebtsPercent: "0",
  debtStrategy: "avalanche",
  autoInvestPercent: "0",
  autoInvestMethodId: null,
  autoInvestCustomRate: null,
  initialInvestments: "0",
  confirmationDayOfMonth: 1,
  color: "var(--chart-1)",
  isMain: true,
  basedOnPlanId: null,
  incomes: [],
  expenses: [],
  debts: [],
  overrides: [],
} as unknown as FinancePlanWithLines;

const projection = projectPlan(plan, [], [], []);

function editor(props: Partial<ComponentProps<typeof PlanEditor>> = {}): React.ReactElement {
  return (
    <PlanEditor
      plan={plan}
      baseline={plan}
      projection={projection}
      pastProjection={projection}
      simulatedPast={null}
      today={null}
      history={[]}
      comparison={null}
      investmentMethods={[]}
      title="Base"
      description="About"
      now={new Date(Date.UTC(2026, 2, 10))}
      {...props}
    />
  );
}

const settingsTab = (): HTMLElement => screen.getAllByRole("tab", { name: "Settings" })[0];

describe("PlanEditor: the Settings form is drawn once it is wanted", () => {
  it("leaves it out of the page that opens on Overview", () => {
    render(editor());
    expect(screen.queryByText("Main plan")).toBeNull();
    expect(document.getElementById("plan-form")).toBeNull();
  });

  it("opens on it when the page returns to Settings", async () => {
    render(editor({ initialTab: "settings" }));
    expect(screen.getByText("Main plan")).toBeVisible();
    expect(await screen.findByLabelText("Name")).toHaveValue("Base");
  });

  it("starts drawing it, hidden, when the pointer reaches the tab", () => {
    render(editor());
    fireEvent.pointerEnter(settingsTab());
    expect(screen.getByText("Main plan").closest("[role=tabpanel]")).toHaveAttribute(
      "data-state",
      "inactive"
    );
  });

  it("keeps what was typed when the reader changes tab and comes back", async () => {
    render(editor());
    fireEvent.mouseDown(settingsTab());
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Renamed" } });

    fireEvent.mouseDown(screen.getAllByRole("tab", { name: "Overview" })[0]);
    expect(settingsTab()).toHaveAttribute("aria-selected", "false");
    fireEvent.mouseDown(settingsTab());
    expect(screen.getByLabelText("Name")).toHaveValue("Renamed");
  });
});
