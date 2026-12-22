"use client";

import Link from "next/link";
import { ArrowUpDown, Check, MapPin, Minus, Pencil, Plus, Undo2, UserRound } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import type { ProposalState } from "@/components/assistant/proposal";
import { stagger } from "@/components/assistant/spark";
import { cn } from "@/lib/utils";
import type { TravelChangeLine, TravelProposal } from "@/types/travel-assistant";

import { CategoryIcon } from "../category";
import { TripPhoto } from "../trip-photo";
import { ChangeTimeline } from "./change-timeline";

export type TravelProposalState = ProposalState | "undoing" | "undone";

const ACTION_ICON = { add: Plus, change: Pencil, remove: Minus } as const;
const ACTION_LABEL = { add: "Add", change: "Change", remove: "Remove" } as const;
const TALLY = [
  { action: "add", one: "new", many: "new", tone: "text-success" },
  { action: "change", one: "change", many: "changes", tone: "text-primary" },
  { action: "remove", one: "removal", many: "removals", tone: "text-destructive" },
] as const;

/** A day put in a new order is its own kind of line: nothing is added, changed or removed. */
const isOrder = (line: TravelChangeLine): boolean => line.subject === "order";

/**
 * What the assistant wants to do, for the user to approve.
 *
 * Nothing is written until Apply. Once applied the card becomes the receipt —
 * the rows link to their trips — and the newest receipt carries the Undo.
 */
export function ProposalCard({
  proposal,
  state,
  applied,
  error,
  canUndo,
  onApply,
  onCancel,
  onUndo,
}: {
  proposal: TravelProposal;
  state: TravelProposalState;
  /** The rows as written, once applied (they carry the new trips' ids). */
  applied?: TravelChangeLine[];
  error?: string;
  canUndo: boolean;
  onApply: () => void;
  onCancel: () => void;
  onUndo: () => void;
}) {
  const lines = applied ?? proposal.lines;
  const settled = state === "cancelled" || state === "undone";
  const waiting = state === "open" || state === "applying";
  const reordered = lines.filter(isOrder).length;
  const tally = [
    ...TALLY.map((t) => ({
      key: t.action as string,
      tone: t.tone as string,
      count: lines.filter((l) => l.action === t.action && !isOrder(l)).length,
      one: t.one as string,
      many: t.many as string,
    })),
    { key: "order", tone: "text-primary", count: reordered, one: "day reordered", many: "days reordered" },
  ].filter((t) => t.count > 0);

  return (
    // The entrance is the wrapper's: the card's own animation is the hairline,
    // and two on one element would replay the entrance each time it changed.
    <div className="assistant-rise">
    <div
      data-slot="proposal-card"
      data-state={state}
      className={cn(
        "flex flex-col gap-3 rounded-2xl p-4 transition-opacity duration-300",
        // The spark's hairline while it waits on the user; it travels while it is being written.
        waiting ? "assistant-glow" : "border bg-card",
        state === "applying" && "assistant-glow-busy",
        settled && "opacity-60"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Text weight="medium">{proposal.set.summary}</Text>
          <Text variant="small" className="tabular-nums">
            {tally.map((t, i) => (
              <span key={t.key}>
                {i > 0 && " · "}
                <span className={t.tone}>
                  {t.count} {t.count === 1 ? t.one : t.many}
                </span>
              </span>
            ))}
          </Text>
        </div>
        <StateBadge state={state} />
      </div>

      <ChangeTimeline lines={lines} />

      <ul className="flex flex-col gap-2">
        {lines.map((line, i) =>
          isOrder(line) ? (
            <OrderLine key={i} line={line} index={i} linked={state === "applied"} />
          ) : (
          <li key={i} style={stagger(i + 1)} className="assistant-rise flex items-start gap-2.5">
            <LineIcon line={line} />
            <div className="flex min-w-0 flex-col">
              <span className={cn("text-sm", line.action === "remove" && "line-through")}>
                <span className="sr-only">{ACTION_LABEL[line.action]}: </span>
                {state === "applied" && line.tripId && line.action !== "remove" ? (
                  <Link
                    href={`/portal/entertainment/travel-planner/${line.tripId}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {line.title}
                  </Link>
                ) : (
                  line.title
                )}
              </span>
              <Text variant="small" className="tabular-nums">
                {line.subject === "trip" ? line.detail : [line.tripTitle, line.detail].filter(Boolean).join(" · ")}
              </Text>
            </div>
          </li>
          )
        )}
      </ul>

      {error && (
        <Text variant="small" role="alert" className="text-destructive">
          {error}
        </Text>
      )}

      {(state === "open" || state === "applying") && (
        <div className="flex justify-end gap-2">
          {/* Outlined, as Cancel is beside every Save in the app: bare text
              next to the filled Apply read as a label, not its other half. */}
          <Button size="sm" variant="outline" onClick={onCancel} disabled={state === "applying"}>
            Discard
          </Button>
          <Button size="sm" onClick={onApply} disabled={state === "applying"}>
            {state === "applying" ? <Spinner /> : <Check />}
            Apply
          </Button>
        </div>
      )}

      {(state === "applied" || state === "undoing") && canUndo && (
        <Button
          size="sm"
          variant="outline"
          className="self-end"
          onClick={onUndo}
          disabled={state === "undoing"}
        >
          {state === "undoing" ? <Spinner /> : <Undo2 />}
          Undo
        </Button>
      )}
    </div>
    </div>
  );
}

/**
 * A day's new order: the day, then its items numbered as they will read.
 *
 * Not a removal and an addition per item, which is what moving one used to
 * look like — six lines, three of them crossed out, for a plan that kept
 * everything. The ones that changed place are the ones in ink.
 */
function OrderLine({ line, index, linked }: { line: TravelChangeLine; index: number; linked: boolean }) {
  return (
    <li style={stagger(index + 1)} className="assistant-rise flex items-start gap-2.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
        <ArrowUpDown aria-hidden className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-col">
          <span className="text-sm">
            <span className="sr-only">Reorder: </span>
            {linked && line.tripId ? (
              <Link
                href={`/portal/entertainment/travel-planner/${line.tripId}`}
                className="underline-offset-4 hover:underline"
              >
                {line.title}
              </Link>
            ) : (
              line.title
            )}
          </span>
          <Text variant="small">{[line.tripTitle, line.detail].filter(Boolean).join(" · ")}</Text>
        </div>
        <ol className="flex flex-col gap-0.5">
          {(line.order ?? []).map((row, place) => (
            <li
              key={row.id}
              className={cn("flex min-w-0 items-baseline gap-2 text-xs", !row.moved && "text-muted-foreground")}
            >
              <span aria-hidden className="w-4 shrink-0 text-right tabular-nums text-muted-foreground">
                {place + 1}
              </span>
              <span className={cn("truncate", row.moved && "font-medium")}>{row.title}</span>
              {row.moved && <span className="sr-only"> (moved)</span>}
            </li>
          ))}
        </ol>
      </div>
    </li>
  );
}

function StateBadge({ state }: { state: TravelProposalState }) {
  if (state === "applied" || state === "undoing")
    return (
      <Badge variant="success" className="assistant-pop gap-1">
        <Check aria-hidden className="size-3" />
        Applied
      </Badge>
    );
  if (state === "cancelled") return <Badge variant="outline">Discarded</Badge>;
  if (state === "undone") return <Badge variant="outline">Undone</Badge>;
  return null;
}

function LineIcon({ line }: { line: TravelChangeLine }) {
  const Action = ACTION_ICON[line.action];
  return (
    <span className="relative shrink-0">
      {line.imageUrl ? (
        <span className="relative block size-7 overflow-hidden rounded-md bg-muted">
          <TripPhoto src={line.imageUrl} alt="" sizes="28px" fallbackClassName="size-3" />
        </span>
      ) : line.category ? (
        <CategoryIcon category={line.category} />
      ) : (
        <span className="grid size-7 place-items-center rounded-md bg-muted text-muted-foreground">
          {line.subject === "member" ? <UserRound className="size-4" /> : <MapPin className="size-4" />}
        </span>
      )}
      <span
        aria-hidden
        className={cn(
          "absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full ring-2 ring-card",
          line.action === "add" && "bg-success text-white",
          line.action === "change" && "bg-primary-fill text-primary-foreground",
          line.action === "remove" && "bg-destructive text-white"
        )}
      >
        <Action className="size-3" />
      </span>
    </span>
  );
}
