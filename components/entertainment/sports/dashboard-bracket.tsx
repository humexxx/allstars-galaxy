import { STAGGER_MS } from "@/components/finance/dashboard-motion";
import { DrawOnView } from "@/components/landing/draw-on-view";
import { Eyebrow } from "@/components/ui/typography";
import type { DashboardBracket as DashboardBracketData } from "@/types/sports";

import { BracketTie } from "./dashboard-bracket-tie";
import type { MatchTimeFormat } from "./shared/match-time";

/**
 * An event's knockouts on its dashboard card, where another sport has its
 * table: a column a round, each tie its two sides with the score, the ties of
 * a round spread down the column so each sits between the two that fed it.
 *
 * Small on purpose — it shares a card with a lead box and the news. The
 * columns carry no heading (three columns ending in one tie read as a bracket
 * without one); each tie's tooltip says the round, the day it was played and
 * the two sides by their full names, and its accessible name the first two.
 * A home-and-away tie prints each leg before the aggregate, under "1 2 Agg",
 * and its tooltip is the same table with the legs' days: one number a side
 * hid that there were two games, and whether the second was played.
 */
export function DashboardBracket({
  bracket,
  format,
  hideLabel = false,
}: {
  bracket: DashboardBracketData;
  format: MatchTimeFormat;
  /** Inside a switch, whose control already names it. */
  hideLabel?: boolean;
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-2">
      {!hideLabel && (
        <Eyebrow size="sm" asChild>
          <h3>{bracket.label}</h3>
        </Eyebrow>
      )}
      <DrawOnView>
        <ol
          role="list"
          aria-label={bracket.label}
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${bracket.rounds.length}, minmax(0, 1fr))` }}
        >
          {bracket.rounds.map((round, roundIndex) => (
            <li
              key={round.label}
              className="chart-fade min-w-0"
              style={{ "--chart-at": `${roundIndex * STAGGER_MS}ms` } as React.CSSProperties}
            >
              <ul role="list" aria-label={round.label} className="flex h-full flex-col justify-around gap-1">
                {round.ties.map((tie) => {
                  const when = tie.playedAt ? `${round.label} · ${format.shortDay(tie.playedAt)}` : round.label;
                  // The legs' days are written here, in the reader's zone: the tie is a client component.
                  const legDays = tie.legs?.map((leg, i) => (leg.playedAt ? format.shortDay(leg.playedAt) : `Leg ${i + 1}`));
                  const gameDays = tie.games?.map((game) => (game.playedAt ? format.shortDay(game.playedAt) : ""));
                  return (
                    <BracketTie key={tie.id} tie={tie} when={legDays ? round.label : when} legDays={legDays} gameDays={gameDays} />
                  );
                })}
              </ul>
            </li>
          ))}
        </ol>
      </DrawOnView>
    </div>
  );
}
