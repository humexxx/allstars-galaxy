"use client";

import { useDevToolsCommands } from "@/components/dev-tools/dev-tools-context";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { stopImpersonationAction } from "@/app/actions/impersonation";
import { useTheme } from "next-themes";
import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  Wrench,
  UserCog,
  type LucideIcon,
} from "lucide-react";

import { signOutAction } from "@/app/actions/auth";
import { OPEN_COMMAND_MENU } from "@/components/command-menu";
import {
  dockItems,
  isNavLeafActive,
  menuGroups,
  visibleSections,
} from "@/components/portal/nav-config";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Eyebrow, Mono } from "@/components/ui/typography";
import type { AppModule } from "@/lib/access/modules";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/user";

type MobileDockProps = {
  user: { name: string; email: string; avatar: string };
  role?: UserRole;
  isImpersonating?: boolean;
  disabledModules?: readonly AppModule[];
};

const HOME = "/portal";
const SETTINGS = "/portal/settings";

/**
 * The phone's navigation, where the thumb already is: Home, the pages beside
 * the one on screen, and a menu that rises from the same edge with every
 * page, the search, the theme and the account. Nothing a phone needs to get
 * around is left at the top of the screen.
 */
export function MobileDock({
  user,
  role,
  isImpersonating = false,
  disabledModules,
}: MobileDockProps): React.ReactElement {
  const pathname = usePathname();
  const [isStopping, startStop] = useTransition();
  const [open, setOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  const sections = useMemo(
    () => visibleSections(role, isImpersonating, disabledModules ?? []),
    [role, isImpersonating, disabledModules],
  );
  const middle = useMemo(
    () => dockItems(sections, pathname),
    [sections, pathname],
  );
  const groups = useMemo(() => menuGroups(sections), [sections]);
  const inDock =
    pathname === HOME ||
    middle.some((item) => isNavLeafActive(pathname, item.url));

  const close = (): void => setOpen(false);
  const devTools = useDevToolsCommands();

  return (
    <>
      {/* The strip clears the home indicator; only the pill takes touches. */}
      <div
        data-mobile-dock
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-safe-3 md:hidden print:hidden"
      >
        <nav
          aria-label="Main"
          className={cn(
            "pointer-events-auto flex h-14 items-stretch rounded-full bg-popover/90 px-1.5 shadow-lg ring-1 ring-foreground/10 backdrop-blur-xl",
            // The header that frames an impersonation scrolls away on a phone;
            // the dock never does.
            isImpersonating && "ring-2 ring-warning/60"
          )}
        >
          <DockLink
            href={HOME}
            label="Home"
            icon={LayoutDashboard}
            active={pathname === HOME}
          />
          {middle.map((item) => (
            <DockLink
              key={item.url}
              href={item.url}
              label={item.short ?? item.title}
              icon={item.icon}
              active={isNavLeafActive(pathname, item.url)}
            />
          ))}
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className={dockItemClass}
          >
            <DockMark icon={Menu} active={open || !inDock} />
            <span className={dockLabelClass(open || !inDock)}>Menu</span>
          </button>
        </nav>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="max-h-[85svh] gap-0 md:hidden"
        >
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">
            Every page, search, theme and your account.
          </SheetDescription>

          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-3 pt-4 pb-2">
            <div className="flex items-center gap-3">
              <Avatar className="size-10">
                <AvatarImage src={user.avatar} alt="" />
                <AvatarFallback>
                  {user.name.substring(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold">
                  {user.name}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {user.email}
                </span>
              </div>
              <Mono className="shrink-0 text-2xs text-muted-foreground">
                v{process.env.NEXT_PUBLIC_APP_VERSION ?? "dev"}
              </Mono>
            </div>

            {groups.map((group) => (
              <section
                key={group.label ?? "pages"}
                aria-label={group.label ?? "Pages"}
                className="flex flex-col gap-2"
              >
                {group.label && <Eyebrow as="div">{group.label}</Eyebrow>}
                <ul className="grid grid-cols-4 gap-1.5">
                  {group.items.map((item) => {
                    const active = isNavLeafActive(pathname, item.url);
                    const disabled = item.disabled;
                    const tile = (
                      <>
                        <item.icon aria-hidden="true" className="size-5 shrink-0" />
                        {/* The full name: the dock's short word ("Apps") hid Integrations here. */}
                        <span className="line-clamp-2 w-full text-center text-xs leading-tight text-balance hyphens-auto">
                          {item.title}
                        </span>
                      </>
                    );
                    return (
                      <li key={item.url}>
                        {disabled ? (
                          <span aria-disabled="true" className={cn(tileClass, "opacity-50")}>
                            {tile}
                          </span>
                        ) : (
                          <Link
                            href={item.url}
                            onClick={close}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              tileClass,
                              "outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:bg-muted",
                              active
                                ? "bg-primary/10 font-medium text-primary"
                                : "text-foreground",
                            )}
                          >
                            {tile}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>

          <div className="flex flex-col gap-3 border-t px-3 pt-3 pb-3">
            <ToggleGroup
              type="single"
              value={theme}
              onValueChange={(value) => value && setTheme(value)}
              aria-label="Theme"
              className="w-full"
            >
              <ToggleGroupItem value="light" className="flex-1">
                Light
              </ToggleGroupItem>
              <ToggleGroupItem value="dark" className="flex-1">
                Dark
              </ToggleGroupItem>
              <ToggleGroupItem value="system" className="flex-1">
                System
              </ToggleGroupItem>
            </ToggleGroup>
            {isImpersonating && (
              // The header's Stop scrolls away with the page on a phone.
              <Button
                variant="outline"
                disabled={isStopping}
                className="border-warning/30 bg-warning/10 text-warning hover:bg-warning/15 hover:text-warning"
                onClick={() => {
                  close();
                  startStop(async () => {
                    try {
                      await stopImpersonationAction();
                    } catch {
                      toast.error("Failed to stop impersonating");
                    }
                  });
                }}
              >
                <UserCog />
                {isStopping ? "Stopping…" : "Stop impersonating"}
              </Button>
            )}
            {process.env.NODE_ENV === "development" && devTools && (
              // Development only. A phone has no corner left for the wrench.
              <Button
                variant="outline"
                className="border-warning/30 bg-warning/10 text-warning hover:bg-warning/15 hover:text-warning"
                onClick={() => {
                  close();
                  devTools.setOpen(true);
                }}
              >
                <Wrench />
                Dev tools
              </Button>
            )}
            <div className="grid grid-cols-3 gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  close();
                  window.dispatchEvent(new Event(OPEN_COMMAND_MENU));
                }}
              >
                <Search />
                Search
              </Button>
              <Button variant="secondary" asChild>
                <Link
                  href={SETTINGS}
                  onClick={close}
                  aria-current={pathname === SETTINGS ? "page" : undefined}
                >
                  <Settings />
                  Settings
                </Link>
              </Button>
              <form action={signOutAction} className="contents">
                <Button type="submit" variant="secondary">
                  <LogOut />
                  Log out
                </Button>
              </form>
            </div>
            {/* The one control that closes the sheet without going anywhere:
                the grabber and the overlay are out of a screen reader's reach. */}
            <SheetClose asChild>
              <Button variant="ghost" className="w-full text-muted-foreground">
                <ChevronDown />
                Close menu
              </Button>
            </SheetClose>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

const dockItemClass =
  "group/dock flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring";

const tileClass =
  "flex h-18 flex-col items-center justify-center gap-1.5 rounded-2xl bg-muted/60 px-1";

function dockLabelClass(active: boolean): string {
  return cn(
    "w-full truncate px-1 text-center text-2xs",
    active ? "font-semibold text-foreground" : "text-muted-foreground",
  );
}

function DockMark({
  icon: Icon,
  active,
}: {
  icon: LucideIcon;
  active: boolean;
}): React.ReactElement {
  return (
    <span
      className={cn(
        "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
        active
          ? "bg-primary/15 text-primary group-active/dock:bg-primary/25"
          : "text-muted-foreground group-active/dock:bg-muted group-active/dock:text-foreground",
      )}
    >
      <Icon aria-hidden="true" className="size-5" />
    </span>
  );
}

function DockLink({
  href,
  label,
  icon,
  active,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
}): React.ReactElement {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={dockItemClass}
    >
      <DockMark icon={icon} active={active} />
      <span className={dockLabelClass(active)}>{label}</span>
    </Link>
  );
}
