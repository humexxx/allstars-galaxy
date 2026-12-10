"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/typography";
import type { TournamentView as TournamentViewId } from "@/lib/sports/arena-detail";
import { drawVariant, playLine, topSeeds } from "@/lib/sports/racquet";
import type { DrawState, RacquetSport, RacquetTournament } from "@/types/sports";

import { StatusPill } from "../shared/status-pill";
import { WinnerLine } from "../shared/winner-line";
import { DrawBody } from "../sports/racquet-draw";
import { TournamentCard, TournamentFacts } from "../sports/racquet-tournaments";

/** A tournament's overview (poster, facts, best seeds) or its whole draw. */
export function TournamentView({
  view,
  sport,
  tournament: t,
  draw,
  today,
}: {
  view: TournamentViewId;
  sport: RacquetSport;
  tournament: RacquetTournament;
  draw: DrawState;
  /** The reader's today, for "Starts in 5 days". */
  today: string;
}): React.ReactElement {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const variant = drawVariant(sport);
  const ready = draw.status === "ready" ? draw.draw : undefined;
  const champion = ready?.champion ?? t.champion;
  const runnerUp = ready?.runnerUp ?? t.runnerUp;

  if (view === "bracket") {
    const drawn = Boolean(ready && !ready.resultsHidden && ready.rounds.length > 0);
    return (
      <div className="@container flex flex-col gap-4">
        {t.status === "completed" && champion && drawn && (
          <WinnerLine winner={champion} beside={runnerUp && `def. ${runnerUp}`} />
        )}
        <DrawBody
          tournament={t}
          state={draw}
          variant={variant}
          retrying={retrying}
          onRetry={() => startRetry(() => router.refresh())}
        />
      </div>
    );
  }

  const now = playLine(t, ready?.rounds, today);
  const kinds = [t.tier, t.surface].filter((k): k is string => Boolean(k));
  return (
    <div className="@container">
      <TournamentCard tournament={t} seeds={ready ? topSeeds(ready) : []} variant={variant}>
        {(corner) => (
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {kinds.map((kind) => (
                  <Badge key={kind} variant="outline">
                    {kind}
                  </Badge>
                ))}
                <StatusPill status={t.status} />
              </div>
              {corner}
            </div>
            <TournamentFacts tournament={{ ...t, champion, runnerUp }} variant={variant} />
            {now && (
              <Text as="p" weight="medium">
                {now}
              </Text>
            )}
            {draw.status === "pending" && (
              <Text as="p" variant="muted">
                The draw is made closer to the start. It will be in the Bracket section.
              </Text>
            )}
          </div>
        )}
      </TournamentCard>
    </div>
  );
}
