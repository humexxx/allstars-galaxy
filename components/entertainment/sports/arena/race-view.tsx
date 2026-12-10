"use client";

import { RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { tabledSessions, type RaceView as RaceViewId } from "@/lib/sports/arena-detail";
import { raceSessions, SESSION_LABEL, weekendNow } from "@/lib/sports/f1-weekend";
import { cn } from "@/lib/utils";
import type { F1ClassificationRow, F1Driver, F1Race, F1SessionResult } from "@/types/sports";

import { F1CircuitOutline } from "../f1-circuit-outline";
import { racePlace, raceWhen, SprintBadge } from "../f1-race-labels";
import { ClassificationTable, Mark, SessionResults } from "../f1-race-page";
import { Podium, SessionList } from "../f1-race-parts";
import { StatusPill } from "../shared/status-pill";
import { useMatchTime } from "../shared/time-zone-context";
import { useNow } from "../use-now";

function Block({ title, children }: { title: string; children: ReactNode }): React.ReactElement {
  return (
    <section className="flex flex-col gap-2">
      <Eyebrow asChild>
        <h2>{title}</h2>
      </Eyebrow>
      {children}
    </section>
  );
}

/**
 * One section of a race at a time. Overview: the circuit, what is on or
 * next, the podium once there is one, the weekend's timetable. Sessions:
 * each session's order. Classification: a finished race's whole field.
 */
export function RaceView({
  view,
  race,
  drivers,
  classification,
  sessions,
  current,
}: {
  view: RaceViewId;
  race: F1Race;
  drivers: F1Driver[];
  /** A finished race's whole field, or null when it is not in yet. */
  classification?: F1ClassificationRow[] | null;
  sessions: F1SessionResult[];
  /** The race on now or next. */
  current: boolean;
}): React.ReactElement {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const [retried, setRetried] = useState(false);
  const format = useMatchTime();
  const now = useNow();

  if (view === "sessions") {
    return <SessionResults sessions={tabledSessions(race, sessions)} drivers={drivers} />;
  }

  if (view === "classification") {
    return (
      <>
        {classification ? (
          <ClassificationTable rows={classification} />
        ) : (
          <Alert>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              The classification isn&apos;t available yet
              <Button
                variant="outline"
                size="sm"
                aria-disabled={retrying || undefined}
                onClick={() => {
                  if (retrying) return;
                  setRetried(true);
                  startRetry(() => router.refresh());
                }}
              >
                <RotateCw className={cn(retrying && "motion-safe:animate-spin")} /> Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}
        <span role="status" className="sr-only">
          {retrying ? "Checking for the classification…" : retried && !classification ? "Still not available" : ""}
        </span>
      </>
    );
  }

  const state = current && now !== null ? weekendNow(race, now) : {};
  const session = state.live ?? state.next;
  const hasMarks = race.pole || race.fastestLap || race.sprintWinner;
  const weekend = raceSessions(race).length > 0 && (
    <Block title="Weekend">
      <div className="rounded-lg border bg-card px-3">
        <SessionList race={race} format={format} now={now} results={sessions} drivers={drivers} />
      </div>
    </Block>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 text-center">
          <F1CircuitOutline
            circuitId={race.circuitId}
            className="h-auto max-h-44 w-full max-w-72 text-foreground sm:max-h-none"
          />
          <div className="flex flex-col items-center gap-2">
            <Text variant="muted">{racePlace(race)}</Text>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {session ? (
                <StatusPill
                  status={state.live ? "live" : "upcoming"}
                  label={`${state.live ? "On track" : "Next"} · ${SESSION_LABEL[session.kind]}`}
                />
              ) : (
                <StatusPill status={race.status} />
              )}
              {race.sprint && <SprintBadge />}
            </div>
            <Mono className="text-sm">{session ? format.dayTime(session.startsAt) : raceWhen(race, format)}</Mono>
          </div>
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-6">
        {!race.podium && weekend}
        {race.podium && (
          <Block title="Podium">
            <div className="rounded-lg border bg-card p-1">
              <Podium race={race} drivers={drivers} />
            </div>
          </Block>
        )}
        {hasMarks && (
          <dl className={cn("grid gap-2", race.sprintWinner ? "grid-cols-3" : "grid-cols-2")}>
            {race.pole && <Mark label="Pole" code={race.pole.code} detail={race.pole.time} />}
            {race.fastestLap && (
              <Mark
                label="Fastest lap"
                code={race.fastestLap.code}
                detail={[race.fastestLap.time, race.fastestLap.lap && `Lap ${race.fastestLap.lap}`]
                  .filter(Boolean)
                  .join(" · ")}
              />
            )}
            {race.sprintWinner && <Mark label="Sprint" code={race.sprintWinner.code} detail={race.sprintWinner.team} />}
          </dl>
        )}
        {race.podium && weekend}
      </div>
    </div>
  );
}
