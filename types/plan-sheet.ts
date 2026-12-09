import type { PlanChangeLine } from "./plans-assistant";

/** Where a plan's attached spreadsheet stands, for the settings card and the alert. */
export type PlanSheetState = {
  planId: string;
  planName: string;
  spreadsheetId: string;
  title: string | null;
  url: string;
  /** ISO instant of the last time the sheet was read. */
  lastCheckedAt: string | null;
  /** Differences waiting on the user. */
  pendingCount: number;
  lastError: string | null;
  /** No working Google link behind it: it cannot be read until the user connects again. */
  needsGoogle: boolean;
};

/** What the plan's settings need to draw the Google Sheet card. */
export type PlanSheetSetup = {
  /** The Google account linked, null when none is. */
  googleEmail: string | null;
  connected: boolean;
  sheet: PlanSheetState | null;
  /** False where the server has no Google sign-in yet: an admin sees what to set up. */
  configured: boolean;
};

/** The differences a check found, for the review dialog. */
export type PlanSheetReview = {
  planId: string;
  planName: string;
  sheetTitle: string | null;
  summary: string;
  lines: PlanChangeLine[];
};

/** What a check answers. */
export type PlanSheetCheck =
  | { status: "pending"; sheet: PlanSheetState }
  | { status: "up-to-date"; sheet: PlanSheetState }
  /** Another tab is already checking. */
  | { status: "busy"; sheet: PlanSheetState }
  | { status: "error"; sheet: PlanSheetState; message: string };
