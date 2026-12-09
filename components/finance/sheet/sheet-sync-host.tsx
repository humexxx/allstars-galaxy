import { canUseAssistant } from "@/lib/ai/assistant/access";
import { googleConfig } from "@/lib/google/oauth";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { listPlanSheets } from "@/lib/services/plan-sheet-service";

import { SheetSyncWatcher } from "./sheet-sync-watcher";

/**
 * Whether spreadsheet checks can run for whoever is looking: Google sign-in
 * and the Claude key are set up, the account may spend on the model, and it
 * is the owner looking — a sheet is read with its owner's Google account.
 */
export async function sheetSyncAvailable(): Promise<boolean> {
  if (!googleConfig()) return false;
  const ctx = await getEffectiveContext();
  return ctx !== null && !ctx.isImpersonating && (await canUseAssistant(ctx));
}

/** Mounts the background check where the user has a spreadsheet attached; nothing otherwise. */
export async function SheetSyncHost({ userId }: { userId: string }): Promise<React.ReactElement | null> {
  if (!(await sheetSyncAvailable())) return null;
  const sheets = await listPlanSheets(userId);
  return sheets.length > 0 ? <SheetSyncWatcher sheets={sheets} /> : null;
}
