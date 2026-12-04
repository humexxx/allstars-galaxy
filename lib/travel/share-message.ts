import { formatTripMoney } from "./format";
import { itemCost, nightsBetween, tripCost } from "./pricing";
import { itemConcerns, splitTrip } from "./split";
import type { TripItemCategory, TripWithRelations } from "@/types/travel";

export type MessageLanguage = "en" | "es";

export type TripMessageOptions = {
  /** The traveller the message is for; null is the whole trip. */
  memberId: string | null;
  language: MessageLanguage;
  /** Off for a plan with no money in it. */
  prices: boolean;
  /** A share link to close the message with. */
  link?: string | null;
};

type MessageTrip = Pick<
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
    nights: (n: number) => (n === 1 ? "1 night" : `${n} nights`),
    days: (n: number) => (n === 1 ? "1 day" : `${n} days`),
    estimate: "estimate",
    noDate: "No date yet",
    total: "Trip total",
    yourPart: (name: string) => `${name}'s part`,
    paid: "Paid so far",
    left: "Still to go",
    upTo: (v: string) => `up to ${v}`,
    settled: "All paid",
    each: "Per traveller",
    paidShort: "paid",
    leftShort: "to go",
    seePlan: "The full plan",
    roundTrip: "round trip",
  },
  es: {
    nights: (n: number) => (n === 1 ? "1 noche" : `${n} noches`),
    days: (n: number) => (n === 1 ? "1 día" : `${n} días`),
    estimate: "estimado",
    noDate: "Sin fecha aún",
    total: "Total del viaje",
    yourPart: (name: string) => `Parte de ${name}`,
    paid: "Aportado",
    left: "Falta",
    upTo: (v: string) => `hasta ${v}`,
    settled: "Todo pagado",
    each: "Por persona",
    paidShort: "aportado",
    leftShort: "falta",
    seePlan: "El plan completo",
    roundTrip: "ida y vuelta",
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

/** "$450", or "≈ $120 – $150 (estimate)" for a price that is still a range. */
function money(low: number, high: number, currency: string, language: MessageLanguage): string {
  if (high <= low) return formatTripMoney(low, currency);
  return `≈ ${formatTripMoney(low, currency)} – ${formatTripMoney(high, currency)} (${WORDS[language].estimate})`;
}

function itemEmoji(category: TripItemCategory, title: string): string {
  if (category === "activity") {
    for (const [pattern, emoji] of ACTIVITY_EMOJI) if (pattern.test(title)) return emoji;
  }
  return CATEGORY_EMOJI[category];
}

/**
 * A trip as a text message: one line a booking, each opened by an emoji for
 * what it is, with its days and its price — a range marked as an estimate —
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

  const shares = splitTrip(
    trip.items.map((i) => ({
      id: i.id,
      title: i.title,
      price: i.price,
      priceMax: i.priceMax,
      priceUnit: i.priceUnit,
      scheduledOn: i.scheduledOn,
      endsOn: i.endsOn,
      payerIds: i.payerIds,
      attendeeIds: i.attendeeIds,
      discounts: i.discounts,
    })),
    trip.members.map((m) => ({ id: m.id, name: m.name, sharePercent: m.sharePercent, discountPercent: m.discountPercent }))
  );
  const paidBy = new Map<string, number>();
  for (const c of trip.contributions) paidBy.set(c.memberId, (paidBy.get(c.memberId) ?? 0) + parseFloat(c.amount));
  const own = member ? shares.find((s) => s.memberId === member.id) : undefined;
  const ownLines = new Map((own?.lines ?? []).map((l) => [l.itemId, l]));

  const lines: string[] = [];
  const days = trip.endDate ? nightsBetween(trip.startDate, trip.endDate) + 1 : 1;
  lines.push(`🌍 ${trip.title}`);
  lines.push(`📅 ${messageDays(trip.startDate, trip.endDate, language, true)}${trip.endDate && trip.endDate > trip.startDate ? ` · ${words.days(days)}` : ""}`);
  if (trip.destination?.trim()) lines.push(`📍 ${trip.destination.trim()}`);
  if (member) lines.push(`👤 ${member.name}`);

  // What the traveller is on; everything for the whole trip.
  const items = trip.items
    .filter((i) => !member || itemConcerns(i.attendeeIds, member.id) || ownLines.has(i.id))
    .slice()
    .sort((a, b) => (a.scheduledOn ?? "9999").localeCompare(b.scheduledOn ?? "9999") || a.sortOrder - b.sortOrder);
  if (items.length > 0) lines.push("");
  for (const item of items) {
    const parts = [`${itemEmoji(item.category, item.title)} ${item.title}`];
    if (item.scheduledOn) {
      const spans = item.endsOn && item.endsOn > item.scheduledOn;
      let when = messageDays(item.scheduledOn, spans ? item.endsOn : null, language);
      if (spans && (item.category === "lodging" || item.category === "cruise")) {
        when += ` (${words.nights(nightsBetween(item.scheduledOn, item.endsOn))})`;
      }
      if (item.category === "flight" && item.roundTrip) when += ` (${words.roundTrip})`;
      parts.push(when);
    } else {
      parts.push(words.noDate);
    }
    if (prices && item.price !== null) {
      const line = ownLines.get(item.id);
      const cost = member ? (line ? { low: line.low, high: line.high } : null) : itemCost(item, partySize);
      if (cost && cost.high > 0) parts.push(money(cost.low, cost.high, trip.currency, language));
    }
    lines.push(parts.join(" · "));
  }

  if (prices) {
    const balance = (owedLow: number, owedHigh: number, paid: number): string => {
      const left = Math.max(0, owedLow - paid);
      const most = Math.max(0, owedHigh - paid);
      if (most <= 0) return `✅ ${words.settled}`;
      const more = most > left ? ` (${words.upTo(formatTripMoney(most, trip.currency))})` : "";
      return `⏳ ${words.left}: ${formatTripMoney(left, trip.currency)}${more}`;
    };
    // With nobody on the trip there is no split to add up: the items' own costs are the total.
    const everyone =
      shares.length > 0
        ? shares.reduce((sum, s) => ({ low: sum.low + s.owedLow, high: sum.high + s.owedHigh }), { low: 0, high: 0 })
        : tripCost(trip.items, partySize);
    if (member && own && own.owedHigh > 0) {
      const paid = paidBy.get(member.id) ?? 0;
      lines.push("");
      lines.push(`💰 ${words.yourPart(member.name)}: ${money(own.owedLow, own.owedHigh, trip.currency, language)}`);
      lines.push(`💵 ${words.paid}: ${formatTripMoney(paid, trip.currency)}`);
      lines.push(balance(own.owedLow, own.owedHigh, paid));
    } else if (!member && everyone.high > 0) {
      const paid = [...paidBy.values()].reduce((a, b) => a + b, 0);
      lines.push("");
      lines.push(`💰 ${words.total}: ${money(everyone.low, everyone.high, trip.currency, language)}`);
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
            `• ${share.name}: ${money(share.owedLow, share.owedHigh, trip.currency, language)} · ${formatTripMoney(his, trip.currency)} ${words.paidShort} · ${formatTripMoney(left, trip.currency)} ${words.leftShort}`
          );
        }
      }
    }
  }

  if (options.link) {
    lines.push("");
    lines.push(`🔗 ${words.seePlan}: ${options.link}`);
  }
  return lines.join("\n");
}
