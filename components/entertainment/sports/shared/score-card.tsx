"use client";

import { Tv } from "lucide-react";

import { Eyebrow, Mono } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { Match, Team } from "@/types/sports";

import { GameHighlightsButton } from "./game-highlights";
import { TeamBadge } from "./team-badge";
import { TeamPick } from "./team-pick";
import { useMatchTime } from "./time-zone-context";

type ScoreCardProps = {
  match: Match;
  teams: Map<string, Team>;
  /** `li` for a card in a list, so a card with a team missing leaves no empty item. */
  as?: "div" | "li";
  /** Under a heading that already names the day: the card leaves it out. */
  hideDay?: boolean;
  /** Under a heading that already names the stage every card of the day shares. */
  hideStage?: boolean;
  className?: string;
};

const FINISHED = new Set<Match["status"]>(["ft", "aet", "pen"]);

/** The status code, or null for a fixture (which shows its date instead). */
function formatStatus(match: Match): string | null {
  if (match.statusText && match.status !== "scheduled") return match.statusText.short;
  switch (match.status) {
    case "ft":
      return "FT";
    case "aet":
      return "AET";
    case "pen":
      return match.penalties
        ? `PEN ${match.penalties.home}–${match.penalties.away}`
        : "PEN";
    case "live":
      return match.minute ? `${match.minute}'` : "Live";
    case "scheduled":
      return null;
    case "postponed":
      return "PPD";
    case "cancelled":
      return "CAN";
  }
}

/** The status in words: a listener hears "FT" as two letters and "CAN" as "can". */
function spokenStatus(match: Match): string | null {
  if (match.statusText && match.status !== "scheduled") return match.statusText.spoken;
  switch (match.status) {
    case "ft":
      return "Full time";
    case "aet":
      return "After extra time";
    case "pen":
      return match.penalties
        ? `Penalties ${match.penalties.home}–${match.penalties.away}`
        : "Penalties";
    case "live":
      return match.minute ? `Live, minute ${match.minute}` : "Live";
    case "scheduled":
      return null;
    case "postponed":
      return "Postponed";
    case "cancelled":
      return "Cancelled";
  }
}

export function ScoreCard({
  match,
  teams,
  as: Root = "div",
  hideDay = false,
  hideStage = false,
  className,
}: ScoreCardProps): React.ReactElement | null {
  const format = useMatchTime();
  const home = teams.get(match.homeTeamId);
  const away = teams.get(match.awayTeamId);
  if (!home || !away) return null;

  // Level after 120 minutes, the shoot-out decides who goes through.
  const [homeFor, awayFor] =
    match.homeScore !== null &&
    match.awayScore !== null &&
    match.homeScore === match.awayScore &&
    match.penalties
      ? [match.penalties.home, match.penalties.away]
      : [match.homeScore, match.awayScore];
  const homeWon = homeFor !== null && awayFor !== null && homeFor > awayFor;
  const awayWon = homeFor !== null && awayFor !== null && awayFor > homeFor;
  const isLive = match.status === "live";
  const scheduled = match.status === "scheduled";
  const status = formatStatus(match);

  return (
    <Root
      className={cn(
        "relative grid grid-cols-[1fr_auto] items-center gap-3 rounded-lg border bg-card px-3 py-2.5",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        {match.stageLabel && !hideStage && (
          <Eyebrow size="sm" className="truncate">
            {match.stageLabel}
          </Eyebrow>
        )}
        <TeamRow
          team={home}
          score={match.homeScore}
          isWinner={homeWon}
          redCard={match.homeRedCard}
          dim={awayWon && !isLive}
          scheduled={scheduled}
        />
        <TeamRow
          team={away}
          score={match.awayScore}
          isWinner={awayWon}
          redCard={match.awayRedCard}
          dim={homeWon && !isLive}
          scheduled={scheduled}
        />
      </div>
      {/* Status code over the day for a result, the day over the kickoff
          time for a fixture — one shape, so a list of cards reads down one
          column. A fixed width keeps the divider in the same place on every
          card of a list. */}
      <div className="flex min-w-16 flex-col items-end justify-center gap-0.5 border-l pl-3 text-right max-sm:min-w-18">
        {status !== null && (
          // Live in the team names' colour, which a 10px green word is too
          // faint for; the green is the dot's.
          <span
            className={cn(
              "inline-flex items-center gap-1 text-2xs font-medium text-muted-foreground",
              isLive && "text-foreground",
            )}
          >
            {isLive && (
              <span aria-hidden className="size-2 rounded-full bg-success motion-safe:animate-pulse" />
            )}
            <span aria-hidden>{status}</span>
            <span className="sr-only">{spokenStatus(match)}</span>
          </span>
        )}
        {!isLive && !hideDay && (
          <Mono className="text-2xs text-muted-foreground">{format.shortDay(match.kickoff)}</Mono>
        )}
        {scheduled && <Mono className="text-xs text-foreground">{format.time(match.kickoff)}</Mono>}
        {(scheduled || isLive) && match.broadcasts?.length ? (
          <Channels names={match.broadcasts} />
        ) : null}
        {/* Nothing outside a league whose games have clips (`HighlightsSport`). */}
        {FINISHED.has(match.status) && (
          <GameHighlightsButton
            game={{
              id: match.id,
              kickoff: match.kickoff,
              home: home.name,
              away: away.name,
              title: `${home.shortName} vs ${away.shortName}`,
            }}
          />
        )}
      </div>
    </Root>
  );
}

/** A name too wide for the column under the time, as the channel brands itself. */
const SHORT_CHANNEL: Record<string, string> = { "Prime Video": "Prime" };

/**
 * Where to watch, under the time: the first channel (TV before streaming),
 * every one of them in its title and for a screen reader. As wide as the
 * column and never wider (`w-0 min-w-full`), so a long name is cut rather
 * than moving this card's divider off its neighbours'.
 */
function Channels({ names }: { names: string[] }): React.ReactElement {
  const all = names.join(", ");
  return (
    <span
      title={`On ${all}`}
      className="flex w-0 min-w-full items-center justify-end gap-0.5 text-2xs text-muted-foreground"
    >
      <Tv aria-hidden className="size-2.5 shrink-0" />
      {/* In the team names' colour: the one line of the column worth spotting. */}
      <span aria-hidden className="truncate text-foreground">
        {SHORT_CHANNEL[names[0]] ?? names[0]}
      </span>
      <span className="sr-only">On {all}</span>
    </span>
  );
}

function TeamRow({
  team,
  score,
  isWinner,
  redCard,
  dim,
  scheduled,
}: {
  team: Team;
  score: number | null;
  isWinner: boolean;
  redCard?: boolean;
  dim?: boolean;
  scheduled?: boolean;
}): React.ReactElement {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 text-sm",
        dim && "text-muted-foreground",
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <TeamPick team={team}>
          <TeamBadge team={team} size="sm" />
          <span className={cn("min-w-0 truncate", isWinner && "font-semibold")}>
            {team.shortName}
          </span>
        </TeamPick>
        {redCard && (
          <span role="img" className="h-3 w-2 rounded-xs bg-destructive" aria-label="Red card" />
        )}
      </div>
      {!scheduled && score !== null && (
        <Mono
          className={cn(
            "shrink-0 text-sm tabular-nums",
            isWinner ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {score}
        </Mono>
      )}
    </div>
  );
}
