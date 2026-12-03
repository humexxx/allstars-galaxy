"use client";

import { createContext, useContext, useState, useTransition } from "react";
import { ExternalLink, Play } from "lucide-react";

import { getGameHighlightsAction } from "@/app/actions/sports";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { GameHighlight, HighlightSport, Match, Team } from "@/types/sports";

/**
 * The sport whose finished games have clips to watch, set by a league's view;
 * null (football, LoL) and a score card shows no button.
 */
export const HighlightsSport = createContext<HighlightSport | null>(null);

type Clips = { status: "idle" | "loading" } | { status: "failed" } | { status: "ready"; clips: GameHighlight[] };

/** 74 → "1:14". */
function clipLength(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
}

/**
 * "Watch" on a finished game: its highlight clips in a player, the recap
 * first. The clips are asked for when the player opens — a request a game
 * with the page would be dozens nobody watches.
 */
export function GameHighlightsButton({
  match,
  home,
  away,
}: {
  match: Match;
  home: Team;
  away: Team;
}): React.ReactElement | null {
  const sport = useContext(HighlightsSport);
  const [state, setState] = useState<Clips>({ status: "idle" });
  const [picked, setPicked] = useState<string | null>(null);
  const [, startLoad] = useTransition();
  if (!sport) return null;

  const load = (): void => {
    if (state.status === "loading" || state.status === "ready") return;
    setState({ status: "loading" });
    startLoad(async () => {
      const result = await getGameHighlightsAction({
        sport,
        gameId: match.id,
        kickoff: match.kickoff,
        home: home.name,
        away: away.name,
      });
      setState(result.success ? { status: "ready", clips: result.data } : { status: "failed" });
    });
  };

  const clips = state.status === "ready" ? state.clips : [];
  const playing = clips.find((c) => c.id === picked) ?? clips[0];
  const game = `${home.shortName} vs ${away.shortName}`;

  return (
    <Dialog onOpenChange={(open) => (open ? load() : setPicked(null))}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs" aria-label={`Watch highlights: ${game}`}>
          <Play aria-hidden className="fill-current" />
          Watch
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{game}</DialogTitle>
          <DialogDescription>Highlights from ESPN</DialogDescription>
        </DialogHeader>

        {state.status !== "ready" && state.status !== "failed" && <Skeleton className="aspect-video w-full rounded-lg" />}
        {state.status === "failed" && (
          <Text variant="muted" role="alert">
            The highlights could not be loaded. Close this and try again.
          </Text>
        )}
        {state.status === "ready" && !playing && (
          <Text variant="muted">ESPN has not published highlights for this game yet.</Text>
        )}

        {playing && (
          <div className="flex min-w-0 flex-col gap-3">
            {playing.streamUrl || playing.videoUrl ? (
              // Keyed by clip: a new one starts from its own first frame.
              <video
                key={playing.id}
                controls
                autoPlay
                playsInline
                poster={playing.thumbnailUrl}
                aria-label={playing.headline}
                className="aspect-video w-full rounded-lg bg-black"
              >
                {playing.streamUrl && <source src={playing.streamUrl} type="application/vnd.apple.mpegurl" />}
                {playing.videoUrl && <source src={playing.videoUrl} type="video/mp4" />}
              </video>
            ) : (
              playing.thumbnailUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- ESPN's media CDN; an allowlist breaks the day it moves.
                <img src={playing.thumbnailUrl} alt="" className="aspect-video w-full rounded-lg object-cover" />
              )
            )}
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 text-sm font-medium">{playing.headline}</span>
              {playing.pageUrl && (
                <Button variant="ghost" size="xs" asChild className="shrink-0">
                  <a href={playing.pageUrl} target="_blank" rel="noreferrer">
                    ESPN <ExternalLink aria-hidden />
                    <span className="sr-only">(opens espn.com in a new tab)</span>
                  </a>
                </Button>
              )}
            </div>
            {clips.length > 1 && (
              <ul role="list" aria-label="More clips" className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                {clips.map((clip) => (
                  <li key={clip.id}>
                    <button
                      type="button"
                      aria-current={clip.id === playing.id ? "true" : undefined}
                      onClick={() => setPicked(clip.id)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-3 rounded-md p-1.5 text-left text-xs transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                        clip.id === playing.id && "bg-muted font-medium"
                      )}
                    >
                      {clip.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- ESPN's media CDN, as above.
                        <img src={clip.thumbnailUrl} alt="" loading="lazy" className="aspect-video w-16 shrink-0 rounded-sm object-cover" />
                      ) : (
                        <span aria-hidden className="aspect-video w-16 shrink-0 rounded-sm bg-muted" />
                      )}
                      <span className="min-w-0 flex-1 truncate">{clip.headline}</span>
                      {clip.seconds !== undefined && (
                        <Mono className="shrink-0 text-2xs text-muted-foreground">{clipLength(clip.seconds)}</Mono>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
