import { Suspense, type ReactNode } from "react";

import { PlansAssistant } from "@/components/finance/assistant/plans-assistant";
import { SheetSyncHost } from "@/components/finance/sheet/sheet-sync-host";
import { PortalPageContainer } from "@/components/portal/page-container";
import { canUseAssistant } from "@/lib/ai/assistant/access";
import { getEffectiveContext } from "@/lib/services/impersonation";

/**
 * Adds the plans assistant's corner button when it is on, and the background
 * check of an attached spreadsheet, to every plans page.
 *
 * The layout itself awaits nothing: an async layout sits above the segment's
 * `loading.tsx`, so while it waited the reader got the portal's dashboard
 * skeleton instead of the plans one. Every plans page runs its own auth gate.
 */
export default function PlansLayout({
  children,
}: {
  children: ReactNode;
}): React.ReactElement {
  return (
    <PortalPageContainer>
      {children}
      <Suspense fallback={null}>
        <PlansAssistantGate />
      </Suspense>
      <Suspense fallback={null}>
        <PlanSheetSync />
      </Suspense>
    </PortalPageContainer>
  );
}

/** The background check of any spreadsheet attached to a plan, and its alert. */
async function PlanSheetSync(): Promise<React.ReactElement | null> {
  const ctx = await getEffectiveContext();
  return ctx ? <SheetSyncHost userId={ctx.effectiveUserId} /> : null;
}

/** The assistant for whoever may use it, on a server with an API key (see `canUseAssistant`). */
async function PlansAssistantGate(): Promise<React.ReactElement | null> {
  const ctx = await getEffectiveContext();
  return ctx && (await canUseAssistant(ctx)) ? <PlansAssistant /> : null;
}
