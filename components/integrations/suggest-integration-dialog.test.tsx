// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/actions/integration-requests", () => ({ suggestIntegrationAction: vi.fn() }));
vi.mock("@/components/reader-time-zone", () => ({ useReaderTimeZone: () => "America/Costa_Rica" }));

import { toast } from "sonner";
import { suggestIntegrationAction } from "@/app/actions/integration-requests";
import type { IntegrationRequest } from "@/types/integration-requests";

import { SuggestIntegrationDialog } from "./suggest-integration-dialog";

const PAST: IntegrationRequest = {
  id: "r1",
  name: "Uber Eats",
  purpose: null,
  url: null,
  status: "planned",
  createdAt: "2026-12-11T18:00:00.000Z",
};

afterEach(() => vi.clearAllMocks());

function renderDialog(props: Partial<React.ComponentProps<typeof SuggestIntegrationDialog>> = {}): {
  onOpenChange: ReturnType<typeof vi.fn>;
} {
  const onOpenChange = vi.fn();
  render(<SuggestIntegrationDialog open onOpenChange={onOpenChange} suggestions={[]} {...props} />);
  return { onOpenChange };
}

describe("SuggestIntegrationDialog", () => {
  it("opens prefilled with what was searched", () => {
    renderDialog({ initialName: "dentist" });
    expect(screen.getByLabelText("Service")).toHaveValue("dentist");
    expect(screen.getByRole("button", { name: "Send suggestion" })).toBeEnabled();
  });

  it("cannot be sent without a name", () => {
    renderDialog();
    expect(screen.getByRole("button", { name: "Send suggestion" })).toBeDisabled();
  });

  it("sends the three fields, thanks the user and closes", async () => {
    vi.mocked(suggestIntegrationAction).mockResolvedValueOnce({ success: true, data: PAST });
    const { onOpenChange } = renderDialog();
    fireEvent.change(screen.getByLabelText("Service"), { target: { value: "Uber Eats" } });
    fireEvent.change(screen.getByLabelText("What would it do for you?"), { target: { value: "Dinner" } });
    fireEvent.change(screen.getByLabelText("Link"), { target: { value: "https://ubereats.com" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send suggestion" }));
    });
    expect(suggestIntegrationAction).toHaveBeenCalledWith({
      name: "Uber Eats",
      purpose: "Dinner",
      url: "https://ubereats.com",
    });
    expect(toast.success).toHaveBeenCalledWith("Thanks — suggestion sent");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("stays open with the refusal when it is not sent", async () => {
    vi.mocked(suggestIntegrationAction).mockResolvedValueOnce({ success: false, error: "Try again tomorrow." });
    const { onOpenChange } = renderDialog({ initialName: "Uber" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send suggestion" }));
    });
    expect(toast.error).toHaveBeenCalledWith("Try again tomorrow.");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("lists the account's past suggestions with where each stands", () => {
    renderDialog({ suggestions: [PAST] });
    expect(screen.getByRole("heading", { name: "Your suggestions" })).toBeInTheDocument();
    expect(screen.getByText("Uber Eats")).toBeInTheDocument();
    expect(screen.getByText("Planned")).toBeInTheDocument();
    expect(screen.getByText("Dec 11, 2026")).toBeInTheDocument();
  });

  it("shows no list for an account that has suggested nothing", () => {
    renderDialog();
    expect(screen.queryByRole("heading", { name: "Your suggestions" })).not.toBeInTheDocument();
  });
});
