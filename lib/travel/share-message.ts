import { currencyOf, isForeign, paidAmount } from "./currency";
import { formatTripMoney } from "./format";
import { itemCost, nightsBetween, tripCost } from "./pricing";
import { itemConcerns, splitTrip } from "./split";
import type { TripItemCategory, TripMessageSnapshotItem, TripWithRelations } from "@/types/travel";

export type MessageLanguage = "en" | "es";

export type TripMessageOptions = {
  /** The traveller the message is for; null is the whole trip. */
  memberId: string | null;
  language: MessageLanguage;
  /** Off for a plan with no money in it. */
  prices: boolean;
  /** A share link to close the message with. */
  link?: string | null;
  /** Off where the traveller is already named above the trip: in a message of several. */
  named?: boolean;
  /** Off where the money is added up once for several trips: the items keep their prices, the trip has no total of its own. */
  close?: boolean;
  /** Each payment on its own line after the money: its day, amount and note. */
  payments?: boolean;
  /** What the same reader was last sent: the message then opens with what changed since. */
  since?: { day: string; items: TripMessageSnapshotItem[] } | null;
};

export type MessageTrip = Pick<
  TripWithRelations,
  "title" | "destination" | "startDate" | "endDate" | "currency" | "items" | "members" | "contributions"
>;

const CATEGORY_EMOJI: Record<TripItemCategory, string> = {
  lodging: "🏨",
  flight: "✈️",
  cruise: "🚢",
  transport: "🚗",
  food: "🍽️",
  activity: "🎟️",
  shopping: "🛍️",
  other: "📌",
};

/** What an activity is, when its title says: a ticket stub says less than a snowboard. */
const ACTIVITY_EMOJI: [RegExp, string][] = [
  [/snowboard/i, "🏂"],
  [/\bski|esqu[ií]/i, "⛷️"],
  [/surf/i, "🏄"],
  [/snorkel|div(e|ing)|buceo/i, "🤿"],
  [/beach|playa/i, "🏖️"],
  [/hik(e|ing)|trek|caminata|sendero/i, "🥾"],
  [/museum|museo/i, "🏛️"],
  [/concert|festival|tomorrowland|concierto/i, "🎶"],
  [/park|parque|studios|disney|gardens/i, "🎢"],
  [/tour|excursi[oó]n/i, "🧭"],
  [/spa|massage|masaje/i, "💆"],
  [/game|match|partido|stadium|estadio/i, "🏟️"],
];

const WORDS = {
  en: {
    days: (n: number) => (n === 1 ? "1 day" : `${n} days`),
    noDate: "No date yet",
    total: "Trip total",
    yourPart: (name: string) => `${name}'s part`,
    paid: "Paid so far",
    left: "Still to go",
    upTo: (v: string) => `up to ${v}`,
    settled: "All paid",
    each: "Per traveller",
    payments: "Payments",
    paidShort: "paid",
    leftShort: "to go",
    seePlan: "The full plan",
    roundTrip: "round trip",
    maybe: "maybe",
    trips: (n: number, name: string | null) => (name ? `${n} trips for ${name}` : `${n} trips`),
    together: (n: number) => (n === 2 ? "Both trips" : `All ${n} trips`),
    seeAll: "All the plans",
    allTotal: "Total",
    changesSince: (day: string) => `Changes since ${day}`,
    added: "New",
    removed: "Removed",
    booked: "booked",
    priceConfirmed: (v: string) => `price confirmed at ${v}`,
    priceNow: (v: string) => `now ${v}`,
    priceWas: (before: string, now: string) => `${before} → ${now}`,
    noPrice: "no price yet",
    movedTo: (when: string) => `now ${when}`,
  },
  es: {
    days: (n: number) => (n === 1 ? "1 día" : `${n} días`),
    noDate: "Sin fecha aún",
    total: "Total del viaje",
    yourPart: (name: string) => `Parte de ${name}`,
    paid: "Aportado",
    left: "Falta",
    upTo: (v: string) => `hasta ${v}`,
    settled: "Todo pagado",
    each: "Por persona",
    payments: "Aportes",
    paidShort: "aportado",
    leftShort: "falta",
    seePlan: "El plan completo",
    roundTrip: "ida y vuelta",
    maybe: "en veremos",
    trips: (n: number, name: string | null) => (name ? `${n} viajes para ${name}` : `${n} viajes`),
    together: (n: number) => (n === 2 ? "Los 2 viajes" : `Los ${n} viajes`),
    seeAll: "Todos los planes",
    allTotal: "Total",
    changesSince: (day: string) => `Cambios desde el ${day}`,
    added: "Nuevo",
    removed: "Se quitó",
    booked: "reservado",
    priceConfirmed: (v: string) => `precio confirmado en ${v}`,
    priceNow: (v: string) => `ahora ${v}`,
    priceWas: (before: string, now: string) => `${before} → ${now}`,
    noPrice: "sin precio aún",
    movedTo: (when: string) => `ahora ${when}`,
  },
} as const;

const LOCALE = { en: "en-US", es: "es" } as const;

const dayParts = (day: string, language: MessageLanguage): { d: number; m: string; y: number } => {
  const date = new Date(`${day}T00:00:00Z`);
  const m = new Intl.DateTimeFormat(LOCALE[language], { month: "short", timeZone: "UTC" }).format(date).replace(".", "");
  return { d: date.getUTCDate(), m, y: date.getUTCFullYear() };
};

/** "Jan 12 – 16" or "12 – 16 ene": a calendar day reads the same wherever the message is opened. */
export function messageDays(start: string, end: string | null, language: MessageLanguage, year = false): string {
  const a = dayParts(start, language);
  const b = end && end > start ? dayParts(end, language) : null;
  const one = (p: { d: number; m: string }): string => (language === "es" ? `${p.d} ${p.m}` : `${p.m} ${p.d}`);
  const tail = year ? (language === "es" ? ` ${(b ?? a).y}` : `, ${(b ?? a).y}`) : "";
  if (!b) return `${one(a)}${tail}`;
  if (a.m === b.m && a.y === b.y) return language === "es" ? `${a.d} – ${b.d} ${a.m}${tail}` : `${a.m} ${a.d} – ${b.d}${tail}`;
  return `${one(a)} – ${one(b)}${tail}`;
}

/** "$450", or "≈ $120 – $150" for a price that is still a range: the range says it is an estimate. */
function money(low: number, high: number, currency: string): string {
  if (high <= low) return formatTripMoney(low, currency);
  return `≈ ${formatTripMoney(low, currency)} – ${formatTripMoney(high, currency)}`;
}

function itemEmoji(category: TripItemCategory, title: string): string {
  if (category === "activity") {
    for (const [pattern, emoji] of ACTIVITY_EMOJI) if (pattern.test(title)) return emoji;
  }
  return CATEGORY_EMOJI[category];
}

/** The trip's split and what each traveller has handed over: every figure in a message comes from here. */
function moneyOf(trip: MessageTrip): { shares: ReturnType<typeof splitTrip>; paidBy: Map<string, number> } {
  const shares = splitTrip(
    trip.items.map((i) => ({
      id: i.id,
      title: i.title,
      price: i.price,
      priceMax: i.priceMax,
      priceUnit: i.priceUnit,
      currency: i.currency,
      exchangeRate: i.exchangeRate,
      tentative: i.tentative,
      scheduledOn: i.scheduledOn,
      endsOn: i.endsOn,
      payerIds: i.payerIds,
      attendeeIds: i.attendeeIds,
      discounts: i.discounts,
    })),
    trip.members.map((m) => ({ id: m.id, name: m.name, sharePercent: m.sharePercent, discountPercent: m.discountPercent }))
  );
  const paidBy = new Map<string, number>();
  for (const c of trip.contributions) paidBy.set(c.memberId, (paidBy.get(c.memberId) ?? 0) + paidAmount(c));
  return { shares, paidBy };
}

export type TripBill = { low: number; high: number; paid: number };

/**
 * What a trip comes to for whoever the message is for: a traveller's part and
 * what they have paid, or the trip whole. Null when there is no figure — the
 * same test the message's own close uses, so the two never disagree.
 */
export function tripBill(trip: MessageTrip, memberId: string | null): TripBill | null {
  const { shares, paidBy } = moneyOf(trip);
  const member = trip.members.find((m) => m.id === memberId) ?? null;
  if (member) {
    const own = shares.find((s) => s.memberId === member.id);
    return own && own.owedHigh > 0 ? { low: own.owedLow, high: own.owedHigh, paid: paidBy.get(member.id) ?? 0 } : null;
  }
  const everyone =
    shares.length > 0
      ? shares.reduce((sum, s) => ({ low: sum.low + s.owedLow, high: sum.high + s.owedHigh }), { low: 0, high: 0 })
      : tripCost(trip.items, Math.max(1, trip.members.length));
  if (everyone.high <= 0) return null;
  return { ...everyone, paid: [...paidBy.values()].reduce((a, b) => a + b, 0) };
}

/**
 * The payments behind a message's "paid so far", oldest first and undated
 * last. Empty where the trip has no bill, since its message then has no paid
 * figure for them to add up to.
 */
export function messagePayments(trip: MessageTrip, memberId: string | null): MessageTrip["contributions"] {
  if (tripBill(trip, memberId) === null) return [];
  const member = trip.members.find((m) => m.id === memberId) ?? null;
  return trip.contributions
    .filter((c) => paidAmount(c) > 0 && (!member || c.memberId === member.id))
    .reverse()
    .sort((a, b) => (a.paidOn ?? "9999").localeCompare(b.paidOn ?? "9999"));
}

/** "• Dec 5 · $600 (€500) · Hotel deposit", with who paid when the message is for everyone. */
function paymentLines(trip: MessageTrip, memberId: string | null, language: MessageLanguage, year: boolean): string[] {
  const names = new Map(trip.members.map((m) => [m.id, m.name]));
  const named = !names.has(memberId ?? "") && names.size > 1;
  return messagePayments(trip, memberId).map((c) => {
    const amount = formatTripMoney(paidAmount(c), trip.currency);
    const parts = [
      c.paidOn ? messageDays(c.paidOn, null, language, year) : null,
      named ? names.get(c.memberId) : null,
      isForeign(c, trip.currency) ? `${amount} (${formatTripMoney(Number(c.amount), currencyOf(c, trip.currency))})` : amount,
      c.note?.trim().replace(/\s+/g, " "),
    ];
    return `• ${parts.filter(Boolean).join(" · ")}`;
  });
}

/** Payments made across a new year say which year each was in. */
function spansYears(payments: MessageTrip["contributions"]): boolean {
  return new Set(payments.flatMap((c) => (c.paidOn ? [c.paidOn.slice(0, 4)] : []))).size > 1;
}

/** "⏳ Still to go: $300 (up to $360)", or the tick when nothing is. */
function balanceLine(bill: TripBill, currency: string, language: MessageLanguage): string {
  const words = WORDS[language];
  const left = Math.max(0, bill.low - bill.paid);
  const most = Math.max(0, bill.high - bill.paid);
  if (most <= 0) return `✅ ${words.settled}`;
  const more = most > left ? ` (${words.upTo(formatTripMoney(most, currency))})` : "";
  return `⏳ ${words.left}: ${formatTripMoney(left, currency)}${more}`;
}

type MessageItem = { item: MessageTrip["items"][number]; cost: { low: number; high: number } | null };

/** What the reader is on, in the order it happens, each with what it costs THEM: a message's lines and its record come from here. */
function messageItems(trip: MessageTrip, memberId: string | null): MessageItem[] {
  const member = trip.members.find((m) => m.id === memberId) ?? null;
  const partySize = Math.max(1, trip.members.length);
  const own = member ? moneyOf(trip).shares.find((s) => s.memberId === member.id) : undefined;
  const ownLines = new Map((own?.lines ?? []).map((l) => [l.itemId, l]));
  return trip.items
    .filter((i) => !member || itemConcerns(i.attendeeIds, member.id) || ownLines.has(i.id))
    .slice()
    .sort((a, b) => (a.scheduledOn ?? "9999").localeCompare(b.scheduledOn ?? "9999") || a.sortOrder - b.sortOrder)
    .map((item) => {
      if (item.price === null) return { item, cost: null };
      const line = ownLines.get(item.id);
      const cost = member ? (line ? { low: line.low, high: line.high } : null) : itemCost(item, partySize);
      return { item, cost: cost && cost.high > 0 ? { low: cost.low, high: cost.high } : null };
    });
}

function itemWhen(item: Pick<TripMessageSnapshotItem, "scheduledOn" | "endsOn">, language: MessageLanguage): string {
  if (!item.scheduledOn) return WORDS[language].noDate;
  return messageDays(item.scheduledOn, item.endsOn && item.endsOn > item.scheduledOn ? item.endsOn : null, language);
}

/**
 * What a message says about each thing, kept when it is copied: the next one
 * is read against it. Figures are the reader's own, so a change in somebody
 * else's part is not news to them.
 */
export function messageSnapshot(trip: MessageTrip, memberId: string | null): TripMessageSnapshotItem[] {
  return messageItems(trip, memberId).map(({ item, cost }) => ({
    id: item.id,
    title: item.title,
    category: item.category,
    scheduledOn: item.scheduledOn,
    endsOn: item.endsOn,
    low: cost?.low ?? null,
    high: cost?.high ?? null,
    booked: Boolean(item.link?.trim()),
  }));
}

const cents = (value: number | null): number | null => (value === null ? null : Math.round(value * 100));

/**
 * What changed for the reader since the message they were last sent, a line a
 * thing: what was added or taken out, what got booked (it has its booking link
 * now), a price that stopped being a range, a price or a date that moved.
 */
export function messageChanges(
  before: TripMessageSnapshotItem[],
  trip: MessageTrip,
  options: Pick<TripMessageOptions, "memberId" | "language" | "prices">
): string[] {
  const { language, prices } = options;
  const words = WORDS[language];
  const now = messageSnapshot(trip, options.memberId);
  const was = new Map(before.map((entry) => [entry.id, entry]));
  const kept = new Set(now.map((entry) => entry.id));
  const figure = (entry: Pick<TripMessageSnapshotItem, "low" | "high">): string =>
    entry.low === null || entry.high === null ? words.noPrice : money(entry.low, entry.high, trip.currency);

  const lines: string[] = [];
  for (const entry of now) {
    const name = entry.title;
    const old = was.get(entry.id);
    if (!old) {
      const parts = [`🆕 ${words.added}: ${name}`, itemWhen(entry, language)];
      if (prices && entry.high !== null) parts.push(figure(entry));
      lines.push(parts.join(" · "));
      continue;
    }
    const notes: string[] = [];
    const booked = entry.booked && !old.booked;
    if (booked) notes.push(words.booked);
    if (prices && (cents(old.low) !== cents(entry.low) || cents(old.high) !== cents(entry.high))) {
      const wasRange = old.low !== null && old.high !== null && old.high > old.low;
      const firm = entry.low !== null && entry.high !== null && entry.high <= entry.low;
      if (wasRange && firm) notes.push(words.priceConfirmed(figure(entry)));
      else if (old.high === null) notes.push(words.priceNow(figure(entry)));
      else notes.push(words.priceWas(figure(old), figure(entry)));
    }
    if (old.scheduledOn !== entry.scheduledOn || (old.endsOn ?? null) !== (entry.endsOn ?? null)) {
      notes.push(words.movedTo(itemWhen(entry, language)));
    }
    if (notes.length === 0) continue;
    const settled = booked || notes.some((note) => note === words.priceConfirmed(figure(entry)));
    lines.push(`${settled ? "✅" : "✏️"} ${name}: ${notes.join(" · ")}`);
  }
  for (const old of before) {
    if (!kept.has(old.id)) lines.push(`❌ ${words.removed}: ${old.title}`);
  }
  return lines;
}

/**
 * A trip as a text message: one line a booking, each opened by an emoji for
 * what it is, with its days and its price, a range for one still estimated,
 * and the money at the end. For one traveller the prices are their part of
 * each thing and the close is what they have paid and what is left; for the
 * whole trip it is the total and each traveller's balance.
 *
 * Plain text on purpose: no markup an SMS would print as asterisks.
 */
export function tripMessage(trip: MessageTrip, options: TripMessageOptions): string {
  const { language, prices } = options;
  const words = WORDS[language];
  const member = trip.members.find((m) => m.id === options.memberId) ?? null;
  const partySize = Math.max(1, trip.members.length);

  const { shares, paidBy } = moneyOf(trip);
  const own = member ? shares.find((s) => s.memberId === member.id) : undefined;

  const lines: string[] = [];
  const days = trip.endDate ? nightsBetween(trip.startDate, trip.endDate) + 1 : 1;
  lines.push(`🌍 ${trip.title}`);
  lines.push(`📅 ${messageDays(trip.startDate, trip.endDate, language, true)}${trip.endDate && trip.endDate > trip.startDate ? ` · ${words.days(days)}` : ""}`);
  if (trip.destination?.trim()) lines.push(`📍 ${trip.destination.trim()}`);
  if (member && options.named !== false) lines.push(`👤 ${member.name}`);

  if (options.since) {
    const changed = messageChanges(options.since.items, trip, options);
    if (changed.length > 0) {
      lines.push("");
      lines.push(`🔔 ${words.changesSince(messageDays(options.since.day, null, language))}`);
      lines.push(...changed);
    }
  }

  const items = messageItems(trip, options.memberId);
  if (items.length > 0) lines.push("");
  for (const { item, cost } of items) {
    const parts = [`${itemEmoji(item.category, item.title)} ${item.title}`];
    let when = itemWhen(item, language);
    if (item.scheduledOn && item.category === "flight" && item.roundTrip) when += ` (${words.roundTrip})`;
    parts.push(when);
    if (item.tentative) parts.push(words.maybe);
    if (prices && cost) parts.push(money(cost.low, cost.high, trip.currency));
    lines.push(parts.join(" · "));
  }

  if (prices && options.close !== false) {
    const balance = (low: number, high: number, paid: number): string =>
      balanceLine({ low, high, paid }, trip.currency, language);
    // With nobody on the trip there is no split to add up: the items' own costs are the total.
    const everyone =
      shares.length > 0
        ? shares.reduce((sum, s) => ({ low: sum.low + s.owedLow, high: sum.high + s.owedHigh }), { low: 0, high: 0 })
        : tripCost(trip.items, partySize);
    if (member && own && own.owedHigh > 0) {
      const paid = paidBy.get(member.id) ?? 0;
      lines.push("");
      lines.push(`💰 ${words.yourPart(member.name)}: ${money(own.owedLow, own.owedHigh, trip.currency)}`);
      lines.push(`💵 ${words.paid}: ${formatTripMoney(paid, trip.currency)}`);
      lines.push(balance(own.owedLow, own.owedHigh, paid));
    } else if (!member && everyone.high > 0) {
      const paid = [...paidBy.values()].reduce((a, b) => a + b, 0);
      lines.push("");
      lines.push(`💰 ${words.total}: ${money(everyone.low, everyone.high, trip.currency)}`);
      // Payments belong to travellers: with nobody on the trip there is no balance to keep.
      if (shares.length > 0) {
        lines.push(`💵 ${words.paid}: ${formatTripMoney(paid, trip.currency)}`);
        lines.push(balance(everyone.low, everyone.high, paid));
      }
      if (shares.length > 1) {
        lines.push("");
        lines.push(`👥 ${words.each}`);
        for (const share of shares) {
          const his = paidBy.get(share.memberId) ?? 0;
          const left = Math.max(0, share.owedLow - his);
          lines.push(
            `• ${share.name}: ${money(share.owedLow, share.owedHigh, trip.currency)} · ${formatTripMoney(his, trip.currency)} ${words.paidShort} · ${formatTripMoney(left, trip.currency)} ${words.leftShort}`
          );
        }
      }
    }
    if (options.payments) {
      const payments = messagePayments(trip, options.memberId);
      if (payments.length > 0) {
        lines.push("", `🧾 ${words.payments}`);
        lines.push(...paymentLines(trip, options.memberId, language, spansYears(payments)));
      }
    }
  }

  if (options.link) {
    lines.push("");
    lines.push(`🔗 ${words.seePlan}: ${options.link}`);
  }
  return lines.join("\n");
}

export type TripsMessageOptions = {
  /** Who the message is for: their name, and who they are on each trip. Null is every trip whole. */
  person: { name: string; memberIds: Record<string, string> } | null;
  language: MessageLanguage;
  prices: boolean;
  /** Each trip's own total above the one for all of them. Off by default: one total reads better than three. */
  subtotals?: boolean;
  /** Each payment on its own line: under its trip's subtotal, else after the one total, trip by trip. */
  payments?: boolean;
  link?: string | null;
};

const DIVIDER = "➖➖➖";

type TripsTrip = MessageTrip & { id: string };

/**
 * What several trips come to together, when that is one figure: in one
 * currency, and with a figure on more than one of them — a total of a single
 * trip's would only repeat it. Null otherwise, and then each trip keeps its own.
 */
export function tripsBill(trips: TripsTrip[], person: TripsMessageOptions["person"]): (TripBill & { currency: string }) | null {
  const currencies = new Set(trips.map((trip) => trip.currency));
  if (currencies.size !== 1) return null;
  const bills = trips.map((trip) => tripBill(trip, person?.memberIds[trip.id] ?? null)).filter((bill) => bill !== null);
  if (bills.length < 2) return null;
  const all = bills.reduce((sum, b) => ({ low: sum.low + b.low, high: sum.high + b.high, paid: sum.paid + b.paid }));
  return { ...all, currency: trips[0].currency };
}

/**
 * Several trips as one text: who it is for, each trip's bookings with their
 * prices, and one total at the end — paid and left — for all of them. Each
 * trip's own total is there only when asked for, or when there is no single
 * figure to give (two currencies). One link at the end opens all of them.
 */
export function tripsMessage(trips: TripsTrip[], options: TripsMessageOptions): string {
  const { person, language, prices } = options;
  const words = WORDS[language];
  const all = prices ? tripsBill(trips, person) : null;
  const close = options.subtotals === true || all === null;

  const blocks = trips.map((trip) =>
    tripMessage(trip, { memberId: person?.memberIds[trip.id] ?? null, language, prices, named: false, close, payments: options.payments })
  );
  const lines = [`🧳 ${words.trips(trips.length, person?.name ?? null)}`, "", blocks.join(`\n\n${DIVIDER}\n\n`)];

  if (all) {
    // With nobody on a trip there are no payments to hold its total against.
    const tracked = person !== null || trips.every((trip) => trip.members.length > 0);
    lines.push("", DIVIDER, "");
    lines.push(`🧮 ${words.together(trips.length)}`);
    lines.push(`💰 ${person ? words.yourPart(person.name) : words.allTotal}: ${money(all.low, all.high, all.currency)}`);
    if (tracked) {
      lines.push(`💵 ${words.paid}: ${formatTripMoney(all.paid, all.currency)}`);
      lines.push(balanceLine(all, all.currency, language));
    }
    if (options.payments && !close) {
      const paid = trips
        .map((trip) => {
          const memberId = person?.memberIds[trip.id] ?? null;
          return { trip, memberId, payments: messagePayments(trip, memberId) };
        })
        .filter((entry) => entry.payments.length > 0);
      const year = spansYears(paid.flatMap((entry) => entry.payments));
      if (paid.length > 0) lines.push("", `🧾 ${words.payments}`);
      for (const { trip, memberId, payments } of paid) {
        const sum = payments.reduce((total, c) => total + paidAmount(c), 0);
        lines.push(`🌍 ${trip.title}: ${formatTripMoney(sum, trip.currency)}`);
        lines.push(...paymentLines(trip, memberId, language, year));
      }
    }
  }

  if (options.link) {
    lines.push("", `🔗 ${words.seeAll}: ${options.link}`);
  }
  return lines.join("\n");
}
