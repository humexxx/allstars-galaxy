import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";

import { LandingCta } from "@/components/landing/landing-cta";
import { LandingFooter } from "@/components/landing/landing-footer";
import { MODULE_TILES } from "@/components/landing/landing-modules";
import { LandingNav } from "@/components/landing/landing-nav";
import { LANDING_MODULES, LIVE_MODULES, countWord, type LandingArea } from "@/components/landing/modules";
import { SkipLink } from "@/components/skip-link";
import { Badge } from "@/components/ui/badge";
import { Eyebrow, Heading, Text } from "@/components/ui/typography";
import { signupsAllowed } from "@/lib/auth/signups";

export const metadata: Metadata = {
  title: "Modules",
  description: "Everything Allstars Galaxy does, module by module: finance, productivity, entertainment and wellness.",
};

const AREAS: { area: LandingArea; line: string }[] = [
  { area: "Finance", line: "What you own, what you plan and how your trading is going." },
  { area: "Productivity", line: "Today's work, and the habits that keep coming back." },
  { area: "Entertainment", line: "Where you are going, and the game on tonight." },
  { area: "Wellness", line: "The numbers behind eating for a goal." },
];

/**
 * Everything the app offers, in public: an account's own menu shows only the
 * modules it has, so this is where anybody — a member or not — sees the rest.
 */
export default function ModulesPage(): React.ReactElement {
  const signupsOpen = signupsAllowed();

  return (
    <div className="min-h-screen bg-background text-foreground antialiased">
      <SkipLink />
      <LandingNav signupsOpen={signupsOpen} />
      <main id="main-content" tabIndex={-1} className="outline-none">
        <section className="mx-auto max-w-6xl px-6 pt-20 pb-6 sm:px-8 sm:pt-28">
          <Eyebrow>Modules</Eyebrow>
          <Heading level="display" as="h1" className="mt-3 max-w-3xl">
            Everything in the galaxy.
          </Heading>
          <Text variant="lead" className="mt-6 max-w-2xl">
            {countWord(LIVE_MODULES.length).replace(/^./, (c) => c.toUpperCase())} modules, four areas, one account. Your
            own menu shows the ones turned on for you; this is the whole map.
          </Text>
        </section>

        {AREAS.map(({ area, line }) => {
          const modules = LANDING_MODULES.filter((module) => module.area === area);
          if (modules.length === 0) return null;
          return (
            <section key={area} aria-labelledby={`area-${area}`} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
              <div className="px-2">
                <Heading level="h2" id={`area-${area}`}>
                  {area}
                </Heading>
                <Text variant="lead" className="mt-2">
                  {line}
                </Text>
              </div>
              <ul className="mt-8 flex flex-col gap-3 sm:gap-4">
                {modules.map((module) => {
                  const { icon: Icon, title, description, highlights } = module;
                  const vignette = MODULE_TILES[module.name]?.vignette;
                  return (
                    <li key={title} className="grid gap-6 rounded-3xl bg-card p-6 sm:p-8 md:grid-cols-2 md:gap-8 lg:gap-10">
                      <div className="flex flex-col gap-4">
                        <div className="flex items-center gap-3">
                          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-background">
                            <Icon className="size-5" aria-hidden />
                          </span>
                          <Heading level="h3">{title}</Heading>
                          {module.status === "soon" && <Badge variant="secondary">Soon</Badge>}
                        </div>
                        <Text variant="muted" className="max-w-prose leading-relaxed">
                          {description}
                        </Text>
                        <ul className="flex flex-col gap-2">
                          {highlights.map((highlight) => (
                            <li key={highlight} className="flex items-start gap-2 text-sm">
                              <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                              <span>{highlight}</span>
                            </li>
                          ))}
                        </ul>
                        {module.status === "live" && (
                          <Link
                            href={module.href}
                            className="mt-auto inline-flex h-10 w-fit items-center gap-1.5 rounded-full bg-background px-5 text-sm font-medium transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Open {module.name}
                            <ArrowUpRight className="size-4" aria-hidden />
                          </Link>
                        )}
                      </div>
                      {vignette && (
                        <div className="flex items-center rounded-2xl bg-background p-5 sm:p-8 md:self-center">
                          <div className="w-full">{vignette}</div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        <div className="pt-10">
          <LandingCta signupsOpen={signupsOpen} />
        </div>
      </main>
      <LandingFooter signupsOpen={signupsOpen} />
    </div>
  );
}
