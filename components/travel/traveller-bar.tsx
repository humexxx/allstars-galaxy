"use client";

import { Plus, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Mono, Text } from "@/components/ui/typography";
import { moneyRange } from "@/lib/travel/format";
import { cn } from "@/lib/utils";

import { usePendingMark } from "./assistant/pending-preview";

export type TravellerView = {
  id: string;
  name: string;
  /** What they owe, low and high — a trip full of estimates gives every
   *  person an estimate too. */
  owedLow: number;
  owedHigh: number;
  /** What their discounts took off, already out of what they owe. */
  savedLow?: number;
  savedHigh?: number;
  /** The signed-in owner. Marked rather than left for the reader to work out
   *  which pair of initials is theirs. */
  isYou?: boolean;
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Who is going, and what the selected person pays.
 *
 * The selection lives in the parent because it drives the itinerary too:
 * picking a face has to re-cost every day, not just relabel this pill.
 *
 * Sits on a photograph, so the surface is a solid dark pill rather than a
 * translucent one: a light-wash cover (a beach, a snowfield) leaves white text
 * on white through any amount of transparency, and a scrim that only sometimes
 * works is worse than one that always does.
 *
 * The pill is a fixed size. Switching from "you pay" to "Bruno Fabián pays"
 * changes the caption's length, and letting the box breathe with it made the
 * whole banner twitch every time a face was clicked.
 */
export function TravellerBar({
  travellers,
  total,
  totalHigh,
  totalBefore = null,
  ghosts = [],
  currency,
  selected,
  onSelect,
  onManage,
}: {
  travellers: TravellerView[];
  total: number;
  /** Upper end when the trip's estimate is a range. */
  totalHigh: number;
  /** What the trip came to before a proposal the page is previewing. */
  totalBefore?: { low: number; high: number } | null;
  /** Travellers the previewed proposal removes, shown crossed out. */
  ghosts?: { id: string; name: string }[];
  currency: string;
  /** Traveller whose share is showing, or null for the whole trip. */
  selected: string | null;
  onSelect: (id: string | null) => void;
  onManage: () => void;
}) {
  const active = travellers.find((t) => t.id === selected) ?? null;

  const amount = active
    ? moneyRange(active.owedLow, active.owedHigh, currency)
    : moneyRange(total, totalHigh, currency);

  const caption = active
    ? active.isYou
      ? "you pay"
      : `${active.name} pays`
    : "trip total";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className={cn(
          // 224px of a 326px phone banner left the delete button 15px past
          // the edge. The floor exists so the box does not jump between
          // captions; below `sm` a smaller one still covers a plain figure,
          // and a slight jump beats a control nobody can reach.
          "flex min-w-44 flex-col justify-center rounded-xl px-3 py-2 sm:min-w-56",
          // Solid, not translucent: the photograph underneath is unknown.
          "bg-black/70 backdrop-blur-sm ring-1 ring-white/15"
        )}
      >
        <Mono className="truncate text-lg font-semibold leading-tight text-white tabular-nums">
          {amount}
        </Mono>
        {/* Fixed line so the box height never moves between captions. */}
        <Text className="truncate text-2xs leading-tight text-white/70">
          {totalBefore && !active ? (
            <>
              was <span className="line-through">{moneyRange(totalBefore.low, totalBefore.high, currency)}</span>
            </>
          ) : (
            caption
          )}
        </Text>
      </div>

      {travellers.length > 0 && (
        <div className="flex items-center gap-1">
          {/* An explicit way back to the total — clicking the selected face
              again also works, but nothing on screen said so. */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-pressed={selected === null}
                onClick={() => onSelect(null)}
                className={cn(
                  "grid h-8 cursor-pointer place-items-center rounded-full px-2.5 text-2xs font-semibold transition",
                  selected === null
                    ? "bg-white text-black"
                    : "bg-black/60 text-white ring-1 ring-white/20 hover:bg-black/75"
                )}
              >
                All
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Whole trip</TooltipContent>
          </Tooltip>

          {travellers.map((t) => (
            /* Two initials cannot tell Jason from Jafet, or Ana from
               Alejandra. A native `title` said so but never showed on a
               phone, which is where the chips are smallest. */
            <PendingFace key={t.id} id={t.id}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-pressed={selected === t.id}
                  aria-label={`${t.name}${t.isYou ? " (you)" : ""}`}
                  onClick={() => onSelect(selected === t.id ? null : t.id)}
                  className={cn(
                    "grid size-8 cursor-pointer place-items-center rounded-full text-2xs font-semibold transition",
                    selected === t.id
                      ? "bg-white text-black"
                      : "bg-black/60 text-white ring-1 ring-white/20 hover:bg-black/75",
                    // A ring, not a colour: "this one is you", not a different
                    // kind of traveller.
                    t.isYou && selected !== t.id && "ring-2 ring-white/70"
                  )}
                >
                  {initials(t.name)}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                <span className="block font-medium">
                  {t.name}
                  {t.isYou && <span className="ml-1 opacity-70">(you)</span>}
                </span>
                <span className="block opacity-80">
                  {moneyRange(t.owedLow, t.owedHigh, currency)}
                </span>
                {(t.savedHigh ?? 0) > 0 && (
                  <span className="block opacity-80">
                    saves {moneyRange(t.savedLow ?? 0, t.savedHigh ?? 0, currency)}
                  </span>
                )}
              </TooltipContent>
            </Tooltip>
            </PendingFace>
          ))}
          {ghosts.map((g) => (
            <span
              key={g.id}
              aria-label={`${g.name} (leaving the trip)`}
              className="grid size-8 animate-in fade-in place-items-center rounded-full bg-destructive/70 text-2xs font-semibold text-white line-through ring-2 ring-destructive"
            >
              {initials(g.name)}
            </span>
          ))}
        </div>
      )}

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Manage travellers"
            className="bg-black/60 px-2 text-white/90 ring-1 ring-white/20 hover:bg-black/75 hover:text-white"
            onClick={onManage}
          >
            {travellers.length === 0 ? (
              <>
                <Plus /> Add travellers
              </>
            ) : (
              <>
                {/* Named from a tablet up: as a bare icon beside the faces
                    it read as one more face, and adding or removing somebody
                    looked impossible. */}
                <Users /> <span className="hidden md:inline">Travellers</span>
              </>
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Manage travellers</TooltipContent>
      </Tooltip>
    </div>
  );
}

/** A face the previewed proposal adds or changes: ringed, and it pops in. */
function PendingFace({ id, children }: { id: string; children: React.ReactNode }) {
  const pending = usePendingMark(id);
  if (!pending) return <>{children}</>;
  return (
    <span className="relative grid animate-in zoom-in-50 fade-in rounded-full ring-2 ring-primary ring-offset-2 ring-offset-black/40 duration-500">
      {children}
      <span aria-hidden className="absolute -top-0.5 -right-0.5 size-2.5 animate-pulse rounded-full bg-primary ring-2 ring-white" />
    </span>
  );
}
