// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/integrations", () => ({ addIntegrationAction: vi.fn() }));
vi.mock("@/app/actions/integration-requests", () => ({ suggestIntegrationAction: vi.fn() }));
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
  it("opens on everything: the barbershops as one card to pick a shop in, the rest with Add", () => {
    render(<IntegrationsCatalog added={[]} suggestions={null} />);
    expect(screen.getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Barbershop")).toBeInTheDocument();
    expect(screen.getByText("1 shop · Grooming")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Choose a shop/ })).toHaveAttribute("href", "/portal/integrations/barbershop");
    expect(screen.getByText("Papa John's")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add" })).toHaveLength(1);
  });

  it("still opens on everything for an account that has one: its own first, then what it has not added", () => {
    render(<IntegrationsCatalog added={[CONNECTED]} suggestions={null} />);
    expect(screen.getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText("Barbershop")).toHaveLength(1);
    expect(screen.getByText("Papa John's")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add" })).toHaveLength(1);
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Book/ })).toHaveAttribute("href", "/portal/integrations/barbershop");
    expect(screen.getByRole("link", { name: /Book/ })).toHaveAttribute("data-variant", "secondary");
    expect(screen.getByText(/Last booked Dec 11, 2026/)).toBeInTheDocument();
  });

  it("searches as you type, accents and case aside, and says when nothing matches", () => {
    render(<IntegrationsCatalog added={[]} suggestions={null} />);
    const search = screen.getByRole("textbox", { name: "Search integrations" });
    fireEvent.change(search, { target: { value: "SAN JOAQUIN" } });
    expect(screen.getByText("Barbershop")).toBeInTheDocument();
    expect(screen.queryByText("Papa John's")).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "dentist" } });
    expect(screen.queryByText("Barbershop")).not.toBeInTheDocument();
    expect(screen.getByText("Nothing matches “dentist”")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Barbershop")).toBeInTheDocument();
  });

  it("offers to suggest what was searched when nothing matches, prefilled", () => {
    render(<IntegrationsCatalog added={[]} suggestions={[]} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search integrations" }), { target: { value: "dentist" } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest “dentist”" }));
    expect(screen.getByRole("dialog", { name: "Suggest an integration" })).toBeInTheDocument();
    expect(screen.getByLabelText("Service")).toHaveValue("dentist");
  });

  it("offers no suggestion while impersonating", () => {
    render(<IntegrationsCatalog added={[]} suggestions={null} />);
    expect(screen.queryByRole("button", { name: "Suggest an integration" })).not.toBeInTheDocument();
  });

  it("says when the next appointment is, in place of the last booking", () => {
    const upcoming = [
      { bookingId: "b", serviceName: "CORTE", employeeName: null, day: "2026-12-14", hour: "15:30", price: 7700, taskId: null },
    ];
    render(<IntegrationsCatalog added={[{ ...CONNECTED, upcoming }]} suggestions={null} />);
    expect(screen.getByText(/Next: Mon, Dec 14, 2026 at 3:30 PM/)).toBeInTheDocument();
    expect(screen.queryByText(/Last booked/)).not.toBeInTheDocument();
  });
});
