"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { SearchIcon } from "lucide-react";

import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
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
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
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
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        aria-label="Search"
        className={cn(
          // Icon-only square on phones (sized for touch), full search field
          // from sm up where the pointer is a mouse.
          "relative size-9 justify-center rounded-full border-transparent bg-muted px-0 text-sm font-normal text-muted-foreground shadow-none dark:border-transparent dark:bg-muted",
          "sm:h-9 sm:w-48 sm:justify-start sm:px-4 md:w-64 lg:w-80"
        )}
      >
        <SearchIcon className="sm:hidden" />
        <span className="hidden sm:inline-flex">Search…</span>
        <Kbd className="absolute top-1/2 right-2.5 hidden -translate-y-1/2 border bg-background sm:inline-flex">
          ⌘K
        </Kbd>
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
