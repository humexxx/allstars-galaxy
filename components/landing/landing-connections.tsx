import { ArrowRight, EyeOff, Lock, Wind } from "lucide-react";

import { Eyebrow, Heading, Text } from "@/components/ui/typography";

/** What one module hands another: the reason they live in one place. */
const LINKS: { from: string[]; to: string; title: string; body: string }[] = [
  {
    from: ["Portfolio", "Trading Journal"],
    to: "Plans",
    title: "Your plan counts what you really hold",
    body: "A plan reads your portfolio's value and your trading balance by itself, so the forecast starts from today's numbers, not from the ones you typed in last spring.",
  },
  {
    from: ["Road Paths"],
    to: "Board",
    title: "A habit shows up without being asked",
    body: "Pick the days for a habit once. On each of them it is already on that day's board, and ticking it there is what keeps its streak.",
  },
  {
    from: ["Everything"],
    to: "Dashboard",
    title: "One screen for the day",
    body: "Net worth, today's tasks, the next trip and tonight's game, in the order you look for them. Each card is the short version of its module, one tap from the long one.",
  },
];

const PRINCIPLES = [
  { icon: Lock, title: "Yours alone", body: "Every row belongs to one account and is read by nobody else's. Sharing a trip is a link you make, and can take back." },
  { icon: EyeOff, title: "Nothing to sell you", body: "No ads, no feed, no streak to guilt you. It shows your numbers and gets out of the way." },
  { icon: Wind, title: "Calm by default", body: "A page opens on what matters today. The rest is one tab over, when you want it." },
];

/** Why the modules share a roof, then the three things the product holds to. */
export function LandingConnections(): React.ReactElement {
  return (
    <section id="how" className="py-12 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl px-2">
          <Eyebrow>How it fits together</Eyebrow>
          <Heading level="h2" className="mt-3">
            It adds up because it is connected.
          </Heading>
          <Text variant="lead" className="mt-4">
            Eight apps would each know one part of your life. Here, each part knows about the others.
          </Text>
        </div>

        <ul className="mt-10 grid gap-3 sm:gap-4 lg:grid-cols-3">
          {LINKS.map((link) => (
            <li key={link.title} className="flex flex-col gap-4 rounded-3xl bg-card p-6 sm:p-7">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                {link.from.map((name) => (
                  <span key={name} className="rounded-full bg-background px-3 py-1.5 text-muted-foreground">
                    {name}
                  </span>
                ))}
                <ArrowRight className="size-4 text-muted-foreground" role="img" aria-label="feeds" />
                <span className="rounded-full bg-primary-container px-3 py-1.5 text-primary-container-foreground">{link.to}</span>
              </div>
              <Heading level="h5" as="h3">
                {link.title}
              </Heading>
              <Text variant="muted" className="leading-relaxed">
                {link.body}
              </Text>
            </li>
          ))}
        </ul>

        <ul className="mt-16 grid gap-8 px-2 sm:grid-cols-3 sm:gap-10">
          {PRINCIPLES.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex flex-col gap-2">
              <Icon className="size-5 text-primary" aria-hidden />
              <Heading level="h6" as="h3">
                {title}
              </Heading>
              <Text variant="muted" className="leading-relaxed">
                {body}
              </Text>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
