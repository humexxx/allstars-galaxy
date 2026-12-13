import type { TravelChangeSetInput } from "@/schemas/travel-assistant";
import type { TripWithRelations } from "@/types/travel";

type Change = TravelChangeSetInput["changes"][number];

const shiftDay = (day: string, by: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
};

/**
 * A proposal like the assistant's, made without asking it: one of every kind
 * of change a trip page animates (a price, a move to another day, a new row,
 * a removal, a day put in another order), on rows the trip really has. For
 * the dev drawer, to watch a proposal arrive and settle without a message.
 *
 * Each change takes rows no other change touched, so every mark on the page
 * is one kind of change.
 */
export function emulatedChangeSet(trip: TripWithRelations): TravelChangeSetInput {
  const used = new Set<string>();
  const changes: Change[] = [];
  const items = trip.items
    .slice()
    .sort((a, b) => (a.scheduledOn ?? "9999").localeCompare(b.scheduledOn ?? "9999") || a.sortOrder - b.sortOrder);
  const inTrip = (day: string): boolean => day >= trip.startDate && (!trip.endDate || day <= trip.endDate);

  // A day in another order: taken first, so the rows it needs are still free.
  const byDay = new Map<string, typeof items>();
  for (const item of items) {
    if (!item.scheduledOn) continue;
    byDay.set(item.scheduledOn, [...(byDay.get(item.scheduledOn) ?? []), item]);
  }
  const shared = [...byDay.values()].find((day) => day.length > 1);
  if (shared) {
    // Its first two swap places; the rest of the day stays put.
    const pair = shared.slice(0, 2);
    pair.forEach((item) => used.add(item.id));
    changes.push({ op: "reorder_day", tripId: trip.id, itemIds: [pair[1].id, pair[0].id] });
  }

  const priced = items.find((item) => !used.has(item.id) && item.price !== null && parseFloat(item.price) > 0);
  if (priced) {
    used.add(priced.id);
    const next = (Math.round(parseFloat(priced.price ?? "0") * 1.1) || 1).toFixed(2);
    changes.push({ op: "update_item", tripId: trip.id, itemId: priced.id, changes: { price: next, priceMax: null } });
  }

  const movable = items.find(
    (item) =>
      !used.has(item.id) &&
      item.scheduledOn !== null &&
      inTrip(shiftDay(item.scheduledOn, 1)) &&
      (!item.endsOn || inTrip(shiftDay(item.endsOn, 1)))
  );
  if (movable?.scheduledOn) {
    used.add(movable.id);
    changes.push({
      op: "update_item",
      tripId: trip.id,
      itemId: movable.id,
      changes: {
        scheduledOn: shiftDay(movable.scheduledOn, 1),
        ...(movable.endsOn ? { endsOn: shiftDay(movable.endsOn, 1) } : {}),
      },
    });
  }

  // Only from a trip with rows to spare: the page should still have a trip on it.
  const spare = items.filter((item) => !used.has(item.id));
  if (items.length >= 4 && spare.length > 0) {
    const gone = spare[spare.length - 1];
    used.add(gone.id);
    changes.push({ op: "delete_item", tripId: trip.id, itemId: gone.id });
  }

  const second = shiftDay(trip.startDate, 1);
  changes.push({
    op: "add_item",
    tripId: trip.id,
    item: {
      title: "Sunset dinner (emulated)",
      category: "food",
      scheduledOn: inTrip(second) ? second : trip.startDate,
      price: "85.00",
      priceUnit: "total",
      notes: "Made by the dev drawer to test the assistant's animation.",
    },
  });

  return { summary: `Emulated changes to ${trip.title}`.slice(0, 200), changes };
}

/**
 * The same, from the trips list, where there is no trip to change: a whole
 * trip made from nothing, with the bookings and plans a real request brings,
 * a month and a half from `today` so it lands among the upcoming ones.
 */
export function emulatedNewTrip(today: string): TravelChangeSetInput {
  const start = shiftDay(today, 45);
  const day = (n: number): string => shiftDay(start, n);
  const ref = "emulated";
  const items: Extract<Change, { op: "add_item" }>["item"][] = [
    { title: "SJO → LIS", category: "flight", scheduledOn: day(0), endsOn: day(5), fromCode: "SJO", toCode: "LIS", roundTrip: true, price: "980.00", priceUnit: "per_person" },
    { title: "Hotel Bairro Alto", category: "lodging", scheduledOn: day(0), endsOn: day(5), price: "210.00", priceUnit: "per_night" },
    { title: "Tram 28 and the Alfama on foot", category: "activity", scheduledOn: day(1) },
    { title: "Dinner at Time Out Market", category: "food", scheduledOn: day(1), price: "60.00", priceMax: "90.00", priceUnit: "total" },
    { title: "Train to Sintra", category: "transport", scheduledOn: day(2), fromCode: "Lisbon", toCode: "Sintra", price: "12.00", priceUnit: "per_person" },
    { title: "Pena Palace", category: "activity", scheduledOn: day(2), price: "20.00", priceUnit: "per_person" },
    { title: "Pastéis de Belém", category: "food", scheduledOn: day(3) },
    { title: "Sunset on the Tagus", category: "activity", scheduledOn: day(4), price: "45.00", priceUnit: "per_person" },
  ];
  return {
    summary: `Lisbon (emulated), ${items.length} plans`,
    changes: [
      {
        op: "create_trip",
        ref,
        trip: {
          title: "Lisbon (emulated)",
          destination: "Lisbon, Portugal",
          description: "Made by the dev drawer to test how the assistant creates a trip.",
          startDate: start,
          endDate: day(5),
        },
      },
      ...items.map((item): Change => ({ op: "add_item", tripRef: ref, item })),
    ],
  };
}
