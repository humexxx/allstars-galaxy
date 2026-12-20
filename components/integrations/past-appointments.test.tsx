// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PastAppointment } from "@/types/integrations";

import { PastAppointments } from "./past-appointments";

const visit = (day: string, over: Partial<PastAppointment> = {}): PastAppointment => ({
  id: day,
  day,
  hour: "15:30",
  services: ["CORTE Y BARBA"],
  barber: null,
  anyBarber: true,
  cancelled: null,
  ...over,
});

// Every two weeks, newest first.
const EIGHT = ["2026-12-13", "2026-11-29", "2026-11-15", "2026-11-01", "2026-10-18", "2026-10-04", "2026-09-20", "2026-09-06"].map(
  (d, i) => visit(d, i === 0 ? { barber: "1-CARLOS", anyBarber: false } : i === 1 ? { cancelled: "by-shop" } : {})
);

describe("PastAppointments", () => {
  it("sums up the visits: how many, the last one, and how often", () => {
    render(<PastAppointments today="2026-12-20" appointments={EIGHT} />);
    const figure = (label: string): string => screen.getByText(label).closest("div")!.querySelector("dd")!.textContent!;
    expect(figure("Visits")).toBe("7");
    expect(figure("Last visit")).toBe("7 days ago");
    expect(figure("You go")).toBe("every 2 weeks");
  });

  it("groups by month, names the barber, says any barber, and marks a cancelled one", () => {
    render(<PastAppointments today="2026-12-20" appointments={EIGHT} />);
    const december = screen.getByRole("region", { name: "December 2026" });
    expect(within(december).getByText(/with Carlos/)).toBeInTheDocument();
    const november = screen.getByRole("region", { name: "November 2026" });
    expect(within(november).getByText("Cancelled by the shop")).toBeInTheDocument();
    expect(within(november).getAllByText(/Any barber/).length).toBeGreaterThan(0);
  });

  it("shows six, then the rest on request, moving focus to the first one revealed", () => {
    render(<PastAppointments today="2026-12-20" appointments={EIGHT} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(8);
    expect(rows[6]).toHaveFocus();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says there is nothing yet, which is not what it says when the record could not be read", () => {
    const { rerender } = render(<PastAppointments today="2026-12-20" appointments={[]} />);
    expect(screen.getByText("No haircuts on record yet")).toBeInTheDocument();
    rerender(<PastAppointments today="2026-12-20" appointments={null} problem="Connect your account again" />);
    expect(screen.getByText("The barbershop's record could not be read")).toBeInTheDocument();
    expect(screen.getByText("Connect your account again")).toBeInTheDocument();
  });
});
