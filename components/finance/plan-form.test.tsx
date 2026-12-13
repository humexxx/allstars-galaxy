// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/finance-plans", () => ({
  createPlanAction: vi.fn(),
  updatePlanAction: vi.fn(async () => ({ success: true, data: { id: "plan-1" } })),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { updatePlanAction } from "@/app/actions/finance-plans";
import type { FinancePlan } from "@/types/finance";

import { PlanForm } from "./plan-form";

// Stated 1000 / 0 on Aug 1; a confirmation since puts savings at 5000 today.
const plan = {
  id: "plan-1",
  userId: "user-1",
  name: "Base",
  description: null,
  startMonth: new Date(Date.UTC(2026, 0, 1)),
  monthsAhead: 24,
  initialSavings: "1000",
  monthlySavingsRate: "0",
  includePortfolio: false,
  surplusToDebtsPercent: "0",
  debtStrategy: "avalanche",
  autoInvestPercent: "0",
  autoInvestMethodId: null,
  initialInvestments: "0",
  confirmationDayOfMonth: 1,
  color: "var(--chart-1)",
  balancesAsOf: "2026-08-01",
  createdAt: new Date(Date.UTC(2026, 7, 1)),
  updatedAt: new Date(Date.UTC(2026, 7, 1)),
} as unknown as FinancePlan;

function renderForm(): HTMLElement {
  const { container } = render(
    <PlanForm
      plan={plan}
      investmentMethods={[]}
      current={{ savings: 5000, investments: 0 }}
    />
  );
  return container;
}

const input = (container: HTMLElement, id: string): HTMLInputElement =>
  container.querySelector(`#${id}`) as HTMLInputElement;

async function submitted(container: HTMLElement): Promise<Record<string, unknown>> {
  fireEvent.submit(container.querySelector("#plan-form") as HTMLFormElement);
  await waitFor(() => expect(updatePlanAction).toHaveBeenCalledTimes(1));
  return vi.mocked(updatePlanAction).mock.calls[0][0] as Record<string, unknown>;
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("PlanForm (Settings): opening balances", () => {
  it("shows where the plan stands today, not the superseded stored figure", () => {
    const container = renderForm();
    expect(input(container, "plan-savings").value).toBe("5000.00");
    expect(input(container, "plan-init-investments").value).toBe("0.00");
  });

  it("sends only the balance the user changed, so the other one rolls forward", async () => {
    const container = renderForm();
    fireEvent.change(input(container, "plan-init-investments"), { target: { value: "200" } });

    const payload = await submitted(container);

    expect(payload.initialInvestments).toBe("200");
    expect(payload).not.toHaveProperty("initialSavings");
  });

  it("an untouched field is not sent even when today's position moves while the form is open", async () => {
    const { container, rerender } = render(
      <PlanForm plan={plan} investmentMethods={[]} current={{ savings: 5000, investments: 0 }} />
    );
    // A revalidation (or midnight) moves the plan's position under the form.
    rerender(
      <PlanForm plan={plan} investmentMethods={[]} current={{ savings: 5100, investments: 10 }} />
    );
    fireEvent.change(input(container, "plan-name"), { target: { value: "Renamed" } });

    const payload = await submitted(container);

    expect(payload).not.toHaveProperty("initialSavings");
    expect(payload).not.toHaveProperty("initialInvestments");
  });

  it("a save that leaves both balances alone sends neither", async () => {
    const container = renderForm();
    fireEvent.change(input(container, "plan-name"), { target: { value: "Renamed" } });

    const payload = await submitted(container);

    expect(payload.name).toBe("Renamed");
    expect(payload).not.toHaveProperty("initialSavings");
    expect(payload).not.toHaveProperty("initialInvestments");
  });
});

describe("PlanForm (Settings): where the invested remainder grows", () => {
  it("saves a custom monthly return as a decimal and no method", async () => {
    const { container } = render(
      <PlanForm
        plan={{ ...plan, autoInvestPercent: "1", autoInvestCustomRate: "0.012" } as FinancePlan}
        investmentMethods={[]}
        current={{ savings: 5000, investments: 0 }}
      />
    );
    // Typed as a percentage: 0.012 shows as 1.2 (%/mo).
    expect(input(container, "plan-invest-custom-rate").value).toBe("1.2");
    fireEvent.change(input(container, "plan-invest-custom-rate"), { target: { value: "0.8" } });

    const payload = await submitted(container);

    expect(payload.autoInvestPercent).toBe("1.0000");
    expect(payload.autoInvestCustomRate).toBe("0.008000");
    expect(payload.autoInvestMethodId).toBeNull();
  });

  it("keeps the custom return empty for a plan that uses a method", async () => {
    const container = renderForm();
    const payload = await submitted(container);
    expect(payload.autoInvestCustomRate).toBeNull();
  });
});

describe("PlanForm: figures typed the way people say them", () => {
  it("shows the interest on cash as a percentage and saves it as a decimal", async () => {
    const { container } = render(
      <PlanForm
        plan={{ ...plan, monthlySavingsRate: "0.007000" } as FinancePlan}
        investmentMethods={[]}
        current={{ savings: 5000, investments: 0 }}
      />
    );
    expect(input(container, "plan-rate").value).toBe("0.7");
    fireEvent.change(input(container, "plan-rate"), { target: { value: "1.25" } });

    const payload = await submitted(container);

    expect(payload.monthlySavingsRate).toBe("0.012500");
  });

  it("refuses a rate that is not a percentage, and sends nothing", async () => {
    const container = renderForm();
    fireEvent.change(input(container, "plan-rate"), { target: { value: "abc" } });
    expect(screen.getByText("Enter a monthly rate between 0 and 100%.")).toBeInTheDocument();

    fireEvent.submit(container.querySelector("#plan-form") as HTMLFormElement);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(updatePlanAction).not.toHaveBeenCalled();
  });

  it("turning the monthly confirmation off saves day 0, without asking for one", async () => {
    const container = renderForm();
    expect(input(container, "plan-confirmation-day").value).toBe("1");
    fireEvent.click(screen.getByRole("switch", { name: "Confirm my balances every month" }));
    expect(container.querySelector("#plan-confirmation-day")).toBeNull();

    const payload = await submitted(container);

    expect(payload.confirmationDayOfMonth).toBe(0);
  });
});

describe("PlanForm: only what the plan can use yet", () => {
  it("a new plan asks for the basics alone", () => {
    render(<PlanForm investmentMethods={[]} today={new Date(Date.UTC(2026, 11, 6))} />);
    expect(screen.getByText("Basics")).toBeInTheDocument();
    expect(screen.queryByText("Debt acceleration")).not.toBeInTheDocument();
    expect(screen.queryByText("Auto-invest")).not.toBeInTheDocument();
  });

  it("a plan without debts is told where to add one, not shown the payoff controls", () => {
    renderForm();
    expect(screen.getByText(/This plan has no debts/)).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Apply surplus to debts" })).not.toBeInTheDocument();
  });

  it("a plan with debts gets the surplus control and the payoff comparison it is given", () => {
    render(
      <PlanForm
        plan={plan}
        investmentMethods={[]}
        current={{ savings: 5000, investments: 0 }}
        hasDebts
        debtStrategy={<p>comparison</p>}
      />
    );
    expect(screen.getByRole("switch", { name: "Apply surplus to debts" })).toBeInTheDocument();
    expect(screen.getByText("comparison")).toBeInTheDocument();
  });
});
