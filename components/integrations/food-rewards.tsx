import { ExternalLink, Gift, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { FoodPoints } from "@/types/integrations";

const N = new Intl.NumberFormat("en-US");
const REDEEM_URL = "https://www.papajohns.cr";

type Reward = FoodPoints["rewards"][number];

/**
 * Papa Points in full: the balance and what is still being confirmed, the
 * next reward and how far it is, then every reward the programme has, the
 * ones the points already buy first. Redeeming happens at papajohns.cr, when
 * ordering there; this only shows where the points stand.
 */
export function FoodRewards({ points }: { points: FoodPoints | null }): React.ReactElement {
  if (points === null) {
    return (
      <EmptyState
        icon={Gift}
        title="Your points could not be read"
        description="Papa John's did not answer just now. Reload the page to try again."
      />
    );
  }
  const ready = points.rewards.filter((r) => r.points <= points.total).sort((a, b) => b.points - a.points);
  const ahead = points.rewards.filter((r) => r.points > points.total);
  const next = ahead[0] ?? null;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle as="h2">Papa Points</CardTitle>
          <CardDescription>Earned with every order, and spent on rewards when you order on papajohns.cr.</CardDescription>
          <CardAction>
            <Button asChild variant="outline" size="sm">
              <a href={REDEEM_URL} target="_blank" rel="noreferrer">
                <ExternalLink data-icon="inline-start" />
                Redeem on papajohns.cr
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Figure label="Your points" value={N.format(points.total)} />
          <Figure label="On the way" value={N.format(points.pending)} hint="Once Papa John's confirms them" />
          <Figure label="Ready to redeem" value={String(ready.length)} hint={ready.length === 1 ? "reward" : "rewards"} />
          {next && (
            <div className="flex flex-col gap-2 sm:col-span-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Text as="span" weight="medium">
                  Next: {next.name}
                </Text>
                <Text as="span" variant="small">
                  {N.format(next.points - points.total)} to go
                </Text>
              </div>
              <Progress
                value={(points.total / next.points) * 100}
                aria-label={`${N.format(points.total)} of ${N.format(next.points)} points for ${next.name}`}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {ready.length > 0 && (
        <RewardGroup title="Ready to redeem" icon={Sparkles} rewards={ready} total={points.total} />
      )}
      {ahead.length > 0 && <RewardGroup title="Saving for" icon={Gift} rewards={ahead} total={points.total} />}
      {points.rewards.length === 0 && (
        <EmptyState icon={Gift} title="No rewards on offer right now" description="Papa John's lists none at the moment." />
      )}
    </div>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }): React.ReactElement {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-muted/50 p-3">
      <Eyebrow>{label}</Eyebrow>
      <Mono className="text-lg font-medium tabular-nums sm:text-xl lg:text-2xl">{value}</Mono>
      {hint && <Text variant="small">{hint}</Text>}
    </div>
  );
}

function RewardGroup({
  title,
  icon: Icon,
  rewards,
  total,
}: {
  title: string;
  icon: typeof Gift;
  rewards: Reward[];
  total: number;
}): React.ReactElement {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <Eyebrow asChild>
        <h3 className="flex items-center gap-1.5">
          <Icon className="size-3.5" aria-hidden="true" />
          {title} · {rewards.length}
        </h3>
      </Eyebrow>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {rewards.map((reward) => (
          <RewardTile key={reward.id} reward={reward} total={total} />
        ))}
      </ul>
    </section>
  );
}

function RewardTile({ reward, total }: { reward: Reward; total: number }): React.ReactElement {
  const ready = reward.points <= total;
  return (
    <li className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-border">
      {/* The photo is pinned inside the box: in flow, a tall one stretched its tile past the others. */}
      <div className="relative aspect-4/3 overflow-hidden bg-muted">
        {reward.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- Papa John's own product photo, already a thumbnail.
          <img src={reward.image} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <Gift className="absolute inset-0 m-auto size-6 text-muted-foreground" aria-hidden="true" />
        )}
        <Badge variant={ready ? "success" : "secondary"} className="absolute top-2 right-2 tabular-nums">
          {N.format(reward.points)} pts
        </Badge>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <Text as="span" weight="medium" className="line-clamp-2 wrap-anywhere">
          {reward.name}
        </Text>
        <div className="mt-auto flex flex-col gap-1.5">
          <Progress
            value={Math.min(100, (total / reward.points) * 100)}
            aria-label={`${N.format(Math.min(total, reward.points))} of ${N.format(reward.points)} points for ${reward.name}`}
            indicatorClassName={ready ? "bg-success" : undefined}
          />
          <Text variant="small" className={cn(ready && "font-medium text-success")}>
            {ready ? "Ready" : `${N.format(reward.points - total)} to go`}
          </Text>
        </div>
      </div>
    </li>
  );
}

/** The tab while Papa John's answers: the figures, then a grid of reward tiles. */
export function FoodRewardsSkeleton(): React.ReactElement {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true" data-skeleton-wave>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-32 sm:h-7" />
          <Skeleton className="h-5 w-80 max-w-full" />
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className="h-20 rounded-lg" />
          ))}
        </CardContent>
      </Card>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, n) => (
          <div key={n} className="flex flex-col overflow-hidden rounded-xl ring-1 ring-border">
            <Skeleton className="aspect-4/3 rounded-none" />
            <div className="flex flex-col gap-2 p-3">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-1.5 w-full" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
