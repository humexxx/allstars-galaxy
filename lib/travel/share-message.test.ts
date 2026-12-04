import { describe, expect, it } from "vitest";

import type { TripWithRelations } from "@/types/travel";

import { messageDays, tripMessage, tripsBill, tripsMessage } from "./share-message";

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
  it("writes the whole trip line by line, a range for an estimate, and closes with the money", () => {
    expect(tripMessage(TRIP, { memberId: null, language: "en", prices: true })).toBe(
      [
        "🌍 Charlotte & Snowboard",
        "📅 Jan 12 – 16, 2027 · 5 days",
        "📍 Charlotte · North Carolina mountains",
        "",
        "🏨 Mountain cabin · Jan 12 – 16 · $400",
        "✈️ SJO → CLT · Jan 12 – 16 (round trip) · $600",
        "🏂 Snowboard at Beech · Jan 13 · ≈ $120 – $160",
        "🍽️ Dinner · Jan 14",
        "🛍️ Souvenirs · No date yet",
        "",
        "💰 Trip total: ≈ $1,120 – $1,160",
        "💵 Paid so far: $200",
        "⏳ Still to go: $920 (up to $960)",
        "",
        "👥 Per traveller",
        "• Ana: ≈ $620 – $660 · $200 paid · $420 to go",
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
        "🏨 Mountain cabin · 12 – 16 ene · $200",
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
    expect(text).toContain("🏨 Mountain cabin · Jan 12 – 16");
  });

  it("totals the items themselves on a trip with nobody on it", () => {
    const solo = { ...TRIP, members: [], contributions: [] };
    const text = tripMessage(solo, { memberId: null, language: "en", prices: true });
    expect(text).toContain("💰 Trip total: ≈ $820 – $860");
    expect(text).not.toContain("👥");
    expect(text).not.toMatch(/💵|⏳/);
  });
});

describe("tripsMessage", () => {
  const CHARLOTTE = {
    ...TRIP,
    id: "t1",
    title: "Charlotte",
    destination: null,
    items: [item({ id: "h", title: "Hotel", category: "lodging", price: "800.00", scheduledOn: "2027-01-12", endsOn: "2027-01-16" })],
  };
  const ORLANDO = {
    ...TRIP,
    id: "t2",
    title: "Orlando",
    destination: null,
    startDate: "2027-03-05",
    endDate: "2027-03-09",
    members: [member("ana2", "Ana M."), member("cy", "Cy")],
    contributions: [{ id: "c2", memberId: "ana2", amount: "50.00" }] as unknown as Trip["contributions"],
    items: [item({ id: "p", title: "Theme park", category: "activity", price: "300.00", priceMax: "400.00", scheduledOn: "2027-03-06" })],
  };
  const ANA = { name: "Ana", memberIds: { t1: "ana", t2: "ana2" } };

  it("gives one total at the end, and none of each trip's own", () => {
    expect(tripsMessage([CHARLOTTE, ORLANDO], { person: ANA, language: "es", prices: true })).toBe(
      [
        "🧳 2 viajes para Ana",
        "",
        "🌍 Charlotte",
        "📅 12 – 16 ene 2027 · 5 días",
        "",
        "🏨 Hotel · 12 – 16 ene · $400",
        "",
        "➖➖➖",
        "",
        "🌍 Orlando",
        "📅 5 – 9 mar 2027 · 5 días",
        "",
        "🎢 Theme park · 6 mar · ≈ $150 – $200",
        "",
        "➖➖➖",
        "",
        "🧮 Los 2 viajes",
        "💰 Parte de Ana: ≈ $550 – $600",
        "💵 Aportado: $250",
        "⏳ Falta: $300 (hasta $350)",
      ].join("\n")
    );
  });

  it("adds each trip's subtotal when asked", () => {
    expect(
      tripsMessage([CHARLOTTE, ORLANDO], { person: ANA, language: "es", prices: true, subtotals: true, link: "https://x.test/trips/set/abc" })
    ).toBe(
      [
        "🧳 2 viajes para Ana",
        "",
        "🌍 Charlotte",
        "📅 12 – 16 ene 2027 · 5 días",
        "",
        "🏨 Hotel · 12 – 16 ene · $400",
        "",
        "💰 Parte de Ana: $400",
        "💵 Aportado: $200",
        "⏳ Falta: $200",
        "",
        "➖➖➖",
        "",
        "🌍 Orlando",
        "📅 5 – 9 mar 2027 · 5 días",
        "",
        "🎢 Theme park · 6 mar · ≈ $150 – $200",
        "",
        "💰 Parte de Ana M.: ≈ $150 – $200",
        "💵 Aportado: $50",
        "⏳ Falta: $100 (hasta $150)",
        "",
        "➖➖➖",
        "",
        "🧮 Los 2 viajes",
        "💰 Parte de Ana: ≈ $550 – $600",
        "💵 Aportado: $250",
        "⏳ Falta: $300 (hasta $350)",
        "",
        "🔗 Todos los planes: https://x.test/trips/set/abc",
      ].join("\n")
    );
  });

  it("adds the trips whole when it is for everyone", () => {
    const text = tripsMessage([CHARLOTTE, ORLANDO], { person: null, language: "en", prices: true });
    expect(text.startsWith("🧳 2 trips\n")).toBe(true);
    expect(text).not.toContain("Trip total");
    expect(text).not.toContain("👥");
    expect(text).toContain("🧮 Both trips\n💰 Total: ≈ $1,100 – $1,200\n💵 Paid so far: $250\n⏳ Still to go: $850 (up to $950)");
    expect(text).not.toContain("🔗");
  });

  it("does not add dollars to euros, nor any money with the prices off", () => {
    const euros = { ...ORLANDO, currency: "EUR" };
    const mixed = tripsMessage([CHARLOTTE, euros], { person: ANA, language: "en", prices: true });
    expect(mixed).not.toContain("🧮");
    // With no single figure to give, each trip keeps its own.
    expect(mixed).toContain("💰 Ana's part: $400");
    expect(mixed).toContain("💰 Ana M.'s part: ≈ €150 – €200");
    expect(tripsBill([CHARLOTTE, euros], ANA)).toBeNull();
    const plain = tripsMessage([CHARLOTTE, ORLANDO], { person: ANA, language: "en", prices: false });
    expect(plain).not.toContain("$");
    expect(plain).not.toContain("🧮");
  });
});
