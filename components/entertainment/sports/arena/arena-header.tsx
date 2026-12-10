"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, ChevronDown, ChevronLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Heading, Text } from "@/components/ui/typography";
import { SPORTS } from "@/lib/data/sports/registry";
import { isTeamSport } from "@/lib/sports/arena";
import { ARENA_PATH, arenaSportPath, sportPath } from "@/lib/sports/paths";
import { cn } from "@/lib/utils";
import type { SportId } from "@/types/sports";

type Option = { id: string; name: string };

/** A list to choose one of, rising from the bottom of the screen: a tap each way, on any device. */
function Chooser({
  title,
  trigger,
  options,
  current,
  hrefOf,
  columns = false,
}: {
  title: string;
  trigger: React.ReactNode;
  options: Array<Option & { lead?: string }>;
  current: string;
  hrefOf: (id: string) => string;
  columns?: boolean;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent side="bottom" className="max-h-[80svh]">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <ul className={cn("grid gap-2 overflow-y-auto px-4 pb-6", columns ? "grid-cols-2 sm:grid-cols-5" : "sm:grid-cols-2")}>
          {options.map((option) => {
            const active = option.id === current;
            return (
              <li key={option.id}>
                <Link
                  href={hrefOf(option.id)}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border px-3 py-3 text-sm outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50",
                    active && "border-primary bg-primary/10 font-medium"
                  )}
                >
                  {option.lead && <span aria-hidden className="text-lg leading-none">{option.lead}</span>}
                  <span className="min-w-0 flex-1 truncate">{option.name}</span>
                  {active && <Check aria-hidden className="size-4 text-primary" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Where you are and the two moves out of it: another sport, another
 * competition. Both open a sheet of every choice instead of a row to scroll
 * sideways, which on a phone hid all but three of ten sports.
 */
export function ArenaHeader({
  sport,
  title,
  subtitle,
  league,
  competitions,
}: {
  sport: SportId;
  title: string;
  subtitle: string;
  league?: string;
  competitions?: ReadonlyArray<Option>;
}): React.ReactElement {
  const meta = SPORTS.find((s) => s.id === sport);
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href={ARENA_PATH}>
            <ChevronLeft aria-hidden />
            Sports
          </Link>
        </Button>
        <Chooser
          title="Choose a sport"
          current={sport}
          columns
          options={SPORTS.map((s) => ({ id: s.id, name: s.shortLabel, lead: s.emoji }))}
          hrefOf={(id) => (isTeamSport(id as SportId) ? arenaSportPath(id as SportId) : sportPath(id as SportId))}
          trigger={
            <Button variant="outline" size="sm">
              <span aria-hidden>{meta?.emoji}</span>
              {meta?.shortLabel}
              <ChevronDown aria-hidden />
            </Button>
          }
        />
        {competitions && competitions.length > 1 && league && (
          <Chooser
            title="Choose a competition"
            current={league}
            options={competitions.map((c) => ({ id: c.id, name: c.name }))}
            hrefOf={(id) => arenaSportPath(sport, { league: id })}
            trigger={
              <Button variant="outline" size="sm" className="min-w-0 max-w-full">
                <span className="truncate">{title}</span>
                <ChevronDown aria-hidden />
              </Button>
            }
          />
        )}
      </div>
      <div className="flex flex-col gap-1">
        <Heading level="title" as="h1">
          {title}
        </Heading>
        <Text className="text-muted-foreground">{subtitle}</Text>
      </div>
    </header>
  );
}
