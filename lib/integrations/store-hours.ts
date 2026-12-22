/** One stretch a store delivers on a weekday, in its own clock: "11:00" to "24:00". */
export type DeliveryHours = { day: string; opens: string; closes: string };

const CR = "America/Costa_Rica";
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function weekday(now: Date): number {
  const name = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: CR }).format(now).toLowerCase();
  return DAYS.indexOf(name);
}

/** The store's wall clock at `now`, "HH:MM" on a 24-hour clock. */
function clock(now: Date): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: CR }).format(now);
}

function hourLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const hour = h % 24;
  const suffix = hour < 12 ? "AM" : "PM";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return m ? `${twelve}:${String(m).padStart(2, "0")} ${suffix}` : `${twelve} ${suffix}`;
}

/**
 * When the store delivers today, "11 AM – 2 AM", or `null` when it does not.
 * Papa John's lists a night that runs past midnight as two stretches: one
 * to 24:00 and one from 00:00 on the next day, which is read as the same
 * night rather than as an opening at midnight.
 */
export function deliveryHoursToday(hours: DeliveryHours[], now: Date = new Date()): string | null {
  const today = DAYS[weekday(now)];
  const tomorrow = DAYS[(weekday(now) + 1) % 7];
  const own = hours.filter((h) => h.day === today).sort((a, b) => a.opens.localeCompare(b.opens));
  const evening = own.filter((h) => h.opens !== "00:00");
  const stretch = evening[evening.length - 1] ?? own[own.length - 1];
  if (!stretch) return null;
  const opens = (evening[0] ?? stretch).opens;
  let closes = stretch.closes;
  if (closes === "24:00") {
    const after = hours.find((h) => h.day === tomorrow && h.opens === "00:00");
    if (after) closes = after.closes;
  }
  return `${hourLabel(opens)} – ${hourLabel(closes)}`;
}

/**
 * What the store card says about delivery right now. After midnight, while
 * the night that began the evening before is still running, that night is the
 * one that matters ("Delivers until 2 AM"), not the day that has just begun.
 */
export function deliveryHoursLabel(hours: DeliveryHours[], now: Date = new Date()): string {
  const today = DAYS[weekday(now)];
  const yesterday = DAYS[(weekday(now) + 6) % 7];
  const night = hours.find((h) => h.day === today && h.opens === "00:00" && h.closes !== "24:00");
  const carriedOver = hours.some((h) => h.day === yesterday && h.closes === "24:00");
  if (night && carriedOver && clock(now) < night.closes) return `Delivers until ${hourLabel(night.closes)}`;
  const range = deliveryHoursToday(hours, now);
  return range ? `Delivers today ${range}` : "Not delivering today";
}
