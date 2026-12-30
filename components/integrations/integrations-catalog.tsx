"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarCheck, Lightbulb, Plus, Search, X } from "lucide-react";

import { SuggestIntegrationDialog } from "@/components/integrations/suggest-integration-dialog";
import { appointmentWhen } from "@/components/integrations/upcoming-appointments";
import { IntegrationLogo } from "@/components/integrations/integration-logo";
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
import { catalogEntries, searchIntegrations, type CatalogEntry, type IntegrationDefinition } from "@/lib/integrations/catalog";
import { formatDay } from "@/lib/utils/date";
import type { IntegrationRequest } from "@/types/integration-requests";
import type { UserIntegration } from "@/types/integrations";

type Filter = "all" | "added";

/**
 * One grid, searched from the top: every integration appears once, with
 * where it stands for this account (not added, added, connected) and the one
 * thing to do next. Shops of one kind are one card ("Barbershop"), opened to
 * pick the shop. "Yours" narrows it to what the account added.
 */
export function IntegrationsCatalog({
  added,
  suggestions,
}: {
  added: UserIntegration[];
  /** The account's own suggestions; null while impersonating, when none may be sent. */
  suggestions: IntegrationRequest[] | null;
}): React.ReactElement {
  const [query, setQuery] = useState("");
  const [suggesting, setSuggesting] = useState<{ name: string } | null>(null);
  // Opens on everything: on "Yours", an account with one integration never saw the next one arrive.
  const [filter, setFilter] = useState<Filter>("all");
  const byKey = useMemo(() => new Map<string, UserIntegration>(added.map((a) => [a.key, a])), [added]);

  const results = useMemo(() => {
    const found = searchIntegrations(query);
    const shown = filter === "added" ? found.filter((d) => byKey.has(d.key)) : found;
    // Yours first, connected before not connected; the catalog's order after.
    const rank = (e: CatalogEntry): number => {
      const mine = mineIn(e, byKey);
      return mine?.connected ? 0 : mine ? 1 : 2;
    };
    return catalogEntries(shown).sort((a, b) => rank(a) - rank(b));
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
        <div className="flex flex-wrap items-center justify-between gap-3 sm:ml-auto sm:shrink-0">
          <ToggleGroup
            type="single"
            size="sm"
            value={filter}
            onValueChange={(v) => v && setFilter(v as Filter)}
            aria-label="Show"
          >
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            <ToggleGroupItem value="added">Yours · {added.length}</ToggleGroupItem>
          </ToggleGroup>
          {suggestions && (
            <Button variant="outline" size="sm" onClick={() => setSuggesting({ name: "" })}>
              <Lightbulb data-icon="inline-start" />
              Suggest an integration
            </Button>
          )}
        </div>
      </div>

      {results.length > 0 ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {results.map((entry) =>
            entry.type === "group" ? (
              <IntegrationCard
                key={entry.group.key}
                href={`/portal/integrations/${entry.group.key}`}
                name={entry.group.name}
                subtitle={`${entry.members.length === 1 ? "1 shop" : `${entry.members.length} shops`} · ${entry.group.category}`}
                description={entry.group.description}
                definition={entry.members[0]}
                integration={mineIn(entry, byKey)}
                choose
              />
            ) : (
              <IntegrationCard
                key={entry.definition.key}
                href={`/portal/integrations/${entry.definition.key}`}
                name={entry.definition.name}
                subtitle={`${entry.definition.location} · ${entry.definition.category}`}
                description={entry.definition.description}
                definition={entry.definition}
                integration={byKey.get(entry.definition.key) ?? null}
              />
            )
          )}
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
          description={
            filter === "added"
              ? "Only your integrations are shown. Try All."
              : suggestions
                ? "Try a shop's name or a place, or tell us what you would like to connect."
                : "Try a shop's name or a place."
          }
          action={
            filter !== "added" && suggestions ? (
              <Button variant="outline" size="sm" className="max-w-full" onClick={() => setSuggesting({ name: query })}>
                <Lightbulb data-icon="inline-start" />
                {/* A long search must not push the button past its card. */}
                <span className="min-w-0 truncate">Suggest “{query.trim()}”</span>
              </Button>
            ) : undefined
          }
        />
      )}
      {suggestions && (
        <SuggestIntegrationDialog
          open={suggesting !== null}
          onOpenChange={(open) => !open && setSuggesting(null)}
          initialName={suggesting?.name ?? ""}
          suggestions={suggestions}
        />
      )}
    </div>
  );
}

/** The account's integration behind an entry: for a group, the shop it added (connected first). */
function mineIn(entry: CatalogEntry, byKey: Map<string, UserIntegration>): UserIntegration | null {
  if (entry.type === "single") return byKey.get(entry.definition.key) ?? null;
  const mine = entry.members.flatMap((m) => byKey.get(m.key) ?? []);
  return mine.find((m) => m.connected) ?? mine[0] ?? null;
}

function IntegrationCard({
  href,
  name,
  subtitle,
  description,
  definition,
  integration,
  choose = false,
}: {
  href: string;
  name: string;
  subtitle: string;
  description: string;
  /** The integration it adds or opens (a group's first shop). */
  definition: IntegrationDefinition;
  integration: UserIntegration | null;
  /** A group: nothing is added from the card, the shop is picked inside. */
  choose?: boolean;
}): React.ReactElement {
  const router = useRouter();
  const timeZone = useReaderTimeZone();
  const [pending, startTransition] = useTransition();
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
            <IntegrationLogo definition={definition} size="sm" icon />
            <div className="flex min-w-0 flex-col gap-0.5">
              <CardTitle className="truncate">
                {integration ? (
                  <Link href={href} className="hover:underline">
                    {name}
                  </Link>
                ) : (
                  name
                )}
              </CardTitle>
              <CardDescription>{subtitle}</CardDescription>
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
          <Text variant="muted">{description}</Text>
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
            <Button asChild size="sm" variant={integration.connected ? "secondary" : "outline"}>
              <Link href={href}>
                {integration.connected ? (food ? "Order" : "Book") : "Connect"}
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
          ) : choose ? (
            <Button asChild size="sm" variant="outline">
              <Link href={href}>
                Choose a shop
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
