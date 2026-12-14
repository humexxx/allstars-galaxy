"use client";

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { NavSection } from "@/components/portal/nav-config";

type CommandMenuDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: readonly NavSection[];
  onGo: (url: string) => void;
};

/** The ⌘K palette itself, apart from its button so it loads when first opened. */
export function CommandMenuDialog({ open, onOpenChange, sections, onGo }: CommandMenuDialogProps) {
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      description="Search the portal and jump to a page"
    >
      <Command>
        <CommandInput placeholder="Search pages…" />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          {sections.map((section, idx) => (
            <CommandGroup key={section.label ?? `section-${idx}`} heading={section.label ?? "General"}>
              {section.items.map((item) => (
                <CommandItem
                  key={item.url}
                  value={`${section.label ?? ""} ${item.title}`}
                  onSelect={() => onGo(item.url)}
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
  );
}
