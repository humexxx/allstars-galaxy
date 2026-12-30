"use client";

import { createContext, useContext, useState, useTransition } from "react";
import { ExternalLink, Play } from "lucide-react";

import { getGameHighlightsAction } from "@/app/actions/sports";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { storyImageLoader } from "@/lib/sports/story-image";
import { cn } from "@/lib/utils";
import type { GameHighlight, GameHighlights, HighlightSource } from "@/types/sports";

/**
 * Where the finished games under it have clips to watch, set by a league's
 * view; null (most of football, LoL) and a score card shows no button.
 */
export const HighlightsSport = createContext<HighlightSource | null>(null);

/** The game to watch: ESPN's id for it (`Match.highlightsId`), its start and what to call it. */
export type WatchableGame = { eventId: string; kickoff: string; title: string };

type Loaded = { status: "idle" | "loading" } | { status: "failed" } | { status: "ready"; highlights: GameHighlights };

/** A play's still at three times its 56px, or the original if ESPN will not resize it. */
function ClipThumb({ src }: { src: string }): React.ReactElement {
  const [direct, setDirect] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ESPN's media CDN; an allowlist breaks the day it moves.
    <img
      src={direct ? src : storyImageLoader({ src, width: 168 })}
      alt=""
      loading="lazy"
      onError={() => setDirect(true)}
      className="aspect-video w-14 shrink-0 rounded-sm object-cover"
    />
  );
}

/** 74 → "1:14". */
function clipLength(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
}

/** "Rubén García scores in the 63'" → 63. */
const MINUTE = /\b(\d{1,3})(?:\+\d+)?['′]/;

/** The nearest two marks may sit, as a share of the line: a mark is a finger wide. */
const MIN_GAP = 7;

/**
 * When a play's marker lands on the timeline: once the line has grown most of
 * the way, then one after another, start to final.
 */
export function momentDelay(index: number): number {
  return 200 + index * 60;
}

/**
 * Where each play sits along the game, 0–100, in order. A headline that names
 * its minute is placed by it. Otherwise by when ESPN published the clip,
 * between the first play and the recap, which comes out as the game ends:
 * minutes after the play itself, so the spacing is the game's and the exact
 * spot is not. Marks that would touch are nudged apart.
 */
export function momentPositions(moments: GameHighlight[], recap: GameHighlight | null): number[] {
  const minutes = moments.map((m) => MINUTE.exec(m.headline)?.[1]).map((m) => (m ? Number(m) : null));
  const times = moments.map((m) => (m.publishedAt ? Date.parse(m.publishedAt) : null));
  let raw: number[];
  if (minutes.every((m): m is number => m !== null)) {
    const full = Math.max(90, ...minutes);
    raw = minutes.map((m) => (m / full) * 100);
  } else if (times.every((t): t is number => t !== null) && moments.length > 0) {
    const first = Math.min(...times);
    const end = Math.max(...times, recap?.publishedAt ? Date.parse(recap.publishedAt) : 0);
    const span = Math.max(end - first, 1);
    // The first play is not the first minute: it starts a little way in.
    raw = times.map((t) => 8 + ((t - first) / span) * 86);
  } else {
    raw = moments.map((_, i) => ((i + 1) / (moments.length + 1)) * 100);
  }
  const gap = Math.min(MIN_GAP, 92 / Math.max(moments.length, 1));
  const placed: number[] = [];
  for (const at of raw) placed.push(Math.max(at, (placed.at(-1) ?? 4 - gap) + gap));
  // Pushed past the end by the nudging: bring the tail back in, keeping the gaps.
  for (let i = placed.length - 1, limit = 96; i >= 0; i--, limit -= gap) placed[i] = Math.min(placed[i], limit);
  return placed;
}

/**
 * "Watch" on a finished game: the recap of the whole game in a player, and
 * under it the game as a line with each single play ESPN cut marked where it
 * happened — picking one plays it, and the recap is one press back. Read when
 * the player opens: a request a game with the page would be dozens nobody
 * watches. Shown only for a game whose recap is out (`Match.highlightsId`).
 */
export function GameHighlightsButton({
  game,
  source: given,
  className,
}: {
  game: WatchableGame;
  /** The league, where no view above sets it (a dashboard card). */
  source?: HighlightSource;
  className?: string;
}): React.ReactElement | null {
  const context = useContext(HighlightsSport);
  const source = given ?? context;
  const [state, setState] = useState<Loaded>({ status: "idle" });
  const [picked, setPicked] = useState<string | null>(null);
  const [, startLoad] = useTransition();
  if (!source) return null;

  const load = (): void => {
    if (state.status === "loading" || state.status === "ready") return;
    setState({ status: "loading" });
    startLoad(async () => {
      const result = await getGameHighlightsAction({ ...source, eventId: game.eventId, kickoff: game.kickoff });
      setState(result.success ? { status: "ready", highlights: result.data } : { status: "failed" });
    });
  };

  const { recap, moments } = state.status === "ready" ? state.highlights : { recap: null, moments: [] };
  const playing = moments.find((c) => c.id === picked) ?? recap ?? moments[0];
  const positions = momentPositions(moments, recap);

  return (
    <Dialog onOpenChange={(open) => (open ? load() : setPicked(null))}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs" className={className} aria-label={`Watch highlights: ${game.title}`}>
          <Play aria-hidden className="fill-current" />
          Watch
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{game.title}</DialogTitle>
          <DialogDescription>Highlights from ESPN</DialogDescription>
        </DialogHeader>

        {state.status !== "ready" && state.status !== "failed" && <Skeleton className="aspect-video w-full rounded-lg" />}
        {state.status === "failed" && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Text variant="muted" role="alert">
              The highlights could not be loaded.
            </Text>
            <Button variant="outline" size="sm" onClick={load}>
              Retry
            </Button>
          </div>
        )}
        {state.status === "ready" && !playing && (
          <Text variant="muted">ESPN has taken this game&apos;s highlights down.</Text>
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
              <span className="flex min-w-0 flex-col">
                <Eyebrow size="sm">{playing.id === recap?.id ? "The whole game" : "One play"}</Eyebrow>
                <span className="text-sm font-medium">{playing.headline}</span>
              </span>
              {playing.pageUrl && (
                <Button variant="ghost" size="xs" asChild className="shrink-0">
                  <a href={playing.pageUrl} target="_blank" rel="noreferrer">
                    ESPN <ExternalLink aria-hidden />
                    <span className="sr-only">(opens espn.com in a new tab)</span>
                  </a>
                </Button>
              )}
            </div>

            {moments.length > 0 && (
              <section aria-label="Key moments" className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <Eyebrow size="sm">Key moments</Eyebrow>
                  {recap && (
                    <Button
                      variant={playing.id === recap.id ? "secondary" : "outline"}
                      size="xs"
                      aria-pressed={playing.id === recap.id}
                      onClick={() => setPicked(null)}
                    >
                      <Play aria-hidden className="fill-current" />
                      Whole game
                      {recap.seconds !== undefined && <Mono className="text-2xs">{clipLength(recap.seconds)}</Mono>}
                    </Button>
                  )}
                </div>
                {/* The game as a line, start to finish: each play where it happened. */}
                <div className="relative mx-3 h-8">
                  <span
                    aria-hidden
                    className="chart-grow absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-border"
                  />
                  {moments.map((clip, i) => (
                    <button
                      key={clip.id}
                      type="button"
                      title={clip.headline}
                      aria-label={`Play ${i + 1}: ${clip.headline}`}
                      aria-current={clip.id === playing.id ? "true" : undefined}
                      onClick={() => setPicked(clip.id)}
                      style={{ left: `${positions[i]}%`, "--chart-at": `${momentDelay(i)}ms` } as React.CSSProperties}
                      className={cn(
                        "chart-pop absolute top-1/2 grid size-6 -translate-1/2 cursor-pointer place-items-center rounded-full border bg-background tabular-nums text-2xs motion-safe:transition-[scale,background-color,border-color,color] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                        clip.id === playing.id
                          ? "scale-110 border-transparent bg-primary-fill text-primary-foreground"
                          : "hover:border-foreground/25 hover:bg-muted"
                      )}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
                <div aria-hidden className="flex justify-between text-2xs text-muted-foreground">
                  <span>Start</span>
                  <span>Final</span>
                </div>
                <ol className="flex max-h-40 flex-col gap-0.5 overflow-y-auto">
                  {moments.map((clip, i) => (
                    <li key={clip.id}>
                      <button
                        type="button"
                        aria-current={clip.id === playing.id ? "true" : undefined}
                        onClick={() => setPicked(clip.id)}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-2.5 rounded-md p-1.5 text-left text-xs transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                          clip.id === playing.id && "bg-muted font-medium"
                        )}
                      >
                        <Mono aria-hidden className="w-4 shrink-0 text-center text-2xs text-muted-foreground">
                          {i + 1}
                        </Mono>
                        {clip.thumbnailUrl ? (
                          <ClipThumb src={clip.thumbnailUrl} />
                        ) : (
                          <span aria-hidden className="aspect-video w-14 shrink-0 rounded-sm bg-muted" />
                        )}
                        <span className="min-w-0 flex-1 truncate">{clip.headline}</span>
                        {clip.seconds !== undefined && (
                          <Mono className="shrink-0 text-2xs text-muted-foreground">{clipLength(clip.seconds)}</Mono>
                        )}
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
