"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { Eyebrow, Mono, Text } from "@/components/ui/typography";
import { statToneClass, maskedCurrency } from "@/components/ui/stat-card";
import { formatPercent, formatSignedPercent } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import type { TransactionTableRow } from "@/types/portfolio";
import { TransactionsTable } from "./transactions-table";

export type InvestorSummaryRow = {
  investorId: string;
  name: string;
  movements: number;
  /** Cash in, net of withdrawals. */
  contributed: number;
  owed: number;
  positionValue: number;
  /** positionValue - owed: what their money earns you after the promise. */
  profitLoss: number;
};

/**
 * One row per investor: the relationship, not its transactions.
 *
 * Listing every movement made this a wall of rows in which the interesting
 * question — how is each person doing, and what does their promise cost — had
 * to be reconstructed by eye.
 *
 * Worth now and Owed are measured against the cash they put in (net of
 * withdrawals). The last column is the owner's MARGIN on that person — worth
 * now minus owed, as a share of what is owed, the same figure and base as the
 * Margin card. It used to be headed "P/L" beside a transactions table whose
 * P/L means something else (value against cost), so one heading carried two
 * quantities on one screen.
 *
 * Each person opens to their movements, so the detail is one click from the
 * summary instead of a second, separate table.
 */
export function InvestorSummaryTable({
  rows,
  movements,
  hideValues = false,
}: {
  rows: InvestorSummaryRow[];
  /** Each investor's movements, keyed by `investorId`. */
  movements: Map<string, TransactionTableRow[]>;
  hideValues?: boolean;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No outside investors yet"
        description="People who invest in your methods will appear here."
      />
    );
  }

  const money = (v: number): string => maskedCurrency(v, hideValues);

  const share = (value: number, base: number, tone: boolean) =>
    base > 0 && (
      <Mono
        className={cn(
          "block text-2xs tabular-nums",
          tone && statToneClass(value >= 0 ? "positive" : "negative")
        )}
      >
        {formatSignedPercent((value / base) * 100, 1)}
      </Mono>
    );

  const toggle = (id: string): void =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const panelId = (id: string, layout: "list" | "table"): string =>
    `investor-movements-${layout}-${id}`;

  const nameToggle = (r: InvestorSummaryRow, layout: "list" | "table") => {
    const expanded = open.has(r.investorId);
    return (
      <button
        type="button"
        onClick={() => toggle(r.investorId)}
        aria-expanded={expanded}
        aria-controls={panelId(r.investorId, layout)}
        className="relative flex min-w-0 items-start gap-1.5 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:after:absolute pointer-coarse:after:-inset-2"
      >
        <ChevronRight
          aria-hidden
          className={cn(
            "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
            expanded && "rotate-90"
          )}
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <Text as="span" variant="small" weight="medium" className="truncate text-foreground">
            {r.name}
          </Text>
          {layout === "list" && (
            <Text as="span" variant="small" className="text-2xs">
              {r.movements} {r.movements === 1 ? "movement" : "movements"}
            </Text>
          )}
        </span>
      </button>
    );
  };

  const movementsOf = (r: InvestorSummaryRow) => {
    const list = movements.get(r.investorId) ?? [];
    return (
      <TransactionsTable
        rows={list}
        showStatus={list.some((m) => m.status !== "approved")}
        balanceLabel="Owed"
        hideValues={hideValues}
        emptyTitle="No movements"
        emptyDescription="Nothing approved or waiting for this person."
      />
    );
  };

  const cells = (r: InvestorSummaryRow, layout: "list" | "table", index: number) => ({
    worth: (
      <>
        <Mono className="text-xs tabular-nums">{money(r.positionValue)}</Mono>
        {share(r.positionValue - r.contributed, r.contributed, true)}
      </>
    ),
    owed: (
      <>
        <Mono className="text-xs font-medium tabular-nums">{money(r.owed)}</Mono>
        {share(r.owed - r.contributed, r.contributed, true)}
        {/* How much of the promise their positions cover today: the margin
            column's figure, as a length. */}
        {r.owed > 0 && (
          <>
            <Progress
              value={Math.max(0, Math.min(100, (r.positionValue / r.owed) * 100))}
              aria-label={`How much of what ${r.name} is owed their positions cover`}
              className={cn("mt-1.5 h-1 w-16 bg-foreground/10", layout === "table" ? "ml-auto" : "mx-auto")}
              // A shortfall reads at a glance, not only from the percentage under it.
              indicatorClassName={r.positionValue >= r.owed ? "bg-success/70" : "bg-destructive/70"}
              style={{ "--chart-at": `${Math.min(index, 8) * 60}ms` } as React.CSSProperties}
            />
            <span className="mt-0.5 block text-2xs text-muted-foreground">
              <Mono>{formatPercent(Math.max(0, (r.positionValue / r.owed) * 100), 0)}</Mono> covered
            </span>
          </>
        )}
      </>
    ),
    margin: (
      <>
        <Mono
          className={cn(
            "text-xs tabular-nums",
            statToneClass(r.profitLoss >= 0 ? "positive" : "negative")
          )}
        >
          {money(r.profitLoss)}
        </Mono>
        {share(r.profitLoss, r.owed, true)}
      </>
    ),
  });

  return (
    <div className="@container">
      {/* A list where six columns do not fit; the table where they do. */}
      <ul className="flex flex-col divide-y @2xl:hidden">
        {rows.map((r, i) => {
          const c = cells(r, "list", i);
          return (
            <li key={r.investorId} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                {nameToggle(r, "list")}
                <div className="shrink-0 text-right">
                  <Eyebrow as="div" size="sm">
                    Net in
                  </Eyebrow>
                  <Mono className="text-sm font-semibold tabular-nums">
                    {money(r.contributed)}
                  </Mono>
                </div>
              </div>
              <dl className="grid grid-cols-3 gap-x-3">
                {(
                  [
                    ["Worth now", c.worth, "text-left"],
                    ["Owed", c.owed, "text-center"],
                    ["Margin", c.margin, "text-right"],
                  ] as const
                ).map(([label, body, align]) => (
                  <div key={label} className={cn("flex flex-col gap-1", align)}>
                    <dt>
                      <Eyebrow as="span" size="sm">
                        {label}
                      </Eyebrow>
                    </dt>
                    <dd>{body}</dd>
                  </div>
                ))}
              </dl>
              {open.has(r.investorId) && (
                <div
                  id={panelId(r.investorId, "list")}
                  className="rounded-lg border bg-muted/30 p-3"
                >
                  {movementsOf(r)}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* `Table` already scrolls sideways; a wrapper of its own nested a second
          scroller inside the first. */}
      <div className="hidden @2xl:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Investor</TableHead>
              <TableHead>Movements</TableHead>
              <TableHead className="text-right">Net in</TableHead>
              <TableHead className="text-right">Worth now</TableHead>
              <TableHead className="text-right">Owed</TableHead>
              <TableHead className="text-right">Margin</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => {
              const c = cells(r, "table", i);
              return [
                <TableRow key={r.investorId} className="[&>td]:align-top">
                  <TableCell>{nameToggle(r, "table")}</TableCell>
                  <TableCell>
                    <Mono className="text-xs tabular-nums">{r.movements}</Mono>
                  </TableCell>
                  <TableCell className="text-right">
                    <Mono className="text-xs font-semibold tabular-nums">
                      {money(r.contributed)}
                    </Mono>
                  </TableCell>
                  <TableCell className="text-right">{c.worth}</TableCell>
                  <TableCell className="text-right">{c.owed}</TableCell>
                  <TableCell className="text-right">{c.margin}</TableCell>
                </TableRow>,
                open.has(r.investorId) && (
                  <TableRow key={`${r.investorId}-movements`} className="hover:bg-transparent">
                    <TableCell
                      id={panelId(r.investorId, "table")}
                      colSpan={6}
                      className="bg-muted/30 p-3 whitespace-normal"
                    >
                      {movementsOf(r)}
                    </TableCell>
                  </TableRow>
                ),
              ];
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
