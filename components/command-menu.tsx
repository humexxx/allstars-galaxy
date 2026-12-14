"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";

import { SearchIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { visibleSections } from "@/components/portal/nav-config";
import type { AppModule } from "@/lib/access/modules";
import type { UserRole } from "@/types/user";

// The palette and cmdk are fetched the first time the menu opens: every portal
// page carries this header, and most visits never search.
const loadDialog = (): Promise<typeof import("@/components/command-menu-dialog")> =>
  import("@/components/command-menu-dialog");
const CommandMenuDialog = dynamic(
  () =>
    loadDialog()
      .then((mod) => mod.CommandMenuDialog)
      // Offline, the menu simply does not open: a failed fetch thrown here
      // would replace the whole portal with its error page.
      .catch(() => () => null),
  { ssr: false }
);

type CommandMenuProps = {
  role?: UserRole;
  isImpersonating?: boolean;
  disabledModules?: readonly AppModule[];
};

/**
 * Header search à la the shadcn docs: a faux-input button that opens a ⌘K
 * command palette over the portal's pages. Navigation comes straight from
 * `PORTAL_NAV`, so it always matches the sidebar and header.
 */
/** Fired on `window` to open the menu from anywhere (the sidebar's Search row). */
export const OPEN_COMMAND_MENU = "portal:open-command-menu";

export function CommandMenu({
  role,
  isImpersonating = false,
  disabledModules = [],
}: CommandMenuProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [everOpened, setEverOpened] = React.useState(false);
  if (open && !everOpened) setEverOpened(true);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const onAsk = (): void => setOpen(true);
    // Fetched once the page is idle, so the first ⌘K opens at once and the
    // keys typed after it land in the palette.
    const warm = window.setTimeout(() => void loadDialog().catch(() => undefined), 2000);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_COMMAND_MENU, onAsk);
    return () => {
      window.clearTimeout(warm);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_COMMAND_MENU, onAsk);
    };
  }, []);

  // Skip disabled sections/items — there's nothing to navigate to.
  const sections = React.useMemo(
    () =>
      visibleSections(role, isImpersonating, disabledModules)
        .filter((section) => !section.disabled)
        .map((section) => ({
          ...section,
          items: section.items.filter((item) => !item.disabled),
        }))
        .filter((section) => section.items.length > 0),
    [role, isImpersonating, disabledModules]
  );

  const go = React.useCallback(
    (url: string) => {
      setOpen(false);
      router.push(url);
    },
    [router]
  );

  return (
    <>
      {/* The sidebar's Search row is the field; this is the way in when the
          sidebar is away (a phone, or collapsed). */}
      <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Search" className="text-muted-foreground">
        <SearchIcon />
      </Button>

      {everOpened && (
        <CommandMenuDialog open={open} onOpenChange={setOpen} sections={sections} onGo={go} />
      )}
    </>
  );
}
