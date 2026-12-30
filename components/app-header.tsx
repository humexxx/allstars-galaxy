"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
import { PHONE_HEADER_SLOT } from "@/components/portal/phone-header";
import { visibleSections } from "@/components/portal/nav-config";
import { Button } from "@/components/ui/button";
import { NavUser } from "./nav-user";
import { stopImpersonationAction } from "@/app/actions/impersonation";
import type { UserRole } from "@/types/user";
import { cn } from "@/lib/utils";
import { LiveGreeting } from "@/components/portal/live-greeting";
import { useTimeZoneCookie } from "@/hooks/use-time-zone-cookie";

type ImpersonatedUser = {
  id: string;
  email: string | null;
  fullName: string | null;
};

type AppHeaderProps = {
  /** "Good evening, Jason", worked out on the server in the reader's zone: the
   *  dashboard's title, shown here so its cards start at the top of the page. */
  greeting?: string;
  greetingName?: string | null;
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
  greeting,
  greetingName = null,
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
  const pathname = usePathname();
  const showGreeting = Boolean(greeting) && pathname === "/portal";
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
        // In the flow on a phone: with the dock doing the navigation, a bar
        // pinned over every page held 56px of the screen for a logo.
        "group/header z-40 flex h-14 shrink-0 items-center gap-2 px-3 sm:px-6 md:sticky md:top-0 lg:px-10",
        // Carrying a page's way back and actions (`PhoneHeader`), it is worth
        // its 56px and stays with the reader.
        "max-md:has-[[data-phone-back]]:sticky max-md:has-[[data-phone-back]]:top-0",
        // Flat, the page's own colour, no divider: only impersonating frames
        // it, to keep that state obvious.
        isImpersonating
          ? "border-b border-warning/30 bg-background bg-linear-to-b from-warning/10 to-warning/10"
          : "bg-background"
      )}
    >
      {/* The way back to the sidebar where it is away: a sheet under `lg`, and
          from `lg` only once the reader has folded it. The brand rides with
          it, since the sidebar that carries it is gone. */}
      <div
        className={cn(
          "flex shrink-0 items-center gap-2",
          !sidebarAway && "lg:hidden",
          // On a phone the page's name, or the dashboard's greeting, takes this
          // room. The whole box goes: left empty, it still cost the row's gap
          // and pushed the name 8px past the page's edge.
          "max-md:group-has-[[data-phone-header]:not(:empty)]/header:hidden",
          showGreeting && "max-md:hidden"
        )}
      >
        {/* A phone gets around from the dock at its bottom edge. */}
        <SidebarTrigger className="size-9 shrink-0 max-md:hidden" />
        <Link
          href="/portal"
          aria-label="Allstars Galaxy"
          className="flex shrink-0 items-center gap-2 rounded-md p-2 transition-opacity hover:opacity-80 md:hidden"
        >
          <Logo className="size-5" decorative />
        </Link>
      </div>

      {/* Filled by the page that is open, on a phone; see `PhoneHeader`. */}
      <div
        id={PHONE_HEADER_SLOT}
        data-phone-header
        className="flex min-w-0 flex-1 items-center gap-1 empty:hidden md:hidden"
      />
      <AreaTabs sections={sections} className="hidden md:flex" />
      {showGreeting && (
        <LiveGreeting initial={greeting ?? ""} name={greetingName} />
      )}

      {/* Takes the room between the tabs and the utilities; while
          impersonating it says who, at its end, beside the way out. */}
      {/* `min-w-0` down the chain so a long name truncates on a phone instead
          of pushing the header 200–300px past the screen edge. */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2 max-md:group-has-[[data-phone-header]:not(:empty)]/header:max-w-1/2 max-md:group-has-[[data-phone-header]:not(:empty)]/header:flex-initial">
        {isImpersonating && (
          // One pill: who is being impersonated, and in the same shape the way
          // out. Two things side by side read as a label and a stray button.
          <div className="flex min-w-0 items-center rounded-full border border-warning/30 bg-warning/10 py-0.5 pr-0.5 pl-3 text-warning">
            <UserCog className="size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">Impersonating</span>
            <span className="ml-2 min-w-0 truncate text-sm font-medium whitespace-nowrap text-foreground">
              {impersonatedDisplayName}
            </span>
            {impersonatedUser?.email && impersonatedUser?.fullName && (
              <span className="ml-1.5 hidden min-w-0 truncate text-xs whitespace-nowrap text-foreground/70 xl:inline">
                ({impersonatedUser.email})
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={handleStop}
              disabled={isStopping}
              aria-label={isStopping ? "Stopping impersonation" : "Stop impersonating"}
              className="ml-2 shrink-0 text-warning hover:bg-warning/15 hover:text-warning"
            >
              <X />
              <span className="hidden lg:inline">{isStopping ? "Stopping…" : "Stop"}</span>
            </Button>
          </div>
        )}
      </div>

      {/* On a phone these three live in the dock's menu, within the thumb's
          reach; the command menu stays mounted here so the menu can open it. */}
      <div className="flex shrink-0 items-center gap-1 max-md:hidden">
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
