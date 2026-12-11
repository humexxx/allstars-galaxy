"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus, Scissors, Search, X } from "lucide-react";

import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
 * One list, searched from the top: every integration appears once, with
 * where it stands for this account (not added, added, connected) and the one
 * thing to do next. "Yours" narrows it to what the account added.
 */
export function IntegrationsCatalog({ added }: { added: UserIntegration[] }): React.ReactElement {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(added.length > 0 ? "added" : "all");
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
        <Card className="gap-0 py-0">
          <ul className="divide-y">
            {results.map((def) => (
              <IntegrationRow key={def.key} definition={def} integration={byKey.get(def.key) ?? null} />
            ))}
          </ul>
        </Card>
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

function IntegrationRow({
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
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 sm:px-6">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted" aria-hidden="true">
          <Scissors className="size-5 text-muted-foreground" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {integration ? (
              <Link href={href} className="font-medium hover:underline">
                {definition.name}
              </Link>
            ) : (
              <span className="font-medium">{definition.name}</span>
            )}
            {integration?.connected ? (
              <Badge variant="success">Connected</Badge>
            ) : integration ? (
              <Badge variant="warning">Not connected</Badge>
            ) : null}
          </div>
          <Text variant="small">
            {definition.location} · {definition.category}
            {integration?.lastBookedAt ? ` · Last booked ${formatDay(integration.lastBookedAt, timeZone)}` : ""}
          </Text>
          <Text variant="muted">{definition.description}</Text>
        </div>
      </div>
      <div className="flex shrink-0 pl-13 sm:justify-end sm:pl-0">
        {integration ? (
          <Button asChild size="sm" variant={integration.connected ? "default" : "outline"}>
            <Link href={href}>
              {integration.connected ? "Book" : "Connect"}
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={add} disabled={pending}>
            <Plus data-icon="inline-start" />
            {pending ? "Adding…" : "Add"}
          </Button>
        )}
      </div>
    </li>
  );
}
