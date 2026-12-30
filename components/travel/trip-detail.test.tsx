// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const drawn = vi.hoisted(() => ({ itinerary: 0, payments: 0 }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/travel", () => ({ deleteTripAction: vi.fn() }));
vi.mock("@/components/portal/phone-header", () => ({ PhoneHeader: () => null }));
vi.mock("./trip-itinerary", () => ({
  AddItemButton: () => null,
  TripItinerary: () => {
    drawn.itinerary += 1;
    return <div>the list</div>;
  },
}));
vi.mock("./trip-payments", () => ({
  TripPayments: () => {
    drawn.payments += 1;
    return null;
  },
}));
vi.mock("./trip-calendar", () => ({ TripCalendar: () => <div>the month</div> }));

import type { TripWithRelations } from "@/types/travel";

import { TripDetail } from "./trip-detail";

const photo = (id: string): Record<string, unknown> => ({ id, itemId: null, url: `https://x/${id}.jpg`, caption: id });
const TRIP = {
  id: "t1",
  title: "Orlando",
  destination: "Orlando, USA",
  startDate: "2027-01-16",
  endDate: "2027-01-24",
  currency: "USD",
  color: "var(--chart-1)",
  coverPhotoUrl: null,
  items: [],
  members: [],
  contributions: [],
  shares: [],
  photos: [photo("one"), photo("two")],
} as unknown as TripWithRelations;

describe("TripDetail", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("turns the banner's photos without drawing the itinerary or the payments again", () => {
    render(<TripDetail trip={TRIP} baseUrl="" />);
    const before = { ...drawn };
    expect(screen.getByRole("button", { name: "Photo 1 of 2" })).toHaveAttribute("aria-current", "true");

    act(() => void vi.advanceTimersByTime(5000));

    expect(screen.getByRole("button", { name: "Photo 2 of 2" })).toHaveAttribute("aria-current", "true");
    expect(drawn).toEqual(before);
  });

  it("opens on the list and fetches the month when it is asked for", async () => {
    vi.useRealTimers();
    render(<TripDetail trip={TRIP} baseUrl="" />);
    expect(screen.getByText("the list")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Calendar" }));
    expect(await screen.findByText("the month")).toBeInTheDocument();
    expect(screen.queryByText("the list")).not.toBeInTheDocument();
  });

  it("opens the page's own dialogs from the banner", async () => {
    vi.useRealTimers();
    render(<TripDetail trip={TRIP} baseUrl="" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete trip" }));
    expect(await screen.findByText("Delete this trip?")).toBeInTheDocument();
  });
});
