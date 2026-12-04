import { describe, expect, it } from "vitest";

import type { TripWithRelations } from "@/types/travel";

import { messageDays, tripMessage } from "./share-message";

type Trip = Parameters<typeof tripMessage>[0];
const item = (over: Record<string, unknown>): Trip["items"][number] =>
  ({
    id: "i", title: "Thing", category: "other", price: null, priceMax: null, priceUnit: "total",
    scheduledOn: null, endsOn: null, roundTrip: false, sortOrder: 0, payerIds: [], attendeeIds: [], stops: [], photos: [],
    ...over,
  }) as unknown as Trip["items"][number];
const member = (id: string, name: string): TripWithRelations["members"][number] =>
  ({ id, name, email: null, sharePercent: null, discountPercent: null }) as unknown as TripWithRelations["members"][number];

const TRIP: Trip = {
  title: "Charlotte & Snowboard",
  destination: "Charlotte · North Carolina mountains",
  startDate: "2027-01-12",
  endDate: "2027-01-16",
  currency: "USD",
  members: [member("ana", "Ana"), member("bea", "Bea")],
  contributions: [{ id: "c1", memberId: "ana", amount: "200.00" }] as unknown as Trip["contributions"],
  items: [
    item({ id: "h", title: "Mountain cabin", category: "lodging", price: "100.00", priceUnit: "per_night", scheduledOn: "2027-01-12", endsOn: "2027-01-16" }),
    item({ id: "f", title: "SJO → CLT", category: "flight", price: "300.00", priceUnit: "per_person", scheduledOn: "2027-01-12", endsOn: "2027-01-16", roundTrip: true }),
    item({ id: "s", title: "Snowboard at Beech", category: "activity", price: "120.00", priceMax: "160.00", scheduledOn: "2027-01-13", attendeeIds: ["ana"], payerIds: ["ana"] }),
    item({ id: "d", title: "Dinner", category: "food", scheduledOn: "2027-01-14" }),
    item({ id: "x", title: "Souvenirs", category: "shopping" }),
  ],
};

describe("messageDays", () => {
  it("writes a run of days once, in the language asked", () => {
    expect(messageDays("2027-01-12", "2027-01-16", "en", true)).toBe("Jan 12 – 16, 2027");
    expect(messageDays("2027-01-12", "2027-01-16", "es", true)).toBe("12 – 16 ene 2027");
    expect(messageDays("2027-01-30", "2027-02-02", "en")).toBe("Jan 30 – Feb 2");
    expect(messageDays("2027-01-30", "2027-02-02", "es")).toBe("30 ene – 2 feb");
    expect(messageDays("2027-01-12", null, "en")).toBe("Jan 12");
  });
});

describe("tripMessage", () => {
  it("writes the whole trip line by line, a range marked as an estimate, and closes with the money", () => {
    expect(tripMessage(TRIP, { memberId: null, language: "en", prices: true })).toBe(
      [
        "🌍 Charlotte & Snowboard",
        "📅 Jan 12 – 16, 2027 · 5 days",
        "📍 Charlotte · North Carolina mountains",
        "",
        "🏨 Mountain cabin · Jan 12 – 16 (4 nights) · $400",
        "✈️ SJO → CLT · Jan 12 – 16 (round trip) · $600",
        "🏂 Snowboard at Beech · Jan 13 · ≈ $120 – $160 (estimate)",
        "🍽️ Dinner · Jan 14",
        "🛍️ Souvenirs · No date yet",
        "",
        "💰 Trip total: ≈ $1,120 – $1,160 (estimate)",
        "💵 Paid so far: $200",
        "⏳ Still to go: $920 (up to $960)",
        "",
        "👥 Per traveller",
        "• Ana: ≈ $620 – $660 (estimate) · $200 paid · $420 to go",
        "• Bea: $500 · $0 paid · $500 to go",
      ].join("\n")
    );
  });

  it("gives one traveller their part of each thing, what they paid and what is left, in Spanish", () => {
    expect(tripMessage(TRIP, { memberId: "bea", language: "es", prices: true, link: "https://x.test/trips/abc" })).toBe(
      [
        "🌍 Charlotte & Snowboard",
        "📅 12 – 16 ene 2027 · 5 días",
        "📍 Charlotte · North Carolina mountains",
        "👤 Bea",
        "",
        "🏨 Mountain cabin · 12 – 16 ene (4 noches) · $200",
        "✈️ SJO → CLT · 12 – 16 ene (ida y vuelta) · $300",
        "🍽️ Dinner · 14 ene",
        "🛍️ Souvenirs · Sin fecha aún",
        "",
        "💰 Parte de Bea: $500",
        "💵 Aportado: $0",
        "⏳ Falta: $500",
        "",
        "🔗 El plan completo: https://x.test/trips/abc",
      ].join("\n")
    );
  });

  it("says a traveller is settled once the high estimate is covered", () => {
    const paid = { ...TRIP, contributions: [{ id: "c", memberId: "bea", amount: "500.00" }] as unknown as Trip["contributions"] };
    expect(tripMessage(paid, { memberId: "bea", language: "en", prices: true })).toContain("✅ All paid");
  });

  it("leaves every figure out when prices are off", () => {
    const text = tripMessage(TRIP, { memberId: null, language: "en", prices: false });
    expect(text).not.toMatch(/\$|💰|👥/);
    expect(text).toContain("🏨 Mountain cabin · Jan 12 – 16 (4 nights)");
  });

  it("totals the items themselves on a trip with nobody on it", () => {
    const solo = { ...TRIP, members: [], contributions: [] };
    const text = tripMessage(solo, { memberId: null, language: "en", prices: true });
    expect(text).toContain("💰 Trip total: ≈ $820 – $860 (estimate)");
    expect(text).not.toContain("👥");
    expect(text).not.toMatch(/💵|⏳/);
  });
});
