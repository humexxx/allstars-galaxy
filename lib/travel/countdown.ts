import { daysBetween } from "./calendar";

export type TripCountdown = { figure: string; unit: string };

type Dated = { startDate: string; endDate: string | null };

/** Past this many days a count stops meaning anything and months take over. */
const DAYS_LIMIT = 99;

function count(days: number, suffix: string): TripCountdown {
  if (days <= DAYS_LIMIT) {
    return { figure: String(days), unit: `${days === 1 ? "day" : "days"} ${suffix}` };
  }
  const months = Math.round(days / 30);
  return { figure: String(months), unit: `months ${suffix}` };
}

/**
 * Where a trip stands on the reader's calendar, as a figure and its unit:
 * "35 / days to go", "Day 2 / of 5", "12 / days ago".
 */
export function tripCountdown(trip: Dated, today: string): TripCountdown {
  const lastDay = trip.endDate ?? trip.startDate;
  if (lastDay < today) return count(daysBetween(lastDay, today), "ago");
  if (trip.startDate > today) return count(daysBetween(today, trip.startDate), "to go");
  const total = daysBetween(trip.startDate, lastDay) + 1;
  if (total === 1) return { figure: "Today", unit: "day trip" };
  return { figure: `Day ${daysBetween(trip.startDate, today) + 1}`, unit: `of ${total}` };
}

/** "4 nights", "1 night", or "Day trip" when it ends the day it starts. */
export function tripNights(trip: Dated): string {
  const nights = daysBetween(trip.startDate, trip.endDate ?? trip.startDate);
  if (nights <= 0) return "Day trip";
  return `${nights} ${nights === 1 ? "night" : "nights"}`;
}
