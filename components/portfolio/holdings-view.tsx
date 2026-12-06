"use client";

import { ChevronDown, Layers } from "lucide-react";

import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { EmptyState } from "@/components/ui/empty-state";
import { maskValue, statToneClass } from "@/components/ui/stat-card";
import { Eyebrow, Heading, Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { formatDay, formatShortDay } from "@/lib/utils/date";
import { formatCurrency, formatPercent, formatSignedCurrency, formatSignedPercent } from "@/lib/utils/format";

import type { Holding, HoldingKind } from "./holdings";

const KIND_LABEL: Record<HoldingKind, string> = { method: "Investment method" };

type Tone = "positive" | "negative" | undefined;

const toneOf = (n: number): Tone => (n > 0 ? "positive" : n < 0 ? "negative" : undefined);

function Figure({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: Tone;
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-1">
      <dt>
        <Eyebrow as="span" size="sm">
          {label}
        </Eyebrow>
      </dt>
      <dd className="flex flex-col">
        <Mono className={cn("text-sm font-medium tabular-nums", statToneClass(tone))}>{value}</Mono>
        {note && <Text variant="small">{note}</Text>}
      </dd>
    </div>
  );
}

export function HoldingsView({
  holdings,
  interestDay,
  hasPending = false,
  hideValues = false,
}: {
  holdings: Holding[];
  /** The day the next interest is credited, `YYYY-MM-DD`; null when nothing earns. */
  interestDay: string | null;
  /** Money waiting for approval explains an empty list better than "nothing". */
  hasPending?: boolean;
  hideValues?: boolean;
}): React.ReactElement {
  const timeZone = useReaderTimeZone();
  const money = (n: number): string => (hideValues ? maskValue(formatCurrency(n)) : formatCurrency(n));
  // A gain's percentage says how it went without saying how much money it is.
  const gained = (n: number, percent: number): string =>
    hideValues ? formatSignedPercent(percent) : formatSignedCurrency(n);

  if (holdings.length === 0) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            variant="inline"
            icon={Layers}
            title="Nothing held yet"
            description={
              hasPending
                ? "What you put in shows here once an admin approves it."
                : "Add a transaction, and what it holds shows here once it is approved."
            }
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <ul className="flex flex-col gap-4">
      {holdings.map((h) => (
        <li key={h.id}>
          <Card>
            <CardContent className="@container flex flex-col gap-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <Heading level="h5" as="h2" className="truncate">
                    {h.name}
                  </Heading>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{KIND_LABEL[h.kind]}</Badge>
                    {holdings.length > 1 && (
                      <Text as="span" variant="small">
                        {formatPercent(h.share * 100, 0)} of what you hold
                      </Text>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end">
                  <Mono className="text-xl font-semibold tabular-nums sm:text-2xl">{money(h.value)}</Mono>
                  <Text as="span" variant="small">
                    worth today
                  </Text>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 @2xl:grid-cols-4">
                <Figure
                  label="Put in"
                  value={money(h.contributed)}
                  note={h.withdrawn > 0 ? `${money(h.withdrawn)} withdrawn` : undefined}
                />
                <Figure
                  label="Earned"
                  value={gained(h.gain, h.gainPercent)}
                  note={hideValues ? undefined : formatSignedPercent(h.gainPercent)}
                  tone={toneOf(h.gain)}
                />
                <Figure label="Rate" value={formatPercent(h.monthlyRoi)} note="a month" />
                <Figure
                  label="Next interest"
                  value={h.nextCredit > 0 ? (hideValues ? maskValue(formatCurrency(h.nextCredit)) : formatSignedCurrency(h.nextCredit)) : "—"}
                  note={h.nextCredit > 0 && interestDay ? `on ${formatShortDay(interestDay)}` : undefined}
                />
              </dl>

              <Collapsible className="flex flex-col gap-3 border-t pt-3">
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm" className="group -ml-3 self-start">
                    {h.lots.length} {h.lots.length === 1 ? "contribution" : "contributions"}
                    <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="flex flex-col divide-y">
                    {h.lots.map((lot) => (
                      <li key={lot.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                        <div className="flex min-w-0 flex-col">
                          <Mono className="text-xs">{formatDay(lot.date, timeZone)}</Mono>
                          <Text as="span" variant="small">
                            {money(lot.contributed)} put in
                            {lot.withdrawn > 0 ? `, ${money(lot.withdrawn)} withdrawn` : ""}
                          </Text>
                        </div>
                        <div className="flex shrink-0 flex-col items-end">
                          <Mono className="text-sm font-medium tabular-nums">{money(lot.value)}</Mono>
                          <Mono className={cn("text-xs tabular-nums", statToneClass(toneOf(lot.gain)))}>
                            {gained(lot.gain, lot.contributed > 0 ? (lot.gain / lot.contributed) * 100 : 0)}
                          </Mono>
                        </div>
                      </li>
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}
