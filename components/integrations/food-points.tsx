import { Gift } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Mono, Text } from "@/components/ui/typography";
import type { FoodPoints as Points } from "@/types/integrations";

const N = new Intl.NumberFormat("en-US");

/**
 * The account's Papa Points: the total, what is still being confirmed, and
 * the rewards around it, the ones it can already have and the next it is
 * saving for, each with how far it is. Redeeming is done at papajohns.cr.
 */
export function FoodPoints({ points }: { points: Points | null }): React.ReactElement {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Papa Points</CardTitle>
        <CardDescription>Earned with every order; spent on papajohns.cr.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {points === null ? (
          <Text variant="muted">Your points could not be read just now.</Text>
        ) : (
          <>
            <div className="flex items-baseline gap-2">
              <Mono className="text-lg font-medium tabular-nums sm:text-xl lg:text-2xl">{N.format(points.total)}</Mono>
              <Text as="span" variant="muted">
                points
              </Text>
            </div>
            {points.pending > 0 && (
              <Text variant="small">{N.format(points.pending)} more on the way, once Papa John&apos;s confirms them.</Text>
            )}
            {points.rewards.length > 0 && (
              <ul className="flex flex-col gap-3" aria-label="Rewards">
                {points.rewards.map((reward) => {
                  const reached = reward.points <= points.total;
                  return (
                    <li key={reward.id} className="flex items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                        {reward.image ? (
                          // eslint-disable-next-line @next/next/no-img-element -- Papa John's own product photo, already a thumbnail.
                          <img src={reward.image} alt="" className="size-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
                        ) : (
                          <Gift className="size-4 text-muted-foreground" aria-hidden="true" />
                        )}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <Text as="span" weight="medium" className="truncate">
                            {reward.name}
                          </Text>
                          <Text as="span" variant="small" className={reached ? "font-medium text-success" : undefined}>
                            {reached ? "Ready" : `${N.format(reward.points - points.total)} to go`}
                          </Text>
                        </div>
                        <Progress
                          value={Math.min(100, (points.total / reward.points) * 100)}
                          aria-label={`${N.format(points.total)} of ${N.format(reward.points)} points for ${reward.name}`}
                          indicatorClassName={reached ? "bg-success" : undefined}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
