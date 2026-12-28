// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";

import { ShareLinkField } from "./share-link-field";

const URL = "https://example.com/trips/tok";
const writeText = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<ShareLinkField url={URL} label="Link to Orlando" />);
});

describe("ShareLinkField", () => {
  it("copies the address and announces it", async () => {
    writeText.mockResolvedValue(undefined);
    expect(screen.getByLabelText("Link to Orlando")).toHaveValue(URL);

    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Link copied"));
    expect(writeText).toHaveBeenCalledWith(URL);
  });

  it("says so when the copy fails, and announces nothing", async () => {
    writeText.mockRejectedValue(new Error("denied"));

    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to copy the link"));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("shows the QR code as a link, on request", () => {
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show QR code" }));
    expect(screen.getByRole("link", { name: "Open this link" })).toHaveAttribute("href", URL);
  });
});
