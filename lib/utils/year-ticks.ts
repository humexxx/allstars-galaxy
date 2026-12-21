/**
 * An axis tick formatter for dates (`YYYY-MM` or `YYYY-MM-DD`) that names the
 * year only where it changes: a value whose year differs from the data point
 * before it reads `withYear`, every other `short`. A range inside one year
 * shows no year at all, and "Dec 30" is no longer followed by a bare "Jan 2".
 *
 * It is told the chart's values in order and keeps no state between calls:
 * recharts measures labels in reverse order (the default `preserveEnd`
 * interval) before it draws them forward, and a formatter that remembered the
 * last year it saw got both passes wrong.
 */
export function yearMarkedTicks(
  short: (value: string) => string,
  withYear: (value: string) => string,
  values: readonly string[]
): (value: string) => string {
  const turns = new Set<string>();
  for (let i = 1; i < values.length; i++) {
    if (values[i].slice(0, 4) !== values[i - 1].slice(0, 4)) turns.add(values[i]);
  }
  return (value) => (turns.has(value) ? withYear(value) : short(value));
}
