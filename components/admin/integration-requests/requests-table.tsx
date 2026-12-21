"use client";

import { useState } from "react";
import { ExternalLink, Lightbulb } from "lucide-react";

import { updateIntegrationRequestStatusAction } from "@/app/actions/integration-requests";
import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Mono, Text } from "@/components/ui/typography";
import { runAction } from "@/lib/actions/run";
import { formatDay } from "@/lib/utils/date";
import {
  INTEGRATION_REQUEST_STATUSES,
  type AdminIntegrationRequest,
  type IntegrationRequestStatus,
} from "@/types/integration-requests";

const STATUS_LABEL: Record<IntegrationRequestStatus, string> = {
  new: "New",
  planned: "Planned",
  done: "Done",
  declined: "Declined",
};

/** A status picked but not yet confirmed, and the server's value it replaced. */
type Guess = { from: IntegrationRequestStatus; to: IntegrationRequestStatus };

export function IntegrationRequestsTable({ requests }: { requests: AdminIntegrationRequest[] }): React.ReactElement {
  const timeZone = useReaderTimeZone();
  const [guesses, setGuesses] = useState<Record<string, Guess>>({});

  const statusOf = (r: AdminIntegrationRequest): IntegrationRequestStatus => {
    const guess = guesses[r.id];
    // Once the server's value moves off the one the guess replaced, the server speaks.
    return guess && guess.from === r.status ? guess.to : r.status;
  };

  const change = async (r: AdminIntegrationRequest, to: IntegrationRequestStatus): Promise<void> => {
    setGuesses((g) => ({ ...g, [r.id]: { from: r.status, to } }));
    const result = await runAction(updateIntegrationRequestStatusAction({ id: r.id, status: to }), {
      success: "Status saved",
      failure: "Failed to save the status",
    });
    if (!result.ok) {
      setGuesses((g) => {
        const { [r.id]: dropped, ...rest } = g;
        return dropped?.to === to ? rest : g;
      });
    }
  };

  if (requests.length === 0) {
    return (
      <EmptyState
        icon={Lightbulb}
        title="No suggestions yet"
        description="What accounts ask to connect from the integrations page shows up here."
      />
    );
  }

  return (
    <Card>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Service</TableHead>
              <TableHead className="hidden md:table-cell">What for</TableHead>
              <TableHead className="hidden sm:table-cell">From</TableHead>
              <TableHead className="hidden lg:table-cell">When</TableHead>
              <TableHead className="w-36">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {requests.map((r) => {
              const sender = r.userName || r.userEmail || "Unknown";
              const when = formatDay(r.createdAt, timeZone);
              return (
                <TableRow key={r.id}>
                  <TableCell className="max-w-0 sm:max-w-none">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Text as="span" weight="medium" className="truncate">
                        {r.name}
                      </Text>
                      {r.url && (
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
                        >
                          <span className="truncate">{r.url.replace(/^https?:\/\//i, "")}</span>
                          <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                          <span className="sr-only">(opens in a new tab)</span>
                        </a>
                      )}
                      <Text as="span" variant="small" className="truncate sm:hidden">
                        {sender} · {when}
                      </Text>
                      {r.purpose && (
                        <Text as="span" variant="small" className="line-clamp-2 whitespace-normal md:hidden">
                          {r.purpose}
                        </Text>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden max-w-xs whitespace-normal md:table-cell">
                    {r.purpose ? (
                      <Text as="span" variant="muted" className="line-clamp-3">
                        {r.purpose}
                      </Text>
                    ) : (
                      <Text as="span" variant="small">
                        —
                      </Text>
                    )}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Text as="span" className="truncate">
                        {sender}
                      </Text>
                      {r.userEmail && r.userEmail !== sender && (
                        <Mono className="truncate text-xs text-muted-foreground">{r.userEmail}</Mono>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <Text as="span" variant="muted">
                      {when}
                    </Text>
                  </TableCell>
                  <TableCell>
                    <Select
                      value={statusOf(r)}
                      onValueChange={(v) => void change(r, v as IntegrationRequestStatus)}
                    >
                      <SelectTrigger size="sm" className="w-full" aria-label={`Status of ${r.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {INTEGRATION_REQUEST_STATUSES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {STATUS_LABEL[s]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
