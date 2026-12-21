/**
 * An axis tick formatter for dates (`YYYY-MM` or `YYYY-MM-DD`) that names the
 * year only where it changes: the first tick of each new year reads
 * `withYear`, every other tick `short`. A range inside one year shows no year
 * at all, and "Dec 30" is no longer followed by a bare "Jan 2".
 *
 * recharts calls a tick formatter in tick order, starting again at index 0 on
 * every pass, which is what the year it last saw is reset by.
 */
export function yearMarkedTicks(
  short: (value: string) => string,
  withYear: (value: string) => string
): (value: string, index: number) => string {
  let lastYear: string | null = null;
  return (value, index) => {
    if (index === 0) lastYear = null;
    const year = value.slice(0, 4);
    const turned = lastYear !== null && year !== lastYear;
    lastYear = year;
    return turned ? withYear(value) : short(value);
  };
}
