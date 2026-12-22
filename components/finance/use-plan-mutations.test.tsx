// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FinancePlanWithLines } from "@/types/finance";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const actions = vi.hoisted(() => ({
  deletePlanIncomeAction: vi.fn(),
  setMainPlanAction: vi.fn(),
}));
vi.mock("@/app/actions/finance-plans", () => actions);

import { usePlanMutations } from "./use-plan-mutations";

const plan = { id: "plan-1", name: "Main" } as unknown as FinancePlanWithLines;

describe("usePlanMutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves and announces success on a successful action", async () => {
    actions.setMainPlanAction.mockResolvedValue({ success: true });
    const { result } = renderHook(() => usePlanMutations(plan));
    await act(() => result.current.makeMain());
    expect(actions.setMainPlanAction).toHaveBeenCalledWith("plan-1");
    expect(toast.success).toHaveBeenCalledWith("Main is now your main plan");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts the action's error and rejects, so a dialog can stay open", async () => {
    actions.deletePlanIncomeAction.mockResolvedValue({ success: false, error: "Not yours" });
    const { result } = renderHook(() => usePlanMutations(plan));
    await act(async () => {
      await expect(result.current.deleteIncome("inc-1")).rejects.toThrow("Not yours");
    });
    expect(toast.error).toHaveBeenCalledWith("Not yours");
  });

  it("survives an action that throws: one failure toast and a rejection, not an error boundary", async () => {
    actions.deletePlanIncomeAction.mockRejectedValue(new Error("network down"));
    const { result } = renderHook(() => usePlanMutations(plan));
    await act(async () => {
      await expect(result.current.deleteIncome("inc-1")).rejects.toBeInstanceOf(Error);
    });
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith("Failed to save changes");
  });
});
