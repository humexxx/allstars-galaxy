"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { SearchIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { visibleSections } from "@/components/portal/nav-config";
import type { AppModule } from "@/lib/access/modules";
import type { UserRole } from "@/types/user";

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

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const onAsk = (): void => setOpen(true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_COMMAND_MENU, onAsk);
    return () => {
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

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search"
        description="Search the portal and jump to a page"
      >
        <Command>
          <CommandInput placeholder="Search pages…" />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            {sections.map((section, idx) => (
              <CommandGroup
                key={section.label ?? `section-${idx}`}
                heading={section.label ?? "General"}
              >
                {section.items.map((item) => (
                  <CommandItem
                    key={item.url}
                    value={`${section.label ?? ""} ${item.title}`}
                    onSelect={() => go(item.url)}
                  >
                    <item.icon aria-hidden="true" />
                    {item.title}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
