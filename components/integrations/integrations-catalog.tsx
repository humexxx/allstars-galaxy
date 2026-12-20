"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarCheck, Pizza, Plus, Scissors, Search, X } from "lucide-react";

import { appointmentWhen } from "@/components/integrations/upcoming-appointments";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Text } from "@/components/ui/typography";
import { addIntegrationAction } from "@/app/actions/integrations";
import { runAction } from "@/lib/actions/run";
import { searchIntegrations, type IntegrationDefinition } from "@/lib/integrations/catalog";
import { formatDay } from "@/lib/utils/date";
import type { UserIntegration } from "@/types/integrations";

type Filter = "all" | "added";

/**
 * One grid, searched from the top: every integration appears once, with
 * where it stands for this account (not added, added, connected) and the one
 * thing to do next. "Yours" narrows it to what the account added.
 */
export function IntegrationsCatalog({ added }: { added: UserIntegration[] }): React.ReactElement {
  const [query, setQuery] = useState("");
  // Opens on everything: on "Yours", an account with one integration never saw the next one arrive.
  const [filter, setFilter] = useState<Filter>("all");
  const byKey = useMemo(() => new Map<string, UserIntegration>(added.map((a) => [a.key, a])), [added]);

  const results = useMemo(() => {
    const found = searchIntegrations(query);
    const shown = filter === "added" ? found.filter((d) => byKey.has(d.key)) : found;
    // Yours first, connected before not connected; the catalog's order after.
    const rank = (d: IntegrationDefinition): number => {
      const mine = byKey.get(d.key);
      return mine?.connected ? 0 : mine ? 1 : 2;
    };
    return [...shown].sort((a, b) => rank(a) - rank(b));
  }, [query, filter, byKey]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <InputGroup className="sm:max-w-md">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="text"
            inputMode="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, place or what it does"
            aria-label="Search integrations"
          />
          {query && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => setQuery("")}>
                <X />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
        <ToggleGroup
          type="single"
          size="sm"
          value={filter}
          onValueChange={(v) => v && setFilter(v as Filter)}
          aria-label="Show"
          className="sm:ml-auto"
        >
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          <ToggleGroupItem value="added">Yours · {added.length}</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {results.length > 0 ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {results.map((def) => (
            <IntegrationCard key={def.key} definition={def} integration={byKey.get(def.key) ?? null} />
          ))}
        </ul>
      ) : filter === "added" && !query ? (
        <EmptyState
          icon={Plus}
          title="You have not added any integration"
          description="Switch to All to see what you can connect."
          action={
            <Button variant="outline" size="sm" onClick={() => setFilter("all")}>
              Show all
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={Search}
          title={`Nothing matches “${query}”`}
          description={filter === "added" ? "Only your integrations are shown. Try All." : "Try a shop's name or a place."}
        />
      )}
    </div>
  );
}

function IntegrationCard({
  definition,
  integration,
}: {
  definition: IntegrationDefinition;
  integration: UserIntegration | null;
}): React.ReactElement {
  const router = useRouter();
  const timeZone = useReaderTimeZone();
  const [pending, startTransition] = useTransition();
  const href = `/portal/integrations/${definition.key}`;
  const food = definition.provider.kind === "papajohns-order";

  const add = (): void => {
    startTransition(async () => {
      const result = await runAction(addIntegrationAction(definition.key), {
        success: "Integration added",
        failure: "Failed to add the integration",
      });
      if (result.ok) router.push(href);
    });
  };

  return (
    <li className="flex">
      <Card className="w-full">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted" aria-hidden="true">
              {food ? (
                <Pizza className="size-5 text-muted-foreground" />
              ) : (
                <Scissors className="size-5 text-muted-foreground" />
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <CardTitle className="truncate">
                {integration ? (
                  <Link href={href} className="hover:underline">
                    {definition.name}
                  </Link>
                ) : (
                  definition.name
                )}
              </CardTitle>
              <CardDescription>
                {definition.location} · {definition.category}
              </CardDescription>
            </div>
          </div>
          {integration && (
            <CardAction>
              {integration.connected ? (
                <Badge variant="success">Connected</Badge>
              ) : (
                <Badge variant="warning">Not connected</Badge>
              )}
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Text variant="muted">{definition.description}</Text>
          {integration?.upcoming[0] ? (
            <Text variant="small" className="flex items-center gap-1.5 font-medium text-foreground">
              <CalendarCheck className="size-3.5 shrink-0" aria-hidden="true" />
              Next: {appointmentWhen(integration.upcoming[0])}
            </Text>
          ) : integration?.lastBookedAt && (
            <Text variant="small">{food ? "Last ordered" : "Last booked"} {formatDay(integration.lastBookedAt, timeZone)}</Text>
          )}
        </CardContent>
        <CardFooter className="mt-auto justify-end">
          {integration ? (
            <Button asChild size="sm" variant={integration.connected ? "default" : "outline"}>
              <Link href={href}>
                {integration.connected ? (food ? "Order" : "Book") : "Connect"}
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={add} disabled={pending}>
              <Plus data-icon="inline-start" />
              {pending ? "Adding…" : "Add"}
            </Button>
          )}
        </CardFooter>
      </Card>
    </li>
  );
}
