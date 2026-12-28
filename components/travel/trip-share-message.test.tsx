// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/actions/travel", () => ({ recordTripMessageCopyAction: vi.fn(async () => ({ success: true })) }));

import { recordTripMessageCopyAction } from "@/app/actions/travel";

import type { TripWithRelations } from "@/types/travel";

import { TripShareMessage } from "./trip-share-message";

const TRIP = {
  id: "t",
  title: "Orlando",
  destination: "Orlando, Florida",
  startDate: "2027-01-16",
  endDate: "2027-01-24",
  currency: "USD",
  members: [{ id: "ana", name: "Ana", email: null, sharePercent: null, discountPercent: null }],
  contributions: [{ id: "c", memberId: "ana", amount: "100.00" }],
  items: [
    {
      id: "h", title: "Hotel", category: "lodging", price: "400.00", priceMax: null, priceUnit: "total",
      scheduledOn: "2027-01-16", endsOn: "2027-01-24", roundTrip: false, sortOrder: 0, payerIds: [], attendeeIds: [],
    },
  ],
  shares: [
    { id: "s1", token: "live", memberId: "ana", revokedAt: null, expiresAt: null },
    { id: "s2", token: "dead", memberId: null, revokedAt: new Date("2026-01-01"), expiresAt: null },
  ],
} as unknown as TripWithRelations;

const writeText = vi.fn(async () => undefined);
beforeEach(() => {
  writeText.mockClear();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

const message = (): string => screen.getByLabelText("The message").textContent ?? "";

describe("TripShareMessage", () => {
  it("writes the whole trip, and copies exactly what it shows", async () => {
    render(<TripShareMessage trip={TRIP} baseUrl="https://x.test/" />);
    expect(message()).toContain("🏨 Hotel · Jan 16 – 24 · $400");
    expect(message()).toContain("⏳ Still to go: $300");
    // The only live link is Ana's: the whole trip's message does not end with it.
    expect(message()).not.toContain("https://");
    // The setting stays in its place, switched off, and says where a link comes from.
    expect(screen.getByRole("switch", { name: "End with the link" })).toBeDisabled();
    expect(screen.getByText("Create one in the Link tab first")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Copy message" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(message()));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(recordTripMessageCopyAction).toHaveBeenCalledWith({ tripId: "t", memberId: null });
    // Nothing was copied before: there is nothing to compare against.
    expect(screen.getByRole("switch", { name: "Add latest changes" })).toBeDisabled();
    expect(screen.getByText("Nothing copied for them yet")).toBeInTheDocument();
  });

  it("opens with what changed since the last copy, until it is switched off", async () => {
    const copies = [
      {
        memberId: null,
        copiedAt: "2027-01-02T15:00:00.000Z",
        items: [{ id: "h", title: "Hotel", category: "lodging" as const, scheduledOn: "2027-01-16", endsOn: "2027-01-24", low: 350, high: 450, booked: false }],
      },
    ];
    render(<TripShareMessage trip={TRIP} baseUrl="https://x.test/" copies={copies} />);
    expect(screen.getByText("1 change since Jan 2")).toBeInTheDocument();
    expect(message()).toContain("🔔 Changes since Jan 2");
    expect(message()).toContain("✅ Hotel: price confirmed at $400");

    fireEvent.click(screen.getByRole("switch", { name: "Add latest changes" }));
    expect(message()).not.toContain("🔔");

    // Sent without them, the changes stay waiting for the next message.
    vi.mocked(recordTripMessageCopyAction).mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Copy message" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(message()));
    expect(recordTripMessageCopyAction).not.toHaveBeenCalled();
  });

  it("starts on the traveller in focus, ends with their live link, and drops the money when asked", () => {
    render(<TripShareMessage trip={TRIP} baseUrl="https://x.test/" scopeToMemberId="ana" />);
    expect(message()).toContain("👤 Ana");
    expect(message()).toContain("💰 Ana's part: $400");
    expect(message()).toContain("🔗 The full plan: https://x.test/trips/live");

    fireEvent.click(screen.getByRole("switch", { name: "End with the link" }));
    expect(message()).not.toContain("https://");
    fireEvent.click(screen.getByRole("switch", { name: "Prices and payments" }));
    expect(message()).not.toContain("$");
  });

  it("lists each payment when asked, and offers it only with the money in", () => {
    render(<TripShareMessage trip={TRIP} baseUrl="https://x.test/" />);
    expect(message()).not.toContain("🧾");
    fireEvent.click(screen.getByRole("switch", { name: "Payment breakdown" }));
    expect(message()).toContain("🧾 Payments\n• $100");
    fireEvent.click(screen.getByRole("switch", { name: "Prices and payments" }));
    expect(screen.queryByRole("switch", { name: "Payment breakdown" })).not.toBeInTheDocument();
    expect(message()).not.toContain("🧾");
  });

  it("switches the breakdown off when nobody has paid", () => {
    render(<TripShareMessage trip={{ ...TRIP, contributions: [] }} baseUrl="https://x.test/" />);
    expect(screen.getByRole("switch", { name: "Payment breakdown" })).toBeDisabled();
    expect(screen.getByText("No payments logged yet")).toBeInTheDocument();
  });

  it("does not say nobody paid when the trip only lacks a price", () => {
    render(<TripShareMessage trip={{ ...TRIP, items: [] }} baseUrl="https://x.test/" />);
    expect(screen.getByRole("switch", { name: "Payment breakdown" })).toBeDisabled();
    expect(screen.getByText("Needs a price on the trip first")).toBeInTheDocument();
  });

  it("does not close a message without the money with a link that shows it", () => {
    const priced = {
      ...TRIP,
      shares: [{ id: "s1", token: "bill", memberId: "ana", revokedAt: null, expiresAt: null, showPrices: true }],
    } as unknown as TripWithRelations;
    const { rerender } = render(<TripShareMessage trip={priced} baseUrl="https://x.test/" scopeToMemberId="ana" />);
    expect(message()).toContain("https://x.test/trips/bill");

    fireEvent.click(screen.getByRole("switch", { name: "Prices and payments" }));
    expect(message()).not.toContain("https://");
    expect(screen.getByRole("switch", { name: "End with the link" })).toBeDisabled();

    const both = {
      ...TRIP,
      shares: [
        ...priced.shares,
        { id: "s2", token: "plan", memberId: "ana", revokedAt: null, expiresAt: null, showPrices: false },
      ],
    } as unknown as TripWithRelations;
    rerender(<TripShareMessage trip={both} baseUrl="https://x.test/" scopeToMemberId="ana" />);
    expect(message()).toContain("https://x.test/trips/plan");
  });
});
