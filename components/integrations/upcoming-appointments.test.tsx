// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/app/actions/integrations", () => ({ forgetAppointmentAction: vi.fn(), cancelAppointmentAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { UpcomingAppointments } from "./upcoming-appointments";

const KEY = "mens-barbershop-san-joaquin" as const;
const APPOINTMENT = {
  bookingId: "b1",
  serviceName: "CORTE Y BARBA",
  employeeName: "1-CARLOS",
  day: "2026-12-14",
  hour: "15:30",
  price: 7700,
  taskId: "task-1",
};

describe("UpcomingAppointments", () => {
  it("draws nothing while no appointment is ahead", () => {
    const { container } = render(<UpcomingAppointments integrationKey={KEY} appointments={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says when it is, what and with whom, and links to that day's board", () => {
    render(<UpcomingAppointments integrationKey={KEY} appointments={[APPOINTMENT]} />);
    expect(screen.getByText("Mon, Dec 14, 2026 at 3:30 PM")).toBeInTheDocument();
    expect(screen.getByText(/Corte y barba with Carlos/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open that day's board/ })).toHaveAttribute(
      "href",
      "/portal/productivity/board?day=2026-12-14"
    );
    expect(screen.getByRole("button", { name: "Cancel appointment" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop showing" })).not.toBeInTheDocument();
  });

  it("has no board link without a task, and no cancel when read-only", () => {
    render(<UpcomingAppointments integrationKey={KEY} appointments={[{ ...APPOINTMENT, taskId: null }]} readOnly />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel appointment" })).not.toBeInTheDocument();
  });
});
