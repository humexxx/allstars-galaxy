"use client";

import { useState } from "react";
import { Layers } from "lucide-react";

import { useReaderTimeZone } from "@/components/reader-time-zone";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { maskValue, statToneClass } from "@/components/ui/stat-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { formatDay, formatShortDay } from "@/lib/utils/date";
import { formatCurrency, formatPercent, formatSignedCurrency, formatSignedPercent } from "@/lib/utils/format";

import type { Holding, HoldingKind } from "./holdings";

const KIND_LABEL: Record<HoldingKind, string> = { method: "Investment method" };

type Tone = "positive" | "negative" | undefined;

const toneOf = (n: number): Tone => (n > 0 ? "positive" : n < 0 ? "negative" : undefined);

/**
 * What an account holds, one row per holding. The contributions behind a
 * holding open in a dialog: they are its detail, not more holdings.
 */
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
  const [openId, setOpenId] = useState<string | null>(null);
  const open = holdings.find((h) => h.id === openId) ?? null;

  const money = (n: number): string => (hideValues ? maskValue(formatCurrency(n)) : formatCurrency(n));
  // A gain's percentage says how it went without saying how much money it is.
  const gained = (n: number, percent: number): string =>
    hideValues ? formatSignedPercent(percent) : formatSignedCurrency(n);
  const credit = (h: Holding): string =>
    h.nextCredit > 0 ? (hideValues ? maskValue(formatCurrency(h.nextCredit)) : formatSignedCurrency(h.nextCredit)) : "—";
  const creditDay = (h: Holding): string | null =>
    h.nextCredit > 0 && interestDay ? `on ${formatShortDay(interestDay)}` : null;
  const several = holdings.length > 1;

  if (holdings.length === 0) {
    return (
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
    );
  }

  const name = (h: Holding): React.ReactElement => (
    <div className="flex min-w-0 flex-col">
      <Text as="span" variant="small" weight="medium" className="truncate text-foreground">
        {h.name}
      </Text>
      <Text as="span" variant="small" className="text-2xs">
        {KIND_LABEL[h.kind]}
        {several ? ` · ${formatPercent(h.share * 100, 0)} of what you hold` : ""}
      </Text>
    </div>
  );
  const earned = (h: Holding, align: string): React.ReactElement => (
    <div className={align}>
      <Mono className={cn("text-xs font-medium tabular-nums", statToneClass(toneOf(h.gain)))}>
        {gained(h.gain, h.gainPercent)}
      </Mono>
      {!hideValues && (
        <Mono className={cn("block text-2xs tabular-nums", statToneClass(toneOf(h.gain)))}>
          {formatSignedPercent(h.gainPercent)}
        </Mono>
      )}
    </div>
  );
  const details = (h: Holding): React.ReactElement => (
    <Button variant="outline" size="sm" onClick={() => setOpenId(h.id)} aria-label={`Details of ${h.name}`}>
      Details
    </Button>
  );

  return (
    <div className="@container">
      <ul className="flex flex-col divide-y @2xl:hidden">
        {holdings.map((h) => (
          <li key={h.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
            <div className="flex items-start justify-between gap-3">
              {name(h)}
              <Mono className="shrink-0 text-sm font-semibold tabular-nums">{money(h.value)}</Mono>
            </div>
            <dl className="grid grid-cols-3 gap-x-3">
              <div className="flex flex-col gap-1">
                <dt>
                  <Eyebrow as="span" size="sm">
                    Put in
                  </Eyebrow>
                </dt>
                <dd>
                  <Mono className="text-xs tabular-nums">{money(h.contributed)}</Mono>
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt>
                  <Eyebrow as="span" size="sm">
                    Earned
                  </Eyebrow>
                </dt>
                <dd>{earned(h, "text-left")}</dd>
              </div>
              <div className="flex flex-col gap-1 text-right">
                <dt>
                  <Eyebrow as="span" size="sm">
                    Next interest
                  </Eyebrow>
                </dt>
                <dd>
                  <Mono className="text-xs tabular-nums">{credit(h)}</Mono>
                </dd>
              </div>
            </dl>
            <div className="flex items-center justify-between gap-3">
              <Text as="span" variant="small">
                {formatPercent(h.monthlyRoi)} a month
              </Text>
              {details(h)}
            </div>
          </li>
        ))}
      </ul>

      <div className="hidden @2xl:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Holding</TableHead>
              <TableHead className="text-right">Worth today</TableHead>
              <TableHead className="text-right">Put in</TableHead>
              <TableHead className="text-right">Earned</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead className="text-right">Next interest</TableHead>
              <TableHead>
                <span className="sr-only">Details</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {holdings.map((h) => (
              <TableRow key={h.id}>
                <TableCell>{name(h)}</TableCell>
                <TableCell className="text-right">
                  <Mono className="text-xs font-semibold tabular-nums">{money(h.value)}</Mono>
                </TableCell>
                <TableCell className="text-right">
                  <Mono className="text-xs tabular-nums">{money(h.contributed)}</Mono>
                  {h.withdrawn > 0 && (
                    <Mono className="block text-2xs text-muted-foreground tabular-nums">
                      {money(h.withdrawn)} withdrawn
                    </Mono>
                  )}
                </TableCell>
                <TableCell>{earned(h, "text-right")}</TableCell>
                <TableCell className="text-right">
                  <Mono className="text-xs tabular-nums">{formatPercent(h.monthlyRoi)}</Mono>
                  <Mono className="block text-2xs text-muted-foreground">a month</Mono>
                </TableCell>
                <TableCell className="text-right">
                  <Mono className="text-xs tabular-nums">{credit(h)}</Mono>
                  {creditDay(h) && (
                    <Mono className="block text-2xs text-muted-foreground">{creditDay(h)}</Mono>
                  )}
                </TableCell>
                <TableCell className="text-right">{details(h)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open !== null} onOpenChange={(next) => !next && setOpenId(null)}>
        {open && (
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{open.name}</DialogTitle>
              <DialogDescription>
                {open.lots.length === 1
                  ? "The contribution behind this holding, and what it is worth today."
                  : `The ${open.lots.length} contributions behind this holding, and what each is worth today.`}
              </DialogDescription>
            </DialogHeader>
            <ul className="flex max-h-96 flex-col divide-y overflow-y-auto">
              {open.lots.map((lot) => (
                <li key={lot.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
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
            <div className="flex items-center justify-between gap-3 border-t pt-3">
              <Text as="span" variant="small" weight="medium" className="text-foreground">
                Total
              </Text>
              <div className="flex flex-col items-end">
                <Mono className="text-sm font-semibold tabular-nums">{money(open.value)}</Mono>
                <Mono className={cn("text-xs tabular-nums", statToneClass(toneOf(open.gain)))}>
                  {gained(open.gain, open.gainPercent)}
                </Mono>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
