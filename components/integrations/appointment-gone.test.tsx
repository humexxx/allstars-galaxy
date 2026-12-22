// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AppointmentGone, useAppointmentGone } from "./appointment-gone";

afterEach(cleanup);

function Haircut({ day }: { day: string }): React.ReactElement {
  const gone = useAppointmentGone();
  return (
    <button type="button" onClick={gone}>
      Cancel {day}
    </button>
  );
}

function Card({ day }: { day: string }): React.ReactElement {
  return (
    <AppointmentGone key={day}>
      <Haircut day={day} />
    </AppointmentGone>
  );
}

describe("AppointmentGone", () => {
  it("hides its appointment once cancelled and keeps the reader's place", () => {
    render(<Card day="2026-12-23" />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel 2026-12-23" }));

    expect(screen.queryByRole("button")).toBeNull();
    expect(document.activeElement?.textContent).toBe("Appointment cancelled");
  });

  it("draws the next appointment the server puts in its place", () => {
    const { rerender } = render(<Card day="2026-12-23" />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel 2026-12-23" }));

    rerender(<Card day="2027-01-10" />);

    expect(screen.getByRole("button", { name: "Cancel 2027-01-10" })).toBeTruthy();
  });

  it("does nothing outside a wrapper", () => {
    render(<Haircut day="2026-12-23" />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel 2026-12-23" }));
    expect(screen.getByRole("button", { name: "Cancel 2026-12-23" })).toBeTruthy();
  });
});
