import { PortalPageContainer } from "@/components/portal/page-container"
import { SettingsLoadingShell } from "@/components/settings/settings-shell"
import { Skeleton } from "@/components/ui/skeleton"

const MILESTONE_CHIPS = 5

/**
 * The settings page while it loads. The category rail (an admin's only) and the
 * Finance pane's heading are there from the first paint; only what is read from the account waits: the milestones, the field that
 * adds one and the note under it.
 */
export default function SettingsLoading(): React.ReactElement {
  return (
    <PortalPageContainer>
      <SettingsLoadingShell>
        <div className="flex flex-col gap-3" aria-hidden="true">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-10 w-full max-w-prose sm:h-5" />
          </div>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: MILESTONE_CHIPS }, (_, i) => (
                <Skeleton key={i} className="h-9 w-20 rounded-lg" />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-10 min-w-24 flex-1 rounded-md sm:w-40 sm:flex-none" />
              <Skeleton className="h-10 w-24 rounded-full" />
            </div>
            <Skeleton className="h-10 w-full max-w-lg sm:h-5" />
          </div>
        </div>
      </SettingsLoadingShell>
    </PortalPageContainer>
  )
}
