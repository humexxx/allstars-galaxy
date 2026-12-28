import { describe, expect, it } from "vitest";

import type { TripWithRelations } from "@/types/travel";

import { messageChanges, messageDays, messageSnapshot, tripBill, tripMessage, tripsBill, tripsMessage } from "./share-message";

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

describe("a bill with an item in another currency", () => {
  const trip: Trip = {
    ...TRIP,
    contributions: [
      { id: "c1", memberId: "ana", amount: "500.00", currency: "EUR", exchangeRate: "1.2" },
    ] as unknown as Trip["contributions"],
    items: [item({ id: "p", title: "Pass", price: "1000.00", currency: "EUR", exchangeRate: "1.2" })],
  };

  it("owes and pays in the trip's currency alike", () => {
    // Half of 1000 EUR at 1.2, paid with 500 EUR: square, not $100 over.
    expect(tripBill(trip, "ana")).toMatchObject({ low: 600, high: 600, paid: 600 });
    expect(tripBill(trip, null)).toMatchObject({ low: 1200, high: 1200 });
  });
});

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

describe("the payment breakdown", () => {
  const pay = (over: Record<string, unknown>): Trip["contributions"][number] =>
    ({ id: "p", memberId: "ana", amount: "0", currency: null, exchangeRate: null, note: null, paidOn: null, ...over }) as unknown as Trip["contributions"][number];
  // Newest first and undated ahead of them, as the trip is read.
  const PAID: Trip = {
    ...TRIP,
    contributions: [
      pay({ id: "4", amount: "10.50" }),
      pay({ id: "3", amount: "100.00", currency: "EUR", exchangeRate: "1.2", paidOn: "2026-12-05" }),
      pay({ id: "2", memberId: "bea", amount: "50.00", paidOn: "2026-11-20" }),
      pay({ id: "1", amount: "200.00", paidOn: "2026-11-02", note: " Cabin\n deposit " }),
      pay({ id: "0", amount: "0.00", paidOn: "2026-11-01" }),
    ],
  };
  const after = (text: string): string[] => text.split("🧾 ")[1].split("\n");

  it("lists a traveller's own payments oldest first and without their notes, only when asked", () => {
    const options = { memberId: "ana", language: "en", prices: true } as const;
    expect(tripMessage(PAID, options)).not.toContain("🧾");
    const text = tripMessage(PAID, { ...options, payments: true });
    expect(after(text)).toEqual(["Payments", "• Nov 2 · $200", "• Dec 5 · $120 (€100)", "• $10.50"]);
    expect(text).toContain("💵 Paid so far: $330.50");
  });

  it("names who paid when it is for everyone, and the year once there are two", () => {
    const later = { ...PAID, contributions: [pay({ id: "5", amount: "30.00", paidOn: "2027-01-03" }), PAID.contributions[2]] };
    expect(after(tripMessage(later, { memberId: null, language: "es", prices: true, payments: true }))).toEqual([
      "Aportes",
      "• 20 nov 2026 · Bea · $50",
      "• 3 ene 2027 · Ana · $30",
    ]);
  });

  it("stays out of a message without the money, or without payments", () => {
    expect(tripMessage(PAID, { memberId: "ana", language: "en", prices: false, payments: true })).not.toContain("🧾");
    expect(tripMessage(TRIP, { memberId: "bea", language: "en", prices: true, payments: true })).not.toContain("🧾");
  });

  const TRIPS = [
    { ...PAID, id: "t1", title: "Charlotte" },
    { ...TRIP, id: "t2", title: "Orlando", contributions: [pay({ id: "9", amount: "75.00", paidOn: "2026-11-15" })] },
  ];
  const OPTIONS = { person: { name: "Ana", memberIds: { t1: "ana", t2: "ana" } }, language: "en", prices: true, payments: true } as const;

  it("is one list by date for several trips, with or without subtotals", () => {
    for (const subtotals of [false, true]) {
      const text = tripsMessage(TRIPS, { ...OPTIONS, subtotals });
      expect(text.match(/🧾/g)).toHaveLength(1);
      expect(after(text)).toEqual(["Payments", "• Nov 2 · $200", "• Nov 15 · $75", "• Dec 5 · $120 (€100)", "• $10.50"]);
      expect(text).toContain("🧮 Both trips");
      expect(text).toContain("💵 Paid so far: $405.50");
    }
  });

  it("stays with each trip when there is no one total to list it under", () => {
    const text = tripsMessage([TRIPS[0], { ...TRIPS[1], currency: "EUR" }], OPTIONS);
    expect(text.match(/🧾/g)).toHaveLength(2);
    expect(after(text)).not.toContain("• Nov 15 · €75");
    expect(text).toContain("🧾 Payments\n• Nov 15 · €75");
  });
});

describe("messageChanges", () => {
  const before = messageSnapshot(TRIP, null);
  const changed: Trip = {
    ...TRIP,
    items: [
      // Booked: it has its link now.
      item({ id: "h", title: "Mountain cabin", category: "lodging", price: "100.00", priceUnit: "per_night", scheduledOn: "2027-01-12", endsOn: "2027-01-16", link: "https://example.com/booking" }),
      // Dearer.
      item({ id: "f", title: "SJO → CLT", category: "flight", price: "350.00", priceUnit: "per_person", scheduledOn: "2027-01-12", endsOn: "2027-01-16", roundTrip: true }),
      // The estimate became a price, on another day.
      item({ id: "s", title: "Snowboard at Beech", category: "activity", price: "140.00", scheduledOn: "2027-01-14", attendeeIds: ["ana"], payerIds: ["ana"] }),
      item({ id: "x", title: "Souvenirs", category: "shopping" }),
      item({ id: "n", title: "Brewery tour", category: "activity", price: "40.00", scheduledOn: "2027-01-15" }),
    ],
  };

  it("says nothing when nothing changed", () => {
    expect(messageChanges(before, TRIP, { memberId: null, language: "en", prices: true })).toEqual([]);
  });

  it("names what was booked, confirmed, moved, added and taken out", () => {
    expect(messageChanges(before, changed, { memberId: null, language: "en", prices: true })).toEqual([
      "✅ Mountain cabin: booked",
      "✏️ SJO → CLT: $600 → $700",
      "✅ Snowboard at Beech: price confirmed at $140 · now Jan 14",
      "🆕 New: Brewery tour · Jan 15 · $40",
      "❌ Removed: Dinner",
    ]);
  });

  it("keeps the money out of a message without prices", () => {
    expect(messageChanges(before, changed, { memberId: null, language: "es", prices: false })).toEqual([
      "✅ Mountain cabin: reservado",
      "✏️ Snowboard at Beech: ahora 14 ene",
      "🆕 Nuevo: Brewery tour · 15 ene",
      "❌ Se quitó: Dinner",
    ]);
  });

  it("reads a traveller's own part: somebody else's activity is not their news", () => {
    const lines = messageChanges(messageSnapshot(TRIP, "bea"), changed, { memberId: "bea", language: "en", prices: true });
    expect(lines.some((line) => line.includes("Snowboard"))).toBe(false);
    expect(lines).toContain("✏️ SJO → CLT: $300 → $350");
  });

  it("opens the message with them, under the header", () => {
    const text = tripMessage(changed, { memberId: null, language: "en", prices: true, since: { day: "2027-01-02", items: before } });
    expect(text.split("\n").slice(0, 6)).toEqual([
      "🌍 Charlotte & Snowboard",
      "📅 Jan 12 – 16, 2027 · 5 days",
      "📍 Charlotte · North Carolina mountains",
      "",
      "🔔 Changes since Jan 2",
      "✅ Mountain cabin: booked",
    ]);
  });

  it("adds no heading when there is nothing under it", () => {
    const text = tripMessage(TRIP, { memberId: null, language: "en", prices: true, since: { day: "2027-01-02", items: before } });
    expect(text).toBe(tripMessage(TRIP, { memberId: null, language: "en", prices: true }));
  });
});
