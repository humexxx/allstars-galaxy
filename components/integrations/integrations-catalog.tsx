"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Plug, Plus, Scissors, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Heading, Text } from "@/components/ui/typography";
import { addIntegrationAction } from "@/app/actions/integrations";
import { runAction } from "@/lib/actions/run";
import { getIntegrationDefinition, searchIntegrations } from "@/lib/integrations/catalog";
import type { UserIntegration } from "@/types/integrations";

/** Your integrations on top; the catalog below, searchable. */
export function IntegrationsCatalog({ added }: { added: UserIntegration[] }): React.ReactElement {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();
  const results = useMemo(() => searchIntegrations(query), [query]);
  const addedKeys = new Set<string>(added.map((a) => a.key));

  const add = (key: string): void => {
    startTransition(async () => {
      const result = await runAction(addIntegrationAction(key), {
        success: "Integration added",
        failure: "Failed to add the integration",
      });
      if (result.ok) router.push(`/portal/integrations/${key}`);
    });
  };

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="your-integrations" className="flex flex-col gap-4">
        <Heading id="your-integrations" level="h5" as="h2">
          Your integrations
        </Heading>
        {added.length === 0 ? (
          <EmptyState
            icon={Plug}
            title="No integrations yet"
            description="Add one from the list below to start automating it."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {added.map((integration) => {
              const def = getIntegrationDefinition(integration.key);
              if (!def) return null;
              return (
                <Card key={integration.id}>
                  <CardHeader>
                    <CardTitle>{def.name}</CardTitle>
                    <CardDescription>{def.location}</CardDescription>
                    <CardAction>
                      {integration.connected ? (
                        <Badge variant="success">Connected</Badge>
                      ) : (
                        <Badge variant="warning">Not connected</Badge>
                      )}
                    </CardAction>
                  </CardHeader>
                  <CardFooter className="mt-auto">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/portal/integrations/${integration.key}`}>
                        {integration.connected ? "Book" : "Connect"}
                        <ArrowRight data-icon="inline-end" />
                      </Link>
                    </Button>
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="browse-integrations" className="flex flex-col gap-4">
        <Heading id="browse-integrations" level="h5" as="h2">
          Browse
        </Heading>
        <InputGroup className="max-w-md">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search integrations"
            aria-label="Search integrations"
          />
        </InputGroup>
        {results.length === 0 ? (
          <Text variant="muted">Nothing matches “{query}”.</Text>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {results.map((def) => {
              const isAdded = addedKeys.has(def.key);
              return (
                <Card key={def.key}>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <Scissors className="size-4 text-muted-foreground" aria-hidden="true" />
                      <CardTitle>{def.name}</CardTitle>
                    </div>
                    <CardDescription>
                      {def.location} · {def.category}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Text variant="muted">{def.description}</Text>
                  </CardContent>
                  <CardFooter className="mt-auto">
                    {isAdded ? (
                      <Button variant="secondary" size="sm" disabled>
                        <Check data-icon="inline-start" />
                        Added
                      </Button>
                    ) : (
                      <Button size="sm" onClick={() => add(def.key)} disabled={pending}>
                        <Plus data-icon="inline-start" />
                        Add
                      </Button>
                    )}
                  </CardFooter>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
