/**
 * A tab laid out as a calendar (a row per month, a column per category) reads
 * badly row by row: what matters is how each column runs over time, and a
 * model asked to read eighty rows down twenty columns loses its place. This
 * turns such a tab into one line per column, as stretches of equal values.
 */

const MONTH_LOCALES = ["en", "es", "pt", "fr", "it", "de"];
/** The shortest run of consecutive months that makes a column a calendar's. */
const MIN_MONTHS = 12;
/** A column with more stretches than this changes almost every month: a computed figure. */
const MAX_STRETCHES = 24;
/** Up to this many stretches a column is simply listed. */
const EASY_STRETCHES = 6;
/** How far in from the left the month column is looked for. */
const LABEL_COLUMNS = 4;

const letters = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

const MONTH_NAMES: string[][] = Array.from({ length: 12 }, (_, month) =>
  MONTH_LOCALES.map((locale) =>
    letters(new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, month, 1))))
  )
);

type MonthLabel = { month: number; year: number | null };

/** "nov", "Sept.", "enero 2027", "Mar-27": the month it names, or null. */
export function parseMonthLabel(cell: string): MonthLabel | null {
  const match = /^\s*([^\d\s/-]{3,12})\.?[\s/-]*((?:19|20)?\d{2})?\s*$/.exec(cell);
  if (!match) return null;
  const name = letters(match[1]);
  if (name.length < 3) return null;
  const months = new Set<number>();
  MONTH_NAMES.forEach((names, month) => {
    if (names.some((full) => full.startsWith(name))) months.add(month);
  });
  if (months.size !== 1) return null;
  const digits = match[2];
  const year = digits === undefined ? null : digits.length === 2 ? 2000 + Number(digits) : Number(digits);
  return { month: [...months][0], year };
}

/**
 * What places a calendar in time: today, dated amounts known from elsewhere
 * (YYYY-MM-DD), and how many months ahead are worth reading.
 */
export type CalendarClock = {
  today: string;
  dated?: readonly { date: string; amount: number }[];
  monthsAhead?: number;
};

type Calendar = { column: number; first: number; last: number };

/** The longest run of consecutive months down one of the first columns. */
function findCalendar(rows: string[][]): Calendar | null {
  let best: Calendar | null = null;
  for (let column = 0; column < LABEL_COLUMNS; column++) {
    let start = -1;
    let previous: MonthLabel | null = null;
    for (let r = 0; r <= rows.length; r++) {
      const label = r < rows.length ? parseMonthLabel(rows[r][column] ?? "") : null;
      const follows = label !== null && previous !== null && label.month === (previous.month + 1) % 12;
      if (!follows) {
        const end = r - 1;
        if (start >= 0 && end - start + 1 >= MIN_MONTHS && (!best || end - start > best.last - best.first)) {
          best = { column, first: start, last: end };
        }
        start = label ? r : -1;
      }
      previous = label;
    }
  }
  return best;
}

/** "$1,500.00", "-7,536", "(120.50)": the number, or null. */
function amountOf(cell: string): number | null {
  const match = /^\(?-?\s*[^\d\s(-]{0,3}\s*-?([\d,]+(?:\.\d+)?)\)?$/.exec(cell.trim());
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(value) ? value : null;
}

/** Months since year 0, so two of them subtract. */
const monthNumber = (year: number, month: number): number => year * 12 + month;

/**
 * The month number of the calendar's first row. The sheet's own year when it
 * writes one; else the year that puts a dated amount known from elsewhere in
 * its own month; else the latest such month that is not after today.
 */
function firstMonth(rows: string[][], calendar: Calendar, clock: CalendarClock): number {
  const first = parseMonthLabel(rows[calendar.first][calendar.column]) as MonthLabel;
  if (first.year !== null) return monthNumber(first.year, first.month);

  const votes = new Map<number, number>();
  for (const { date, amount } of clock.dated ?? []) {
    if (amount <= 0) continue;
    const at = monthNumber(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1);
    const offsets: number[] = [];
    for (let r = calendar.first; r <= calendar.last; r++) {
      if (rows[r].some((cell) => amountOf(cell) === amount)) offsets.push(r - calendar.first);
    }
    // An amount all over the calendar places nothing.
    if (offsets.length === 0 || offsets.length > 3) continue;
    for (const offset of offsets) {
      const start = at - offset;
      if (((start % 12) + 12) % 12 === first.month) votes.set(start, (votes.get(start) ?? 0) + 1);
    }
  }
  const voted = [...votes.entries()].sort((x, y) => y[1] - x[1])[0];
  if (voted) return voted[0];

  const today = monthNumber(Number(clock.today.slice(0, 4)), Number(clock.today.slice(5, 7)) - 1);
  return today - ((((today - first.month) % 12) + 12) % 12);
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** The header over a column: its own, under the nearest group header to its left. */
function headerOf(rows: string[][], headerRows: number, column: number): string {
  const parts: string[] = [];
  for (let r = headerRows - 1; r >= 0 && parts.length < 2; r--) {
    const own = (rows[r][column] ?? "").trim();
    if (parts.length === 0) {
      if (own !== "") parts.push(own);
      continue;
    }
    for (let c = column; c >= 0; c--) {
      const group = (rows[r][c] ?? "").trim();
      if (group !== "") {
        parts.push(group);
        break;
      }
    }
  }
  return parts.reverse().join(" > ");
}

const row = (cells: string[], index: number): string | null =>
  cells.length > 0 ? `${index + 1}\t${cells.join("\t")}` : null;

/**
 * The tab as columns over time, from the current month on, or null when it is
 * not a calendar. Months already gone are left out: nothing in them can change
 * a plan.
 */
export function calendarText(rows: string[][], clock: CalendarClock): string | null {
  const calendar = findCalendar(rows);
  if (!calendar) return null;
  const labelColumn = calendar.column;
  const start = firstMonth(rows, calendar, clock);
  const today = monthNumber(Number(clock.today.slice(0, 4)), Number(clock.today.slice(5, 7)) - 1);
  const gone = today - start;
  // A calendar that ended before today, or has not begun, is shown whole.
  const first = gone > 0 && calendar.first + gone <= calendar.last ? calendar.first + gone : calendar.first;
  const last = Math.min(calendar.last, first + (clock.monthsAhead ?? Infinity) - 1);
  const labels = Array.from({ length: last - first + 1 }, (_, i) => {
    const at = start + (first - calendar.first) + i;
    return `${MONTH_SHORT[at % 12]} ${Math.floor(at / 12)}`;
  });
  const width = Math.max(...rows.slice(first, last + 1).map((cells) => cells.length));

  const columns: string[] = [];
  for (let c = 0; c < width; c++) {
    if (c === labelColumn) continue;
    const stretches: { value: string; from: number; to: number }[] = [];
    for (let r = first; r <= last; r++) {
      const value = (rows[r][c] ?? "").trim();
      const open = stretches[stretches.length - 1];
      if (open && open.value === value) open.to = r - first;
      else stretches.push({ value, from: r - first, to: r - first });
    }
    if (stretches.every((s) => s.value === "")) continue;
    const span = (s: { from: number; to: number }): string =>
      s.from === s.to ? labels[s.from] : `${labels[s.from]} to ${labels[s.to]}`;
    const shown = (value: string): string => value || "empty";
    const list = (some: typeof stretches): string => some.map((s) => `${shown(s.value)} ${span(s)}`).join(" · ");

    // A column that sits at one value and leaves it now and then reads best
    // as that value and its exceptions.
    const months = new Map<string, number>();
    for (const s of stretches) months.set(s.value, (months.get(s.value) ?? 0) + s.to - s.from + 1);
    const [usual, held] = [...months.entries()].sort((x, y) => y[1] - x[1])[0];
    const exceptions = stretches.filter((s) => s.value !== usual);

    let body: string;
    if (stretches.length <= EASY_STRETCHES) body = list(stretches);
    else if (held * 2 > labels.length && exceptions.length <= MAX_STRETCHES) {
      body = `${shown(usual)} every month, except ${list(exceptions)}`;
    } else if (stretches.length <= MAX_STRETCHES) body = list(stretches);
    else {
      body = `changes almost every month: ${list(stretches.slice(0, 3))} … ${list(stretches.slice(-1))}`;
    }
    columns.push(`[${columnName(c)}] ${headerOf(rows, calendar.first, c) || "(no header)"}: ${body}`);
  }

  const before = rows.slice(0, calendar.first).map(row);
  const after = rows.slice(calendar.last + 1).map((cells, i) => row(cells, calendar.last + 1 + i));
  const written = parseMonthLabel(rows[calendar.first][labelColumn])?.year != null;
  return [
    ...before,
    `Rows ${calendar.first + 1} to ${calendar.last + 1} are a calendar, one row per month. Given here: ${labels[0]} to ${labels[labels.length - 1]}${written ? "" : " (the sheet writes no year: these were worked out)"}; months before and after are left out. Each column is given as stretches of equal values:`,
    ...columns,
    ...after,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}
