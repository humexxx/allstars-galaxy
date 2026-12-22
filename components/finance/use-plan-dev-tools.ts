"use client";

import { Camera, ClipboardCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { runDailySnapshotsAction } from "@/app/actions/dev-tools";
import { useRegisterDevTool } from "@/components/dev-tools/dev-tools-context";
import { runAction } from "@/lib/actions/run";

/**
 * The plan page's two dev-drawer helpers: force-open the confirmation dialog
 * (bypassing the date and dismiss gates, so the whole confirm-and-update flow
 * can be exercised on demand) and run the daily snapshot job without waiting
 * for the midnight cron (admin-gated server-side). Each is built once via
 * useState: useRegisterDevTool re-registers on identity change, which would
 * loop with an inline object.
 */
export function usePlanDevTools(openConfirmation: () => void): void {
  const [forceConfirmationTool] = useState(() => ({
    id: "finance:force-confirmation",
    kind: "action" as const,
    label: "Force confirmation dialog",
    description:
      "Open the monthly confirmation + balance-update dialog now, ignoring the confirmation day and the per-day dismiss.",
    section: "Finance",
    icon: ClipboardCheck,
    onRun: openConfirmation,
  }));
  useRegisterDevTool(forceConfirmationTool);

  const [runSnapshotsTool] = useState(() => ({
    id: "finance:run-daily-snapshots",
    kind: "action" as const,
    label: "Run daily snapshot now",
    description:
      "Trigger the daily finance + portfolio snapshot job (the midnight cron) on demand. Admin only.",
    section: "Finance",
    icon: Camera,
    onRun: async (): Promise<void> => {
      const res = await runAction(runDailySnapshotsAction(), { failure: "Failed to run the daily snapshots" });
      if (res.ok) toast.success(`Snapshots run — ${res.message ?? "done"}`);
    },
  }));
  useRegisterDevTool(runSnapshotsTool);
}
