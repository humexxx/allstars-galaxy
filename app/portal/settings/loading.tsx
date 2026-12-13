import { PortalPageContainer } from "@/components/portal/page-container"
import { SettingsLoadingShell } from "@/components/settings/settings-shell"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * The settings page while it loads. The category rail and the Appearance
 * pane's heading never depend on the reader, so they are there from the first
 * paint; only what is read from the account waits: the mascot switch, the
 * character picker and the preview under it.
 */
export default function SettingsLoading() {
  return (
    <PortalPageContainer>
      <SettingsLoadingShell>
        <div className="flex flex-col gap-4" aria-hidden="true">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-13 w-full max-w-lg sm:h-5" />
            </div>
            <Skeleton className="h-6 w-10 shrink-0 rounded-full" />
          </div>
          <div className="flex flex-col gap-2 border-t pt-4">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-28 w-full rounded-lg" />
          </div>
          <Skeleton className="h-42 w-full rounded-lg sm:h-46" />
        </div>
      </SettingsLoadingShell>
    </PortalPageContainer>
  )
}
