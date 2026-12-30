import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Eyebrow, Heading, Text } from "@/components/ui/typography";

// The closing call: one tonal panel, the manifesto and the way in.
export function LandingCta({ signupsOpen }: { signupsOpen: boolean }) {
  return (
    <section id="galaxy" className="pb-12 sm:pb-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-card px-6 py-12 text-center sm:py-24">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(50% 70% at 50% 100%, color-mix(in oklch, var(--primary) 18%, transparent) 0%, transparent 70%)",
            }}
          />
          <div className="relative mx-auto max-w-2xl">
            <Eyebrow>Manifesto</Eyebrow>
            <Heading level="h2" className="mt-3">
              Your finances orbit something bigger.
            </Heading>
            <Text variant="lead" className="mt-4">
              Capital is the gravity. Your goals, your trips and your week are the planets that make the picture worth
              looking at.
            </Text>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href={signupsOpen ? "/signup" : "/login"}
                className="inline-flex h-12 items-center justify-center rounded-full bg-primary-fill px-7 text-sm font-medium text-primary-foreground transition hover:bg-primary-fill/90"
              >
                {signupsOpen ? "Start free" : "Log in"}
                <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
              {signupsOpen && (
                <Link
                  href="/login"
                  className="inline-flex h-12 items-center justify-center rounded-full bg-background px-7 text-sm font-medium text-foreground transition hover:bg-accent"
                >
                  I already have an account
                </Link>
              )}
            </div>
            {!signupsOpen && (
              <Text variant="small" className="mt-4">
                New accounts are closed during the private beta.
              </Text>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
