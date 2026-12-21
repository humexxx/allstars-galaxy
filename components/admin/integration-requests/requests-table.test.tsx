// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/actions/integration-requests", () => ({ updateIntegrationRequestStatusAction: vi.fn() }));
vi.mock("@/components/reader-time-zone", () => ({ useReaderTimeZone: () => "America/Costa_Rica" }));

import { updateIntegrationRequestStatusAction } from "@/app/actions/integration-requests";
import type { ActionResult } from "@/lib/actions/safe";
import type { AdminIntegrationRequest, IntegrationRequest } from "@/types/integration-requests";

import { IntegrationRequestsTable } from "./requests-table";

const REQUEST: AdminIntegrationRequest = {
  id: "00000000-0000-4000-8000-0000000000bb",
  name: "Uber Eats",
  purpose: "Order dinner",
  url: "https://ubereats.com",
  status: "new",
  createdAt: "2026-12-11T18:00:00.000Z",
  userId: "u1",
  userName: "Jason",
  userEmail: "j@example.com",
};

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});
afterEach(() => vi.clearAllMocks());

function status(): HTMLElement {
  return screen.getByRole("combobox", { name: "Status of Uber Eats" });
}

function pick(name: string): void {
  fireEvent.keyDown(status(), { key: "ArrowDown" });
  fireEvent.click(screen.getByRole("option", { name }));
}

async function pickAndSettle(name: string): Promise<void> {
  fireEvent.keyDown(status(), { key: "ArrowDown" });
  await act(async () => {
    fireEvent.click(screen.getByRole("option", { name }));
  });
}

describe("IntegrationRequestsTable", () => {
  it("shows who asked, for what, with the link opening in a new tab", () => {
    render(<IntegrationRequestsTable requests={[REQUEST]} />);
    expect(screen.getAllByText("Order dinner").length).toBeGreaterThan(0);
    expect(screen.getByText("j@example.com")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /ubereats\.com/ });
    expect(link).toHaveAttribute("href", "https://ubereats.com");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");
    expect(status()).toHaveTextContent("New");
  });

  it("shows the new status at once, before the server answers", async () => {
    let resolve!: (r: ActionResult<IntegrationRequest>) => void;
    vi.mocked(updateIntegrationRequestStatusAction).mockReturnValueOnce(new Promise((r) => (resolve = r)));
    render(<IntegrationRequestsTable requests={[REQUEST]} />);
    pick("Planned");
    expect(status()).toHaveTextContent("Planned");
    expect(updateIntegrationRequestStatusAction).toHaveBeenCalledWith({ id: REQUEST.id, status: "planned" });
    await act(async () => resolve({ success: true, data: { ...REQUEST, status: "planned" } }));
    expect(status()).toHaveTextContent("Planned");
  });

  it("goes back to the saved status when the change fails", async () => {
    vi.mocked(updateIntegrationRequestStatusAction).mockResolvedValueOnce({ success: false, error: "Nope" });
    render(<IntegrationRequestsTable requests={[REQUEST]} />);
    await pickAndSettle("Declined");
    expect(status()).toHaveTextContent("New");
  });

  it("says when there is nothing yet", () => {
    render(<IntegrationRequestsTable requests={[]} />);
    expect(screen.getByText("No suggestions yet")).toBeInTheDocument();
  });
});
