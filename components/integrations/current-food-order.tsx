import { ExternalLink } from "lucide-react";

import { ActiveFoodOrderDetails } from "@/components/integrations/dashboard-integrations-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { ActiveFoodOrder } from "@/types/integrations";

/** The Current tab: the order under way, the way the dashboard shows it, with the courier's page. */
export function CurrentFoodOrder({ order, timeZone }: { order: ActiveFoodOrder; timeZone?: string }): React.ReactElement {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your order is on its way</CardTitle>
        <CardDescription>From Papa John&apos;s own record, as it moves along.</CardDescription>
        {order.delayed && (
          <CardAction>
            <Badge variant="warning">Running late</Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <ActiveFoodOrderDetails order={order} timeZone={timeZone} />
      </CardContent>
      {order.trackingUrl && (
        <CardFooter>
          <Button asChild variant="outline" size="sm">
            <a href={order.trackingUrl} target="_blank" rel="noreferrer">
              <ExternalLink data-icon="inline-start" />
              Track the delivery
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}
