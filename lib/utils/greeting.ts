export const DAY_PARTS = ["Good morning", "Good afternoon", "Good evening"] as const;
export type DayPart = (typeof DAY_PARTS)[number];

const clock = (timeZone: string, now: Date, unit: "hour" | "minute"): number =>
  Number(new Intl.DateTimeFormat("en-US", { [unit]: "numeric", hourCycle: "h23", timeZone }).format(now));

/** The part of the day it is where the reader is. Night owls before 5am are still in their evening. */
export function dayPart(timeZone: string, now: Date = new Date()): DayPart {
  const hour = clock(timeZone, now, "hour");
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export function greetingFor(part: DayPart, name: string | null): string {
  return name ? `${part}, ${name}` : part;
}

/** "Good evening, Jason" for the part of the day it is where the reader is. */
export function greeting(timeZone: string, name: string | null, now: Date = new Date()): string {
  return greetingFor(dayPart(timeZone, now), name);
}

/**
 * How long until the reader's clock turns the hour. Read in their zone: some
 * sit half an hour off UTC, and their hour turns on UTC's half.
 */
export function msToNextHour(timeZone: string, now: Date = new Date()): number {
  const minute = clock(timeZone, now, "minute");
  return (60 - minute) * 60_000 - now.getUTCSeconds() * 1000 - now.getUTCMilliseconds();
}

/** The first word of a full name, or null when there is none. */
export function firstName(fullName: string | null | undefined): string | null {
  return fullName?.trim().split(/\s+/)[0] || null;
}
