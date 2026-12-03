"use client";

import Link from "next/link";
import { toast } from "sonner";
import { useMemo, useTransition } from "react";
import { UserCog, X } from "lucide-react";
import type { SessionUser } from "@/lib/auth/session-header";

import { Logo } from "@/components/logo";
import { ModeToggle } from "@/components/mode-toggle";
import type { AppModule } from "@/lib/access/modules";
import { CommandMenu } from "@/components/command-menu";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { AreaTabs } from "@/components/portal/area-tabs";
import { visibleSections } from "@/components/portal/nav-config";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NavUser } from "./nav-user";
import { stopImpersonationAction } from "@/app/actions/impersonation";
import type { UserRole } from "@/types/user";
import { cn } from "@/lib/utils";
import { useTimeZoneCookie } from "@/hooks/use-time-zone-cookie";

type ImpersonatedUser = {
  id: string;
  email: string | null;
  fullName: string | null;
};

type AppHeaderProps = {
  realUser: SessionUser;
  impersonatedUser: ImpersonatedUser | null;
  /** Effective role from the server context (DB-backed). Drives whether the
   *  Admin link surfaces in the horizontal nav. */
  role?: UserRole;
  isImpersonating?: boolean;
  /** The effective account's modules turned off: the ⌘K menu leaves them out. */
  disabledModules?: readonly AppModule[];
};

// Laid out as Google's AI surfaces are: the pages of the current area as plain
// words on the left, the account's few controls on the right, nothing between
// but the impersonation notice. The sidebar holds the map and the search.
// Header height is 56px (`h-14`), the same as the sidebar's own head.
export function AppHeader({
  realUser,
  impersonatedUser,
  role,
  isImpersonating: isImpersonatingProp,
  disabledModules,
}: AppHeaderProps) {
  const [isStopping, startStop] = useTransition();
  // Tells the server the reader's time zone, so "today" (the finance period,
  // the dashboard's "now" figures) follows their calendar, not UTC's.
  useTimeZoneCookie();
  const isImpersonating = isImpersonatingProp ?? impersonatedUser !== null;
  const { state } = useSidebar();
  const sidebarAway = state === "collapsed";
  const sections = useMemo(
    () => visibleSections(role, isImpersonating, disabledModules ?? []),
    [role, isImpersonating, disabledModules]
  );

  const userData = {
    name:
      realUser.user_metadata.full_name ||
      realUser.email?.split("@")[0] ||
      "User",
    email: realUser.email || "",
    avatar: realUser.user_metadata.avatar_url || "",
  };

  const impersonatedDisplayName =
    impersonatedUser?.fullName || impersonatedUser?.email || "user";

  const handleStop = () => {
    startStop(async () => {
      // Success redirects server-side; anything that comes back here failed.
      try {
        await stopImpersonationAction();
      } catch {
        toast.error("Failed to stop impersonating");
      }
    });
  };

  return (
    <header
      className={cn(
        "sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 px-3 sm:px-6 lg:px-10",
        // Flat, the page's own colour, no divider: only impersonating frames
        // it, to keep that state obvious.
        isImpersonating
          ? "border-b border-warning/30 bg-warning/10"
          : "bg-background"
      )}
    >
      {/* The way back to the sidebar where it is away: a sheet under `lg`, and
          from `lg` only once the reader has folded it. The brand rides with
          it, since the sidebar that carries it is gone. */}
      <div className={cn("flex shrink-0 items-center gap-2", !sidebarAway && "lg:hidden")}>
        <SidebarTrigger className="size-9 shrink-0" />
        <Link
          href="/portal"
          aria-label="Allstars Galaxy"
          className="flex shrink-0 items-center gap-2 rounded-md p-2 transition-opacity hover:opacity-80 md:hidden"
        >
          <Logo className="size-5" decorative />
        </Link>
      </div>

      <AreaTabs sections={sections} className="hidden md:flex" />

      {/* Takes the room between the tabs and the utilities; while
          impersonating it says who, at its end, beside the way out. */}
      {/* `min-w-0` down the chain so a long name truncates on a phone instead
          of pushing the header 200–300px past the screen edge. */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {isImpersonating && (
          <div className="flex min-w-0 items-center gap-2">
            <Badge variant="warning" className="shrink-0">
              <UserCog />
              <span className="sr-only sm:not-sr-only">Impersonating</span>
            </Badge>
            <span className="min-w-0 truncate whitespace-nowrap text-sm font-medium text-foreground">
              {impersonatedDisplayName}
            </span>
            {impersonatedUser?.email && impersonatedUser?.fullName && (
              <span className="hidden min-w-0 truncate whitespace-nowrap text-xs text-foreground/70 xl:inline">
                ({impersonatedUser.email})
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {isImpersonating && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleStop}
            disabled={isStopping}
            aria-label={isStopping ? "Stopping impersonation" : "Stop impersonating"}
            className="border-warning/30 text-warning hover:bg-warning/10 hover:text-warning"
          >
            <X />
            <span className="hidden lg:inline">
              {isStopping ? "Stopping…" : "Stop impersonating"}
            </span>
          </Button>
        )}
        {/* The sidebar has the Search row while it is there. */}
        <div className={cn(!sidebarAway && "lg:hidden")}>
          <CommandMenu role={role} isImpersonating={isImpersonating} disabledModules={disabledModules} />
        </div>
        <ModeToggle />
        <NavUser user={userData} />
      </div>
    </header>
  );
}
