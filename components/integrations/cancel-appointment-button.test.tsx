// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ cancel: vi.fn(), success: vi.fn(), error: vi.fn() }));

vi.mock("@/app/actions/integrations", () => ({ cancelAppointmentAction: mocks.cancel }));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));

import { AppointmentGone } from "./appointment-gone";
import { CancelAppointmentButton } from "./cancel-appointment-button";

const appointment = { day: "2026-12-23", hour: "16:15", taskId: null };

function renderCard(): void {
  render(
    <AppointmentGone>
      <article aria-label="Your haircut">
        <CancelAppointmentButton integrationKey="mens-barbershop-san-joaquin" appointment={appointment} />
      </article>
    </AppointmentGone>
  );
}

function cancelIt(): void {
  fireEvent.click(screen.getByRole("button", { name: "Cancel appointment" }));
  fireEvent.click(screen.getAllByRole("button", { name: "Cancel appointment" }).at(-1)!);
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("CancelAppointmentButton", () => {
  it("takes the appointment and its question off the screen once the shop cancels it", async () => {
    mocks.cancel.mockResolvedValue({ success: true });
    renderCard();

    cancelIt();

    // The open question hides the rest of the page from queries, so the card is looked for hidden too.
    await waitFor(() => expect(screen.queryByRole("article", { name: "Your haircut", hidden: true })).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.success).toHaveBeenCalledWith("Appointment cancelled at the barbershop");
    expect(document.body.style.pointerEvents).not.toBe("none");
    expect(document.activeElement?.textContent).toBe("Appointment cancelled");
  });

  it("keeps the appointment when the shop refuses, and closes the question", async () => {
    mocks.cancel.mockResolvedValue({ success: false, error: "Call the barbershop to cancel" });
    renderCard();

    cancelIt();

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByRole("article", { name: "Your haircut" })).toBeTruthy();
    expect(mocks.error).toHaveBeenCalledWith("Call the barbershop to cancel");
  });
});
