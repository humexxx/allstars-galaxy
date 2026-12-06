"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Mono } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { DashboardBracket, DashboardBracketSide } from "@/types/sports";

import { TeamBadge } from "./shared/team-badge";

type Tie = DashboardBracket["rounds"][number]["ties"][number];

/**
 * One tie of a card's bracket and its tooltip: the round, the day it was
 * played and the two sides by their full names.
 *
 * A client component given data, not an `<li>` built on the server: Radix's
 * `asChild` clones its child, and a child that arrives from the server still
 * streaming is not an element yet — the trigger rendered nothing, and the
 * column came out empty in the server's HTML.
 */
export function BracketTie({
  tie,
  when,
  legDays,
  gameDays,
}: {
  tie: Tie;
  when: string;
  /** A home-and-away tie's days, one a leg ("Dec 2", or "Leg 2" for one with no day yet). */
  legDays?: string[];
  /** A best-of series' days, one a game. */
  gameDays?: string[];
}): React.ReactElement {
  const legs = legDays && tie.legs ? tie.legs : undefined;
  const shootOut = tie.penalties && [tie.home, tie.away].find((side) => side.winner);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <li
          tabIndex={0}
          className="flex flex-col rounded-md bg-muted/40 px-1.5 py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="sr-only">{when}: </span>
          {legs && (
            // What the three numbers of each side are: the legs, then the aggregate.
            <span aria-hidden className="flex h-4 items-center justify-end gap-1 text-2xs text-muted-foreground">
              {legs.map((_, i) => (
                <Mono key={i} className={LEG_COLUMN}>
                  {i + 1}
                </Mono>
              ))}
              <span className={AGGREGATE_COLUMN}>Agg</span>
            </span>
          )}
          <BracketSide side={tie.home} decided={tie.decided} legs={legs?.map((leg) => leg.home)} />
          <BracketSide side={tie.away} decided={tie.decided} legs={legs?.map((leg) => leg.away)} />
        </li>
      </TooltipTrigger>
      <TooltipContent className="flex flex-col gap-1.5 px-3 py-2">
        <span className="opacity-70">{legs ? `${when} · home and away` : when}</span>
        {legs && legDays && (
          <span className="flex items-center justify-end gap-3 opacity-70">
            {legDays.map((day) => (
              <span key={day} className={TIP_COLUMN}>
                {day}
              </span>
            ))}
            <span className={TIP_COLUMN}>Agg</span>
          </span>
        )}
        {[tie.home, tie.away].map((side, i) => (
          <span key={i} className="flex items-center justify-between gap-4">
            <span className={cn("flex items-center gap-2", side.winner ? "font-semibold" : tie.decided && "opacity-70")}>
              {/* A team's crest, as the tie itself draws it; a player's or a pair's face below. */}
              {side.photos === undefined && !side.tbd && (
                <TeamBadge
                  team={{
                    name: side.name,
                    shortName: side.name,
                    code: side.code,
                    primaryColor: side.color,
                    logoUrl: side.logoUrl,
                  }}
                  size="sm"
                />
              )}
              {side.photos && side.photos.length > 0 && (
                <span className="flex shrink-0">
                  {side.photos.map((src, n) =>
                    src ? (
                      // eslint-disable-next-line @next/next/no-img-element -- ESPN's and the padel API's CDNs; an allowlist breaks the day either moves.
                      <img
                        key={n}
                        src={src}
                        alt=""
                        loading="lazy"
                        className={cn("size-8 rounded-full bg-background/10 object-cover object-top", n > 0 && "-ml-2")}
                      />
                    ) : (
                      // No photo published (a qualifier): the initial, so the two rows still line up.
                      <span
                        key={n}
                        aria-hidden
                        className={cn(
                          "grid size-8 place-items-center rounded-full bg-background/10 text-xs font-medium",
                          n > 0 && "-ml-2"
                        )}
                      >
                        {(side.code.split("/")[n] ?? side.code).charAt(0)}
                      </span>
                    )
                  )}
                </span>
              )}
              <span>
                {side.name}
                {side.seed && <span className="font-normal opacity-70"> ({side.seed})</span>}
              </span>
            </span>
            {legs ? (
              <span className="flex items-center gap-3">
                {legs.map((leg, n) => (
                  <Mono key={n} className={cn("text-xs opacity-70", TIP_COLUMN)}>
                    {(i === 0 ? leg.home : leg.away) ?? "–"}
                  </Mono>
                ))}
                <Mono className={cn("text-xs", TIP_COLUMN, side.winner && "font-semibold")}>{side.score ?? "–"}</Mono>
              </span>
            ) : (
              side.score !== null && (
                <Mono className={cn("text-xs", side.winner && "font-semibold")}>{side.scoreLabel ?? side.score}</Mono>
              )
            )}
          </span>
        ))}
        {tie.games && gameDays && (
          // The series behind the wins: each game's day and score, the winner's in bold.
          <span role="table" aria-label="The series, game by game" className="flex flex-col gap-0.5 border-t border-background/20 pt-1.5">
            {tie.games.map((game, n) => {
              const over = game.home !== null && game.away !== null;
              return (
                <span key={n} role="row" className={cn("flex items-center justify-between gap-4", !over && "opacity-70")}>
                  <span role="cell">
                    Game {n + 1}
                    {gameDays[n] && <span className="opacity-70"> · {gameDays[n]}</span>}
                  </span>
                  <span role="cell" className="flex items-center gap-1">
                    {over ? (
                      <>
                        <span className="opacity-70">{tie.home.code}</span>
                        <Mono className={cn("text-xs", game.home! > game.away! && "font-semibold")}>{game.home}</Mono>
                        <span aria-hidden>–</span>
                        <Mono className={cn("text-xs", game.away! > game.home! && "font-semibold")}>{game.away}</Mono>
                        <span className="opacity-70">{tie.away.code}</span>
                      </>
                    ) : (
                      "to play"
                    )}
                  </span>
                </span>
              );
            })}
          </span>
        )}
        {shootOut && tie.penalties && (
          <span className="opacity-70">
            {shootOut.name} won {Math.max(tie.penalties.home, tie.penalties.away)}–
            {Math.min(tie.penalties.home, tie.penalties.away)} on penalties
          </span>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/** One leg's column in a tie, and the aggregate's, the same in the heading and both sides. */
const LEG_COLUMN = "w-4 shrink-0 text-center";
const AGGREGATE_COLUMN = "w-6 shrink-0 text-right";
/** The tooltip's columns, wide enough for a day ("Dec 2"). */
const TIP_COLUMN = "w-10 shrink-0 text-right";

function BracketSide({
  side,
  decided,
  legs,
}: {
  side: DashboardBracketSide;
  decided: boolean;
  /** This side's goals in each leg of a home-and-away tie; null for one still to play. */
  legs?: Array<number | null>;
}): React.ReactElement {
  const lost = (decided && !side.winner) || side.tbd;
  return (
    <span className={cn("flex h-5 items-center gap-1 text-2xs", lost && "text-muted-foreground")}>
      {side.tbd ? null : side.photos !== undefined ? (
        // A fixed slot, seeded or not, so the names of a column line up.
        <Mono aria-hidden className="w-4 shrink-0 text-center text-2xs text-muted-foreground">
          {side.seed ?? ""}
        </Mono>
      ) : (
        <TeamBadge
          team={{ name: side.name, shortName: side.name, code: side.code, primaryColor: side.color, logoUrl: side.logoUrl }}
          size="sm"
          className={cn("size-4", lost && "opacity-60")}
        />
      )}
      <span className={cn("min-w-0 flex-1 truncate", side.winner && "font-semibold")}>
        {/* The tooltip is a pointer's; a screen reader gets the full name here. */}
        <span aria-hidden>{side.code}</span>
        <span className="sr-only">
          {side.name}
          {side.seed ? ` (seed ${side.seed})` : ""}
        </span>
      </span>
      {legs ? (
        <>
          {legs.map((goals, i) => (
            <Mono key={i} className={cn("text-2xs text-muted-foreground", LEG_COLUMN)}>
              <span aria-hidden>{goals ?? "–"}</span>
              <span className="sr-only">{goals === null ? `leg ${i + 1} to play, ` : `leg ${i + 1}: ${goals}, `}</span>
            </Mono>
          ))}
          <Mono className={cn("text-2xs", AGGREGATE_COLUMN, side.winner && "font-semibold")}>
            <span className="sr-only">aggregate </span>
            {side.score ?? "–"}
          </Mono>
        </>
      ) : (
        side.score !== null && (
          <Mono className={cn("text-2xs", side.winner && "font-semibold")}>{side.scoreLabel ?? side.score}</Mono>
        )
      )}
    </span>
  );
}
