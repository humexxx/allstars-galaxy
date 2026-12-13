const CRC = new Intl.NumberFormat("en-US", { style: "currency", currency: "CRC", currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 });

/** "₡7,700" — the shop's prices are whole colones. */
export function formatColones(amount: number): string {
  return CRC.format(amount);
}

/** "14:30" → "2:30 PM", the shop's local time as BEWE gives it. */
export function formatSlotHour(hour: string): string {
  const [h, m] = hour.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hour;
  const suffix = h >= 12 ? "PM" : "AM";
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Title case for the shop's ALL-CAPS service names: "CORTE Y BARBA" → "Corte y barba". */
export function prettyServiceName(name: string): string {
  const lower = name.toLocaleLowerCase("es");
  return lower.charAt(0).toLocaleUpperCase("es") + lower.slice(1);
}

/** The shop numbers its barbers and shouts their names: "1-CARLOS" → "Carlos". */
export function prettyBarberName(name: string): string {
  const bare = name.replace(/^\s*\d+\s*-\s*/, "").trim() || name.trim();
  return prettyServiceName(bare);
}
