// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlanSheetReview } from "@/types/plan-sheet";

const resolve = vi.fn();
vi.mock("@/app/actions/plan-sheet", () => ({
  resolvePlanSheetAction: (input: unknown) => resolve(input),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SheetReviewDialog } from "./sheet-review-dialog";

const review: PlanSheetReview = {
  planId: "11111111-1111-4111-8111-111111111111",
  planName: "Main",
  sheetTitle: "Budget 2026",
  summary: "Rent went up and a gym was added.",
  lines: [
    { action: "update", subject: "expense", planName: "Main", title: "Rent", details: ["amount: $900.00 → $950.00"] },
    { action: "add", subject: "expense", planName: "Main", title: "Gym", details: ["$40.00 monthly"] },
    { action: "remove", subject: "income", planName: "Main", title: "Side job", details: [] },
  ],
};

describe("SheetReviewDialog", () => {
  beforeEach(() => {
    resolve.mockReset();
    resolve.mockResolvedValue({ success: true, data: { applied: 3, declined: 0 } });
  });
  afterEach(cleanup);

  it("lists every difference, each ticked", () => {
    render(<SheetReviewDialog review={review} onClose={() => undefined} />);
    expect(screen.getByText("Rent")).toBeTruthy();
    expect(screen.getByText("Gym")).toBeTruthy();
    expect(screen.getAllByRole("checkbox").every((box) => box.getAttribute("aria-checked") === "true")).toBe(true);
    expect(screen.queryByRole("button", { name: /selected/ })).toBeNull();
  });

  it("accepts all of them", async () => {
    const onClose = vi.fn();
    render(<SheetReviewDialog review={review} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(resolve).toHaveBeenCalledWith({ planId: review.planId, accept: [0, 1, 2] });
  });

  it("accepts only the ones left ticked", async () => {
    render(<SheetReviewDialog review={review} onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Accept: Gym" }));
    fireEvent.click(screen.getByRole("button", { name: "Accept 2 selected" }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith({ planId: review.planId, accept: [0, 2] }));
  });

  it("declines all of them without touching the plan", async () => {
    render(<SheetReviewDialog review={review} onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Decline all" }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith({ planId: review.planId, accept: [] }));
  });
});
