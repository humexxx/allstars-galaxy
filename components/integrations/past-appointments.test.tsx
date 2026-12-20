// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PastAppointment } from "@/types/integrations";

import { PastAppointments } from "./past-appointments";

const past = (n: number): PastAppointment[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `a${i}`,
    day: `2026-0${(i % 9) + 1}-10`,
    hour: "15:30",
    services: ["CORTE DE CABELLO"],
    barber: i === 0 ? "1-CARLOS" : null,
    cancelled: i === 1 ? "by-shop" : null,
  }));

describe("PastAppointments", () => {
  it("shows the first six, then the rest on request, moving focus to the first one revealed", () => {
    render(<PastAppointments appointments={past(8)} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(screen.getByText("Corte de cabello with Carlos")).toBeInTheDocument();
    expect(screen.getByText("Cancelled by the shop")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(8);
    expect(rows[6]).toHaveFocus();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says there is nothing yet, which is not what it says when the record could not be read", () => {
    const { rerender } = render(<PastAppointments appointments={[]} />);
    expect(screen.getByText(/Nothing on record yet/)).toBeInTheDocument();
    rerender(<PastAppointments appointments={null} problem="Connect your account again" />);
    expect(screen.getByText("The barbershop's record could not be read")).toBeInTheDocument();
    expect(screen.getByText("Connect your account again")).toBeInTheDocument();
  });
});
