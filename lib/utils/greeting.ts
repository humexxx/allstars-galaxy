/**
 * "Good evening, Jason" for the part of the day it is where the reader is.
 * Night owls before 5am are still in their evening.
 */
export function greeting(timeZone: string, name: string | null, now: Date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
  const part = hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name}` : part;
}

/** The first word of a full name, or null when there is none. */
export function firstName(fullName: string | null | undefined): string | null {
  return fullName?.trim().split(/\s+/)[0] || null;
}
