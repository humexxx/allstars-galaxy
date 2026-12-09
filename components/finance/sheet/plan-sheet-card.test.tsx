// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PlanSheetSetup, PlanSheetState } from "@/types/plan-sheet";

vi.mock("@/app/actions/plan-sheet", () => ({
  attachPlanSheetAction: vi.fn(),
  detachPlanSheetAction: vi.fn(),
  disconnectGoogleAction: vi.fn(),
  getPlanSheetReviewAction: vi.fn(),
  resolvePlanSheetAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/reader-time-zone", () => ({ useReaderTimeZone: () => "UTC" }));

import { PlanSheetCard } from "./plan-sheet-card";

const PLAN = "11111111-1111-4111-8111-111111111111";
const sheet: PlanSheetState = {
  planId: PLAN,
  planName: "Main",
  spreadsheetId: "abc",
  title: "Budget 2026",
  url: "https://docs.google.com/spreadsheets/d/abc",
  lastCheckedAt: null,
  pendingCount: 0,
  lastError: null,
  needsGoogle: false,
};
const setup = (over: Partial<PlanSheetSetup>): PlanSheetSetup => ({
  connected: false,
  googleEmail: null,
  sheet: null,
  picker: false,
  ...over,
});

function openMenu(): void {
  const trigger = screen.getByRole("button", { name: "More options" });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
}

describe("PlanSheetCard", () => {
  afterEach(cleanup);

  it("explains the permission before sending an unconnected account to Google", () => {
    render(<PlanSheetCard planId={PLAN} setup={setup({})} />);
    expect(screen.queryByRole("link", { name: "Continue with Google" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Connect Google" }));
    expect(screen.getByText("Let your plan read your spreadsheet")).toBeTruthy();
    expect(screen.getByText("Read-only")).toBeTruthy();
    const go = screen.getByRole("link", { name: "Continue with Google" });
    expect(go.getAttribute("href")).toBe(
      `/api/google/connect?returnTo=${encodeURIComponent(`/portal/finance/plans/${PLAN}?tab=settings`)}`
    );
  });

  it("says which permission was left out when the sign-in came back without it", () => {
    render(<PlanSheetCard planId={PLAN} setup={setup({})} signInResult="scope" />);
    expect(screen.getByText("One permission was left out")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Continue with Google" })).toBeTruthy();
  });

  it("asks for the link once Google is connected", () => {
    render(<PlanSheetCard planId={PLAN} setup={setup({ connected: true, googleEmail: "me@example.com" })} />);
    expect(screen.getByLabelText("Spreadsheet link")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Connect Google" })).toBeNull();
  });

  it("offers Google's picker in place of the link where it is set up", () => {
    render(<PlanSheetCard planId={PLAN} setup={setup({ connected: true, picker: true })} />);
    expect(screen.getByRole("button", { name: "Choose a spreadsheet" })).toBeTruthy();
    expect(screen.queryByLabelText("Spreadsheet link")).toBeNull();
  });

  it("names the per-file permission when the picker is set up", () => {
    render(<PlanSheetCard planId={PLAN} setup={setup({ picker: true })} />);
    fireEvent.click(screen.getByRole("button", { name: "Connect Google" }));
    expect(screen.getByText("Only the file you choose")).toBeTruthy();
    expect(screen.queryByText("Read-only")).toBeNull();
  });

  it("offers to reconnect, not to check, when an attached sheet lost its Google link", () => {
    render(<PlanSheetCard planId={PLAN} setup={setup({ sheet: { ...sheet, needsGoogle: true } })} />);
    expect(screen.getByText("Google is not connected")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check now" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reconnect Google" }));
    expect(screen.getByText("Connect Google again")).toBeTruthy();
  });

  it("checks an attached sheet on demand", () => {
    render(<PlanSheetCard planId={PLAN} setup={setup({ connected: true, sheet })} />);
    expect(screen.getByRole("button", { name: "Check now" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Budget 2026/ })).toBeTruthy();
  });

  it("lets an attached sheet be swapped for another", () => {
    render(<PlanSheetCard planId={PLAN} setup={setup({ connected: true, sheet })} />);
    expect(screen.queryByLabelText("Spreadsheet link")).toBeNull();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Change spreadsheet" }));
    expect(screen.getByLabelText("Spreadsheet link")).toBeTruthy();
  });

  it("keeps the rare actions in a menu, and asks before removing", () => {
    render(<PlanSheetCard planId={PLAN} setup={setup({ connected: true, googleEmail: "me@example.com", sheet })} />);
    expect(screen.queryByText("Remove spreadsheet")).toBeNull();
    openMenu();
    expect(screen.getByText("me@example.com")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Disconnect Google" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove spreadsheet" }));
    expect(screen.getByText("Remove this spreadsheet from the plan?")).toBeTruthy();
  });
});
