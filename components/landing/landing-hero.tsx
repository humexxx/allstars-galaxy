import Link from "next/link";
import { ArrowRight, CalendarDays, ChartCandlestick, Kanban, Plane, TrendingUp, Trophy } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Heading, Mono, Text } from "@/components/ui/typography";

import {
  BoardVignette,
  BracketVignette,
  NetWorthVignette,
  TradingVignette,
  TripVignette,
} from "./landing-vignettes";
import { LIVE_MODULES, countWord } from "./modules";

/**
 * The hero is the product's own first screen: the headline, then a day's
 * dashboard as its members see it — net worth, today's board, the month's
 * trading, the next trip, the game on tonight. Sample numbers, real shapes.
 */
export function LandingHero({ signupsOpen }: { signupsOpen: boolean }): React.ReactElement {
  return (
    <section className="relative overflow-hidden">
      {/* One soft glow behind the headline; everything else is flat. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-96"
        style={{
          background:
            "radial-gradient(50% 100% at 50% 0%, color-mix(in oklch, var(--primary) 16%, transparent) 0%, transparent 100%)",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-6 pt-12 pb-12 text-center sm:pt-28">
        <Link
          href="#modules"
          className="mx-auto mb-8 inline-flex items-center gap-2 rounded-full bg-card px-4 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <span className="inline-block size-1.5 rounded-full bg-success" />
          Private beta · {countWord(LIVE_MODULES.length)} modules in one orbit
          <ArrowRight className="size-3" />
        </Link>

        <Heading level="display" className="mx-auto max-w-4xl">
          Money and time,
          <br />
          in one orbit.
        </Heading>

        <Text variant="lead" className="mx-auto mt-6 max-w-2xl text-balance">
          One calm place for what you own, what you plan, what you do this week and where you go next — and for the
          game on tonight.
        </Text>

        {/* Stacked on a phone, the two buttons are one width — sized to
            their words they read as a big and a small button. */}
        <div className="mx-auto mt-10 flex max-w-xs flex-col gap-3 sm:max-w-none sm:flex-row sm:items-center sm:justify-center">
          <Link
            href={signupsOpen ? "/signup" : "/login"}
            className="inline-flex h-12 items-center justify-center rounded-full bg-primary-fill px-7 text-sm font-medium text-primary-foreground transition hover:bg-primary-fill/90"
          >
            {signupsOpen ? "Get started" : "Log in"}
            <ArrowRight className="ml-1 size-4" />
          </Link>
          <a
            href="#modules"
            className="inline-flex h-12 items-center justify-center rounded-full bg-card px-7 text-sm font-medium text-foreground transition hover:bg-accent"
          >
            See the modules
          </a>
        </div>

        <Text variant="small" className="mt-6">
          {signupsOpen
            ? "Free during beta · No credit card · Your data stays yours"
            : "Private beta · Not taking new accounts right now · Your data stays yours"}
        </Text>
      </div>

      {/* The dashboard, drawn: a frame of tone holding the day's tiles. */}
      <div className="relative mx-auto max-w-6xl px-4 pb-12 sm:px-6 sm:pb-24">
        <div className="rounded-3xl bg-card p-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-6 motion-safe:duration-700 sm:p-4">
          <div className="flex items-center justify-between px-3 pt-2 pb-4 sm:px-4">
            <span className="text-lg font-semibold tracking-tight sm:text-xl">Good evening</span>
            <span className="text-xs text-muted-foreground">Sample numbers</span>
          </div>
          <div
            className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-6"
            // The card is still rising when the page loads: its charts start as it lands.
            style={{ "--chart-delay": "350ms" } as React.CSSProperties}
          >
            <Tile className="sm:col-span-2 lg:col-span-4" icon={TrendingUp} title="Net worth">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <Mono className="text-3xl font-semibold text-success sm:text-4xl">$284,150</Mono>
                <Badge variant="success" className="tabular-nums">
                  +$4,320 · vs Nov
                </Badge>
              </div>
              <NetWorthVignette className="mt-3 h-32 sm:h-40" />
              <div className="mt-2 flex justify-between text-xs text-muted-foreground">
                <span>History</span>
                <span>Today</span>
                <span>Forecast</span>
              </div>
            </Tile>
            <Tile className="lg:col-span-2" icon={Kanban} title="Today's board">
              <BoardVignette />
              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="chart-grow h-full w-1/4 rounded-full bg-primary" />
              </div>
              <Text variant="small" className="mt-2">
                1 of 4 done
              </Text>
            </Tile>
            <Tile className="lg:col-span-2" icon={ChartCandlestick} title="Trading · December">
              <div className="flex items-baseline gap-2">
                <Mono className="text-xl font-semibold text-success">+$5,188</Mono>
                <span className="text-xs text-muted-foreground">80% green days</span>
              </div>
              <TradingVignette className="mt-3" />
            </Tile>
            <Tile className="lg:col-span-2" icon={Plane} title="Lisbon · in 12 days">
              <TripVignette />
              <div className="mt-3 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <CalendarDays className="size-3.5" /> Oct 26 – 30
                </span>
                <Mono className="text-sm font-semibold">$1,985</Mono>
              </div>
            </Tile>
            <Tile className="lg:col-span-2" icon={Trophy} title="Champions League">
              <BracketVignette />
              <Text variant="small" className="mt-3">
                Final · Sat 1:00 PM
              </Text>
            </Tile>
          </div>
        </div>
      </div>
    </section>
  );
}

function Tile({
  icon: Icon,
  title,
  className,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  className?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div aria-hidden className={`flex min-w-0 flex-col rounded-2xl bg-background p-4 text-left sm:p-5 ${className ?? ""}`}>
      <span className="mb-3 flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4 text-muted-foreground" />
        {title}
      </span>
      {children}
    </div>
  );
}
