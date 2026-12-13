import { createHash } from "node:crypto";

import { calendarText, type CalendarClock } from "@/lib/google/sheet-calendar";

/** One tab of a spreadsheet, as the cells read on screen. */
export type SheetTab = { title: string; rows: string[][] };
export type Spreadsheet = { title: string; tabs: SheetTab[] };

export class SheetReadError extends Error {}

/** The id out of a Google Sheets link, or the bare id itself. */
export function parseSpreadsheetId(input: string): string | null {
  const text = input.trim();
  const fromUrl = /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{20,})/.exec(text);
  if (fromUrl) return fromUrl[1];
  return /^[A-Za-z0-9_-]{20,}$/.test(text) ? text : null;
}

export function spreadsheetUrl(id: string): string {
  return `https://docs.google.com/spreadsheets/d/${id}/edit`;
}

/** A workbook with more tabs than this is not a personal budget; the rest is left unread. */
const MAX_TABS = 12;

async function sheetsGet(accessToken: string, path: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  });
  if (response.status === 404) throw new SheetReadError("That spreadsheet was not found");
  if (response.status === 403) {
    throw new SheetReadError("The connected Google account cannot open that spreadsheet");
  }
  if (!response.ok) throw new SheetReadError(`Google Sheets answered ${response.status}`);
  return response.json();
}

/** Every visible tab's cells, formatted as the user sees them. */
export async function readSpreadsheet(accessToken: string, id: string, signal?: AbortSignal): Promise<Spreadsheet> {
  const meta = (await sheetsGet(
    accessToken,
    `${id}?fields=properties.title,sheets.properties(title,sheetType,hidden)`,
    signal
  )) as {
    properties?: { title?: string };
    sheets?: { properties?: { title?: string; sheetType?: string; hidden?: boolean } }[];
  };
  const titles = (meta.sheets ?? [])
    .map((s) => s.properties)
    .filter((p) => p?.title && !p.hidden && (p.sheetType ?? "GRID") === "GRID")
    .map((p) => p!.title!)
    .slice(0, MAX_TABS);
  if (titles.length === 0) return { title: meta.properties?.title ?? "Spreadsheet", tabs: [] };

  const ranges = titles.map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'`)}`).join("&");
  const values = (await sheetsGet(
    accessToken,
    `${id}/values:batchGet?${ranges}&valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`,
    signal
  )) as { valueRanges?: { values?: unknown[][] }[] };

  return {
    title: meta.properties?.title ?? "Spreadsheet",
    tabs: titles.map((title, i) => ({
      title,
      rows: (values.valueRanges?.[i]?.values ?? []).map((row) => row.map((cell) => String(cell ?? ""))),
    })),
  };
}

/**
 * The content's fingerprint: a check compares it with the one the user last
 * settled, and only a different sheet is worth a model call. Trailing empty
 * cells and rows are dropped first — Google includes or omits them depending
 * on where the cursor last was.
 */
export function spreadsheetHash(sheet: Spreadsheet): string {
  const normal = sheet.tabs.map((tab) => [tab.title, trimRows(tab.rows)]);
  return createHash("sha256").update(JSON.stringify(normal)).digest("hex");
}

function trimRows(rows: string[][]): string[][] {
  const trimmed = rows.map((row) => {
    let end = row.length;
    while (end > 0 && row[end - 1].trim() === "") end -= 1;
    return row.slice(0, end);
  });
  let end = trimmed.length;
  while (end > 0 && trimmed[end - 1].length === 0) end -= 1;
  return trimmed.slice(0, end);
}

/** A cell that says something: not blank, and not a checkbox left unticked. */
const filled = (cell: string): boolean => cell.trim() !== "" && cell !== "FALSE";

/** What one model call is given of a sheet, in characters. */
const MAX_TEXT = 60_000;

/**
 * The sheet as text for the model: each tab under its name, a row per line,
 * cells tab-separated and prefixed with their row number. Given a clock, a tab
 * laid out as a calendar comes by column instead (`calendarText`).
 */
export function spreadsheetText(
  sheet: Spreadsheet,
  clock?: CalendarClock
): { text: string; truncated: boolean } {
  const parts = sheet.tabs.map((tab) => {
    const trimmed = trimRows(tab.rows);
    const rows = trimmed
      .map((row, i) => (row.some(filled) ? `${i + 1}\t${row.join("\t")}` : null))
      .filter((row): row is string => row !== null);
    return `## Tab: ${tab.title}\n${(clock && calendarText(trimmed, clock)) ?? rows.join("\n")}`;
  });
  const text = parts.join("\n\n");
  return text.length > MAX_TEXT
    ? { text: text.slice(0, MAX_TEXT), truncated: true }
    : { text, truncated: false };
}
