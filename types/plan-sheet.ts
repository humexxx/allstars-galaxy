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
  /** The spreadsheet is chosen in Google's own picker, not by pasting its link. */
  picker: boolean;
};

/** The differences a check found, for the review dialog. */
export type PlanSheetReview = {
  planId: string;
  planName: string;
  sheetTitle: string | null;
  summary: string;
  lines: PlanChangeLine[];
};

/** Something in the sheet the comparison could not place, put to the user. */
export type PlanSheetQuestion = {
  question: string;
  /** Answers to pick from; the user can also write their own. */
  options: string[];
};

export type PlanSheetAnswer = { question: string; answer: string };

/** What a check answers. `questions` come only from a check the user is watching. */
export type PlanSheetCheck =
  | { status: "pending"; sheet: PlanSheetState; questions?: PlanSheetQuestion[] }
  | { status: "up-to-date"; sheet: PlanSheetState; questions?: PlanSheetQuestion[] }
  /** Another tab is already checking. */
  | { status: "busy"; sheet: PlanSheetState }
  | { status: "error"; sheet: PlanSheetState; message: string };

/** Where a running check is, as the server streams it to the wizard. */
export type PlanSheetStage =
  | { stage: "reading" }
  /** The sheet was read; `tabs` and `rows` say how much of it there is. */
  | { stage: "comparing"; tabs: number; rows: number };

/** One line of the check route's progress stream. */
export type PlanSheetCheckEvent = PlanSheetStage | { result: PlanSheetCheck } | { error: string };
