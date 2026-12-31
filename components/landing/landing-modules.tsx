import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";

import {
  BoardVignette,
  BracketVignette,
  CaloriesVignette,
  HabitVignette,
  NetWorthVignette,
  PortfolioVignette,
  TradingVignette,
  TripVignette,
} from "./landing-vignettes";
import { DrawOnView } from "./draw-on-view";
import { LANDING_MODULES, LIVE_MODULES, SOON_MODULES, countWord } from "./modules";

/**
 * How each module sits in the mosaic, by its nav name: the drawing that shows
 * it, and how wide its tile is on the six-column grid. The rows are 2+4, 2+4,
 * 3+3, 4+2. A module added to `modules.ts` without an entry here still gets a
 * tile — half a row, words only — until it has a drawing.
 */
export const MODULE_TILES: Record<string, { span: string; vignette: React.ReactElement }> = {
  Portfolio: { span: "lg:col-span-2", vignette: <PortfolioVignette /> },
  Plans: { span: "lg:col-span-4", vignette: <NetWorthVignette className="h-32" /> },
  "Trading Journal": { span: "lg:col-span-2", vignette: <TradingVignette /> },
  Board: { span: "lg:col-span-4", vignette: <BoardVignette fuller /> },
  "Road Paths": { span: "lg:col-span-3", vignette: <HabitVignette /> },
  "Travel Planner": { span: "lg:col-span-3", vignette: <TripVignette /> },
  Sports: { span: "lg:col-span-4", vignette: <BracketVignette /> },
  Calories: { span: "lg:col-span-2", vignette: <CaloriesVignette /> },
};

function moduleCount(): string {
  const live = countWord(LIVE_MODULES.length);
  const soon = SOON_MODULES.length > 0 ? `, ${countWord(SOON_MODULES.length)} on the way` : "";
  return `${live.charAt(0).toUpperCase()}${live.slice(1)} modules live today${soon}.`;
}

/** The modules as a mosaic: each tile says what the module does and draws it. */
export function LandingModules(): React.ReactElement {
  return (
    <section id="modules" className="py-12 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl px-2">
          <Eyebrow>The modules</Eyebrow>
          <Heading level="h2" className="mt-3">
            One galaxy. Many orbits.
          </Heading>
          <Text variant="lead" className="mt-4">
            {moduleCount()} Each is useful on its own, and better beside the others.
          </Text>
          <Link
            href="/modules"
            className="mt-6 inline-flex h-10 items-center gap-1.5 rounded-full bg-card px-5 text-sm font-medium transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            See everything each one does
            <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </div>

        <div className="mt-10 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-6">
          {LANDING_MODULES.map((module) => {
            const { icon: Icon, title, description, area } = module;
            const tile = MODULE_TILES[module.name];
            const isSoon = module.status === "soon";
            const body = (
              <div
                className={cn(
                  "group flex h-full flex-col gap-5 rounded-3xl bg-card p-6 transition-colors sm:p-7",
                  !isSoon && "hover:bg-accent"
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Icon className="size-4" aria-hidden />
                      {area}
                    </span>
                    <div className="flex items-center gap-2">
                      <Heading level="h4" as="h3">
                        {title}
                      </Heading>
                      {isSoon && <Badge variant="secondary">Soon</Badge>}
                    </div>
                  </div>
                  {!isSoon && (
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-background text-muted-foreground transition-colors group-hover:text-foreground">
                      <ArrowUpRight className="size-4" aria-hidden />
                    </span>
                  )}
                </div>
                <Text variant="muted" className="max-w-prose leading-relaxed">
                  {description}
                </Text>
                {tile && <DrawOnView className="mt-auto rounded-2xl bg-background p-4">{tile.vignette}</DrawOnView>}
              </div>
            );
            const span = cn("sm:col-span-1", tile?.span ?? "lg:col-span-3");

            if (module.status === "soon") {
              return (
                <div key={title} className={span}>
                  {body}
                </div>
              );
            }
            return (
              <Link
                key={title}
                href={module.href}
                className={cn("rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-ring", span)}
              >
                {body}
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
