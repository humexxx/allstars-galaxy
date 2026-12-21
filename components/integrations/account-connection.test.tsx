// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/actions/integrations", () => ({
  connectIntegrationAction: vi.fn(),
  disconnectIntegrationAction: vi.fn(),
  removeIntegrationAction: vi.fn(),
  requestIntegrationCodeAction: vi.fn(),
  confirmIntegrationCodeAction: vi.fn(),
}));

import { confirmIntegrationCodeAction, requestIntegrationCodeAction } from "@/app/actions/integrations";
import { getIntegrationDefinition } from "@/lib/integrations/catalog";
import type { UserIntegration } from "@/types/integrations";

import { AccountConnection } from "./account-connection";

const FOOD = getIntegrationDefinition("papa-johns-cr")!;
const NOT_CONNECTED: UserIntegration = {
  id: "r1",
  key: "papa-johns-cr",
  accountEmail: null,
  connected: false,
  lastBookedAt: null,
  upcoming: [],
  createdAt: "2026-12-01T00:00:00.000Z",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function askForCode(): Promise<void> {
  vi.mocked(requestIntegrationCodeAction).mockResolvedValueOnce({ success: true, data: { challenge: "sealed" } });
  render(<AccountConnection definition={FOOD} integration={NOT_CONNECTED} />);
  expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "j@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Send code" }));
  await screen.findByLabelText("Code from the email");
  // The request's transition may still be settling: until it does, every button is disabled
  // and a click does nothing, which on a busy runner made the next step fail at random.
  await waitFor(() => expect(screen.getByRole("button", { name: "Connect" })).toBeEnabled());
}

describe("AccountConnection, signing in with an emailed code", () => {
  it("asks for the code, then connects with it and the sealed challenge", async () => {
    await askForCode();
    expect(requestIntegrationCodeAction).toHaveBeenCalledWith({ key: "papa-johns-cr", email: "j@example.com" });
    expect(screen.getByLabelText("Email")).toHaveAttribute("readonly");

    vi.mocked(confirmIntegrationCodeAction).mockResolvedValueOnce({
      success: true,
      data: { status: "connected", integration: NOT_CONNECTED },
    });
    fireEvent.change(screen.getByLabelText("Code from the email"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(confirmIntegrationCodeAction).toHaveBeenCalledWith({ key: "papa-johns-cr", code: "123456", challenge: "sealed" })
    );
  });

  it("lets a mistyped code be typed again, answering with the challenge Papa John's moved to", async () => {
    await askForCode();
    vi.mocked(confirmIntegrationCodeAction)
      .mockResolvedValueOnce({ success: true, data: { status: "wrong-code", challenge: "sealed-2" } })
      .mockResolvedValueOnce({ success: true, data: { status: "connected", integration: NOT_CONNECTED } });
    fireEvent.change(screen.getByLabelText("Code from the email"), { target: { value: "123465" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText(/That code is not right/)).toBeInTheDocument();
    expect(screen.getByLabelText("Code from the email")).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(screen.getByLabelText("Code from the email"), { target: { value: "123456" } });
    fireEvent.click(await screen.findByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(confirmIntegrationCodeAction).toHaveBeenLastCalledWith({ key: "papa-johns-cr", code: "123456", challenge: "sealed-2" })
    );
  });

  it("checks the code's shape before spending a try on it", async () => {
    await askForCode();
    fireEvent.change(screen.getByLabelText("Code from the email"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText(/as it is written there/)).toBeInTheDocument();
    expect(confirmIntegrationCodeAction).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Connect" })).toBeInTheDocument();
  });

  it("says inline why a code was refused, and offers only a new code after it", async () => {
    await askForCode();
    vi.mocked(confirmIntegrationCodeAction).mockResolvedValueOnce({ success: false, error: "Papa John's did not accept that code" });
    fireEvent.change(screen.getByLabelText("Code from the email"), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    expect(await screen.findByText("Papa John's did not accept that code")).toBeInTheDocument();
    const field = screen.getByLabelText("Code from the email");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
    // The submit button reads "Checking…" until the transition settles.
    expect(await screen.findAllByRole("button", { name: "Send a new code" })).toHaveLength(1);
  });

  it("gives the email back, focused, when another one is wanted", async () => {
    await askForCode();
    fireEvent.click(screen.getByRole("button", { name: "Use another email" }));
    expect(screen.queryByLabelText("Code from the email")).not.toBeInTheDocument();
    const email = screen.getByLabelText("Email");
    expect(email).not.toHaveAttribute("readonly");
    await waitFor(() => expect(email).toHaveFocus());
  });
});
