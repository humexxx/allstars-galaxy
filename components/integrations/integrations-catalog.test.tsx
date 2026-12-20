// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/integrations", () => ({ addIntegrationAction: vi.fn() }));
vi.mock("@/components/reader-time-zone", () => ({ useReaderTimeZone: () => "America/Costa_Rica" }));

import type { UserIntegration } from "@/types/integrations";

import { IntegrationsCatalog } from "./integrations-catalog";

const CONNECTED: UserIntegration = {
  id: "r1",
  key: "mens-barbershop-san-joaquin",
  accountEmail: "j@example.com",
  connected: true,
  lastBookedAt: "2026-12-11T18:00:00.000Z",
  upcoming: [],
  createdAt: "2026-12-01T00:00:00.000Z",
};

describe("IntegrationsCatalog", () => {
  it("opens on everything when the account has added nothing, each with Add", () => {
    render(<IntegrationsCatalog added={[]} />);
    expect(screen.getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Men's Barber Shop")).toBeInTheDocument();
    expect(screen.getByText("Papa John's")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add" })).toHaveLength(2);
  });

  it("still opens on everything for an account that has one: its own first, then what it has not added", () => {
    render(<IntegrationsCatalog added={[CONNECTED]} />);
    expect(screen.getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText("Men's Barber Shop")).toHaveLength(1);
    expect(screen.getByText("Papa John's")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add" })).toHaveLength(1);
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Book/ })).toHaveAttribute("href", "/portal/integrations/mens-barbershop-san-joaquin");
    expect(screen.getByText(/Last booked Dec 11, 2026/)).toBeInTheDocument();
  });

  it("searches as you type, accents and case aside, and says when nothing matches", () => {
    render(<IntegrationsCatalog added={[]} />);
    const search = screen.getByRole("textbox", { name: "Search integrations" });
    fireEvent.change(search, { target: { value: "SAN JOAQUIN" } });
    expect(screen.getByText("Men's Barber Shop")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "dentist" } });
    expect(screen.queryByText("Men's Barber Shop")).not.toBeInTheDocument();
    expect(screen.getByText("Nothing matches “dentist”")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Men's Barber Shop")).toBeInTheDocument();
  });

  it("says when the next appointment is, in place of the last booking", () => {
    const upcoming = [
      { bookingId: "b", serviceName: "CORTE", employeeName: null, day: "2026-12-14", hour: "15:30", price: 7700, taskId: null },
    ];
    render(<IntegrationsCatalog added={[{ ...CONNECTED, upcoming }]} />);
    expect(screen.getByText(/Next: Mon, Dec 14, 2026 at 3:30 PM/)).toBeInTheDocument();
    expect(screen.queryByText(/Last booked/)).not.toBeInTheDocument();
  });
});
