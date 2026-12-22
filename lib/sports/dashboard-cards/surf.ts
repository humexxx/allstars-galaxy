import { formatDayRange } from "@/lib/utils/date";
import type { DashboardBracket, DashboardSportCard, DashboardTableRow, SurfData, SurfDraw } from "@/types/sports";

import {
  BRACKET_ROUNDS,
  BRACKET_TIES,
  CARD_ROWS,
  fitsCard,
  leadEvent,
  utcClock,
  type CardBase,
  type CardClock,
} from "./shared";

/** The stop just won, on now, else next, and the tour's rankings: the racquet card's shape. */
export function surfCard(base: CardBase, data: SurfData, clock: CardClock = utcClock()): DashboardSportCard {
  const stop = leadEvent(data.events, (e) => e.winner, clock);
  // The feed carries one draw; it is the lead stop's only while that stop is the one on or last surfed.
  const draw = stop && stop.status !== "upcoming" && data.draw?.eventId === stop.id ? data.draw : undefined;
  const bracket = stop && draw ? surfBracket(stop.name, draw) : undefined;
  const champion = draw?.rounds.at(-1)?.heats.at(-1)?.surfers.find((s) => s.place === 1 && s.athleteId);
  // Once every stop of the season is surfed the rankings are final, and their
  // first row is the world champion: nothing on the card said so.
  const ofSeason = data.events.filter((e) => e.startDate.startsWith(String(data.season)));
  const over = ofSeason.length > 0 && ofSeason.every((e) => e.status === "completed");
  const titleHolder = over ? data.rankings[0]?.name : undefined;
  return {
    ...base,
    context: titleHolder ? `${data.season} champion · ${titleHolder}` : "Championship Tour",
    event: stop
      ? {
          name: stop.name,
          detail: [stop.location, formatDayRange(stop.startDate, stop.endDate)].join(" · "),
          status: stop.status,
          ...(stop.status === "completed" && { winner: stop.winner, runnerUp: stop.runnerUp }),
          ...(stop.status === "completed" &&
            champion && {
              winnerFace: {
                id: champion.athleteId!,
                name: "",
                shortName: champion.name,
                code: "",
                logoUrl: champion.imageUrl,
              },
            }),
        }
      : undefined,
    matches: [],
    bracket,
    tables: [
      {
        id: "wsl",
        label: titleHolder ? `${data.season} final rankings` : "Rankings",
        rows: data.rankings.slice(0, CARD_ROWS).map(
          (r): DashboardTableRow => ({
            position: r.position,
            name: r.name,
            image: r.imageUrl ? { url: r.imageUrl, kind: "photo" } : undefined,
            value: r.points.toLocaleString("en-US"),
          })
        ),
      },
    ].filter((t) => t.rows.length > 0),
  };
}

/**
 * A stop's closing rounds for its card: the last heats that are one surfer
 * against another, each by surname with the heat total (the two best waves).
 * Earlier rounds put three or four in the water, which a tie's two rows
 * cannot say, and a heat whose surfers are still seeds' places is left out.
 */
function surfBracket(name: string, draw: SurfDraw): DashboardBracket | undefined {
  // Until the heats are one against one and down to the last eight, the rankings stand alone.
  const on = draw.rounds.find((r) => r.heats.some((h) => h.status !== "completed"));
  if (on && (on.heats.length > BRACKET_TIES || on.heats.some((h) => h.surfers.length !== 2))) return undefined;
  const rounds = draw.rounds
    .map((round) => ({
      label: round.label,
      ties: round.heats.flatMap((heat) => {
        const [a, b] = heat.surfers;
        if (heat.surfers.length !== 2 || !a.athleteId || !b.athleteId) return [];
        const entrant = (s: typeof a): DashboardBracket["rounds"][number]["ties"][number]["home"] => ({
          name: s.name,
          code: s.name.split(" ").at(-1) ?? s.name,
          score: s.score,
          scoreLabel: s.score?.toFixed(2),
          winner: s.place === 1,
          photos: [s.imageUrl ?? null],
        });
        return [{ id: heat.id, home: entrant(a), away: entrant(b), decided: heat.status === "completed" }];
      }),
    }))
    .filter(fitsCard)
    .slice(-BRACKET_ROUNDS);
  return rounds.length > 0 ? { label: `${name} heats`, short: "Heats", rounds } : undefined;
}
