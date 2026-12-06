"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import {
  Camera,
  ChartLine,
  CircleDashed,
  Download,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { InvestmentMethodsView } from "@/components/portfolio/investment-methods-view";
import { methodDistribution, type MethodShare } from "@/components/portfolio/method-distribution";
import { MethodEditorDialog } from "@/components/portfolio/method-editor-dialog";
import { AllocationDialog } from "@/components/portal/allocation-dialog";
import { OwnerKpiGrid } from "@/components/portal/owner-kpi-grid";
import { PageHeader } from "@/components/portal/page-header";

import { StatCard, maskValue, statToneClass } from "@/components/ui/stat-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Eyebrow, Heading, Mono, Text } from "@/components/ui/typography";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { runAction } from "@/lib/actions/run";
import { cn } from "@/lib/utils";
import { foldForSearch } from "@/lib/utils/text";
import {
  formatCurrency,
  formatPercent,
  formatSignedCurrency,
  formatSignedPercent,
  moneySign,
} from "@/lib/utils/format";

import { AddTransactionDialog } from "@/components/portfolio/add-transaction-dialog";
import { ManualSnapshotDialog } from "@/components/portfolio/manual-snapshot-dialog";
import { TransactionsTable } from "@/components/portfolio/transactions-table";
import { InvestorSummaryTable } from "@/components/portfolio/investor-summary-table";
import { PriceFreshness } from "@/components/portfolio/price-freshness";
import type { CashFlowPoint } from "@/components/portfolio/performance-series";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useRegisterDevTool } from "@/components/dev-tools/dev-tools-context";

import { createTransactionAction } from "@/app/actions/transactions";
import { deleteManualSnapshotsAction } from "@/app/actions/portfolio-snapshots";
import { repriceContributionsAction } from "@/app/actions/allocations";
import type { MarginPoint } from "@/lib/finance/margin-history";
import type { ChartDataPoint } from "@/types/chart";
import type {
  InvestorBreakdown as InvestorBreakdownRow,
  MarginHistoryInput,
  MethodAllocationSummary,
} from "@/types/margin";
import type {
  AssetOption,
  InvestmentMethod,
  Portfolio,
  PortfolioStats,
  PortfolioTransaction,
  MethodInvestors,
  PriceFreshnessData,
  TransactionTableRow,
} from "@/types/portfolio";

type User = {
  id: string;
  fullName: string | null;
  email: string | null;
};

type PortfolioData = {
  portfolio: Pick<Portfolio, "id" | "name"> | null;
  stats: PortfolioStats | null;
  transactions: PortfolioTransaction[];
  chartData: ChartDataPoint[];
  /** Approved cash in (+) and out (-), so the performance chart can tell a
   *  deposit from a gain. */
  cashFlows: CashFlowPoint[];
  /** What the last 30 days earned, money moved in or out left aside. */
  recentGain: { gain: number; percent: number };
  methods: InvestmentMethod[];
  isAdmin: boolean;
  users?: User[];
  /** Methods this user owns + who holds money in them. Empty for everyone
   *  who doesn't run any. Never folded into the portfolio totals. */
  methodInvestors: MethodInvestors[];
  /** Catalogue of priceable assets, for configuring allocations. */
  priceAssets: AssetOption[];
  /** Each owned method's allocation policy — where new money goes. */
  methodAllocations: MethodAllocationSummary[];
  /** What other people did in the methods this user runs. Empty for everyone
   *  who runs none. */
  investorTransactions: TransactionTableRow[];
  /** The owner's own history, in the shared row shape. */
  transactionRows: TransactionTableRow[];
  /** Margin month by month, for the headline figures. */
  marginHistory: MarginPoint[];
  /** Raw inputs so the chart can re-derive under a filter without a round trip. */
  marginHistoryInput: MarginHistoryInput;
  /** Per-investor drill-down behind the margin. */
  investorBreakdown: InvestorBreakdownRow[];
  /** How much of the book is priced: nothing (`unconfigured`), or all but
   *  `unpriced` contributions. */
  marginStatus: { unconfigured: boolean; unpriced: number };
  /** How old the prices behind the margin are; empty quotes for non-owners. */
  priceFreshness: PriceFreshnessData;
  currentUserId: string;
};

// The owner-only chart pulls recharts into the portfolio chunk for every
// visitor, though only method owners ever see it. Split it so an investor's
// bundle stops paying for the owner's dashboard.
const MarginChart = dynamic(
  () =>
    import("@/components/portal/margin-chart").then((mod) => mod.MarginChart),
  {
    ssr: false,
    loading: () => <Skeleton className="h-80 w-full rounded-xl" />,
  }
);

const PerformanceChart = dynamic(
  () =>
    import("@/components/portfolio/performance-chart").then(
      (mod) => mod.PerformanceChart
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-96 w-full rounded-xl" />,
  }
);

// Statically imported, this one line put recharts back in the chunk the two
// splits above keep it out of. The placeholder is the sparkline's own box.
const Sparkline = dynamic(
  () => import("@/components/portfolio/sparkline").then((mod) => mod.Sparkline),
  {
    ssr: false,
    loading: () => <div className="h-8 w-full" />,
  }
);

/** A sparkline draws nothing under two points, so neither may its placeholder. */
function TrendLine({ data }: { data: ChartDataPoint[] }): React.ReactElement | null {
  return data.length < 2 ? null : <Sparkline data={data} />;
}

export default function PortfolioClientPage({ data }: { data: PortfolioData }) {
  // The transaction form only ever offered live methods; the Methods tab gets
  // the full list because it filters (and can reveal disabled) itself.
  // The Investors tab only exists for people who actually run methods.
  const ownsMethods = data.methodInvestors.length > 0;

  // Rejected rows moved no money; the admin queue keeps them. Pending ones
  // stay, labelled, because they are waiting on somebody.
  const ownRows = useMemo(
    () => data.transactionRows.filter((t) => t.status !== "rejected"),
    [data.transactionRows]
  );

  const investorMovements = useMemo(() => {
    const byInvestor = new Map<string, TransactionTableRow[]>();
    for (const t of data.investorTransactions) {
      if (t.status === "rejected" || !t.investorId) continue;
      const list = byInvestor.get(t.investorId) ?? [];
      list.push(t);
      byInvestor.set(t.investorId, list);
    }
    return byInvestor;
  }, [data.investorTransactions]);

  const [investorQuery, setInvestorQuery] = useState("");

  // Capital per method, straight off the investor aggregate the Managed tab
  // already loads. Only methods this user runs appear here, so a client
  // browsing the catalogue gets nothing.
  const methodCapital = useMemo(
    () =>
      data.methodInvestors.map((m) => ({
        methodId: m.methodId,
        // Net of withdrawals: the holding beside it already is, so a gross
        // figure made every withdrawal read as money the method lost.
        invested:
          m.totalInvested - m.investors.reduce((sum, i) => sum + i.withdrawn, 0),
        holding: m.totalHolding,
        investorCount: m.investors.length,
      })),
    [data.methodInvestors]
  );

  // The default view: one row per person, summarising the relationship rather
  // than listing it. The per-transaction detail already exists a click away.
  const investorSummary = useMemo(
    () =>
      data.investorBreakdown
        .filter((b) => !b.isOwn)
        .map((b) => ({
          ...b,
          // By id: two investors can share a display name (or both fall back
          // to "Unknown"), and the name join summed their movements together.
          movements: investorMovements.get(b.investorId)?.length ?? 0,
        })),
    [data.investorBreakdown, investorMovements]
  );

  const visibleInvestors = useMemo(() => {
    const q = foldForSearch(investorQuery.trim());
    return q
      ? investorSummary.filter((r) => foldForSearch(r.name).includes(q))
      : investorSummary;
  }, [investorSummary, investorQuery]);

  const ownerKpis = useMemo(() => {
    const h = data.marginHistory;
    const last = h[h.length - 1];
    if (!last) return null;
    return {
      contributed: last.invested,
      deployed: last.deployed,
      liability: last.liability,
    };
  }, [data.marginHistory]);

  const enabledMethods = useMemo(
    () => data.methods.filter((m) => m.enabled),
    [data.methods]
  );
  // Stable identity so the methods view's own Set memo actually hits.
  const ownedMethodIds = useMemo(
    () => data.methodInvestors.map((m) => m.methodId),
    [data.methodInvestors]
  );

  const [editingMethod, setEditingMethod] = useState<InvestmentMethod | null>(null);
  const [allocatingMethod, setAllocatingMethod] = useState<InvestmentMethod | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [showCharts, setShowCharts] = useState(true);
  const [hideValues, setHideValues] = useState(false);
  const [isSnapshotDialogOpen, setIsSnapshotDialogOpen] = useState(false);
  const [isClearDialogOpen, setIsClearDialogOpen] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  // ── Dev-drawer registrations ──────────────────────────────────────────────
  // Helpers are memoised so `useRegisterDevTool` only re-registers when the
  // state actually flips, not on every parent render.
  const showChartsTool = useMemo(
    () => ({
      id: "portfolio:show-charts",
      kind: "toggle" as const,
      label: "Show charts",
      description: "Show the chart on the overview tab.",
      section: "View",
      checked: showCharts,
      onChange: setShowCharts,
    }),
    [showCharts]
  );
  const hideValuesTool = useMemo(
    () => ({
      id: "portfolio:hide-values",
      kind: "toggle" as const,
      label: "Hide values",
      description: "Mask dollar amounts (screenshots, demos).",
      section: "View",
      checked: hideValues,
      onChange: setHideValues,
    }),
    [hideValues]
  );
  const repriceTool = useMemo(
    () =>
      ownsMethods
        ? {
            id: "portfolio:reprice",
            kind: "action" as const,
            label: "Reprice contributions",
            description:
              "Value any approved contribution that has no allocation yet, at the price on the day it landed.",
            section: "Admin",
            icon: RefreshCw,
            onRun: async () => {
              const result = await runAction(repriceContributionsAction(), {
                failure: "Failed to reprice contributions",
              });
              if (!result.ok) return;
              const priced = result.data?.priced ?? 0;
              if (priced > 0) {
                toast.success(
                  priced === 1 ? "Priced 1 contribution split" : `Priced ${priced} contribution splits`
                );
              } else {
                toast.info("Nothing new to price");
              }
            },
          }
        : null,
    [ownsMethods]
  );

  const manualSnapshotTool = useMemo(
    () =>
      data.isAdmin
        ? {
            id: "portfolio:manual-snapshot",
            kind: "action" as const,
            label: "Manual snapshot",
            description: "Record every portfolio's value on a chosen day.",
            section: "Admin",
            icon: Camera,
            onRun: () => setIsSnapshotDialogOpen(true),
          }
        : null,
    [data.isAdmin]
  );
  const clearSnapshotsTool = useMemo(
    () =>
      data.isAdmin
        ? {
            id: "portfolio:clear-snapshots",
            kind: "action" as const,
            label: "Clear manual snapshots",
            description:
              "Delete every manual snapshot, across all portfolios. System ones stay.",
            section: "Admin",
            icon: Trash2,
            variant: "destructive" as const,
            onRun: () => setIsClearDialogOpen(true),
          }
        : null,
    [data.isAdmin]
  );

  useRegisterDevTool(showChartsTool);
  useRegisterDevTool(hideValuesTool);
  useRegisterDevTool(repriceTool);
  useRegisterDevTool(manualSnapshotTool);
  useRegisterDevTool(clearSnapshotsTool);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleAddTransaction = async (transactionData: {
    investmentMethodId: string;
    amount: string;
    date: Date;
    notes?: string;
    userId?: string;
  }): Promise<boolean> => {
    const result = await runAction(createTransactionAction(transactionData), {
      failure: "Failed to add transaction",
    });
    if (!result.ok) return false;
    toast.success(
      result.data?.status === "approved" ? "Transaction added and approved" : "Transaction added"
    );
    return true;
  };

  const handleClearSnapshots = async (): Promise<void> => {
    setIsClearing(true);
    const result = await runAction(deleteManualSnapshotsAction(), {
      success: "Manual snapshots deleted",
      failure: "Failed to delete snapshots",
    });
    setIsClearing(false);
    if (result.ok) setIsClearDialogOpen(false);
  };

  // A portfolio with nothing in it yet is the same page at zero.
  const stats = data.stats ?? EMPTY_STATS;

  // Only investors see this one; owners get the margin chart instead.
  const chartSeries = data.chartData;

  const performanceChart =
    chartSeries.some((point) => point.value !== 0) ? (
      <PerformanceChart
        data={chartSeries}
        cashFlows={data.cashFlows}
        hideValues={hideValues}
      />
    ) : (
      <EmptyState
        icon={ChartLine}
        title="Not enough data for the chart"
        description="Approve transactions or capture a snapshot to seed history."
        className="h-96"
      />
    );

  // The file carries the investors' rows too, so an owner with no movements
  // of their own still has something to export.
  const hasTransactions =
    data.transactions.length > 0 || data.investorTransactions.length > 0;
  const pendingCount = data.transactions.filter((t) => t.status === "pending").length;
  const exportLabel = (
    <>
      <Download /> Export CSV
    </>
  );

  return (
    <>
      <div className="flex flex-col gap-6">
        {/* All transient controls (charts toggle, snapshots, destructive admin
            ops) live in the dev drawer; the header keeps what a reader uses. */}
        <PageHeader
          size="compact"
          title={data.portfolio?.name ?? "Portfolio"}
          badge={data.portfolio && <Badge variant="secondary">Default</Badge>}
          actions={
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={hideValues ? "Show values" : "Hide values"}
                    aria-pressed={hideValues}
                    onClick={() => setHideValues((v) => !v)}
                  >
                    {hideValues ? <EyeOff /> : <Eye />}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{hideValues ? "Show values" : "Hide values"}</TooltipContent>
              </Tooltip>

              {/* A plain link, not a fetch + blob: the browser handles the
                  download natively and the route's Content-Disposition names
                  the file. Disabled with no rows so it can't hand back a
                  header-only CSV — wrapped in a focusable span so the reason
                  still shows on hover and focus. */}
              {hasTransactions ? (
                <Button asChild variant="outline">
                  <a href="/api/portfolio/export" download>
                    {exportLabel}
                  </a>
                </Button>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0}>
                      <Button variant="outline" disabled>
                        {exportLabel}
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>No transactions to export yet</TooltipContent>
                </Tooltip>
              )}
              <Button onClick={() => setIsDialogOpen(true)}>
                <Plus /> Add transaction
              </Button>
            </>
          }
        />

        <Tabs defaultValue="overview" className="gap-6">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="transactions">Transactions</TabsTrigger>
            {/* The catalogue is its owners' workbench; an investor's methods
                are on the Overview, by what they hold in each. */}
            {ownsMethods && <TabsTrigger value="methods">Methods</TabsTrigger>}
          </TabsList>

          <TabsContent value="overview" className="flex flex-col gap-6">
            {/* Owners and investors need different headlines. An investor's
                portfolio value IS their position. An owner's "portfolio value"
                is the sum of what they OWE, so showing it as the headline made
                a badly underwater book read as growth. */}
            {ownsMethods ? (
              ownerKpis === null ? (
                <OwnerKpiGrid kpis={EMPTY_OWNER_KPIS} priced hideValues={hideValues} />
              ) : (
                <>
                  {data.marginStatus.unpriced > 0 && !data.marginStatus.unconfigured && (
                    <Alert variant="warning">
                      <CircleDashed />
                      <AlertDescription>
                        {data.marginStatus.unpriced === 1
                          ? "1 approved contribution is not priced yet, so Allocations and Margin leave it out until the daily price run values it."
                          : `${data.marginStatus.unpriced} approved contributions are not priced yet, so Allocations and Margin leave them out until the daily price run values them.`}
                      </AlertDescription>
                    </Alert>
                  )}
                  <OwnerKpiGrid
                    kpis={ownerKpis}
                    priced={!data.marginStatus.unconfigured}
                    hideValues={hideValues}
                  />
                </>
              )
            ) : (
              <>
                {pendingCount > 0 && !hasSettledMoney(stats) && (
                  <Alert>
                    <CircleDashed />
                    <AlertDescription>
                      {pendingCount === 1
                        ? "Your first transaction is waiting for an admin. Your balance and performance fill in once it is approved."
                        : `${pendingCount} transactions are waiting for an admin. Your balance and performance fill in once one is approved.`}
                    </AlertDescription>
                  </Alert>
                )}
                <PortfolioKpiGrid
                  stats={stats}
                  hideValues={hideValues}
                  onToggleHideValues={() => setHideValues((v) => !v)}
                  sparkline={data.chartData}
                  recentGain={data.recentGain}
                  methods={methodDistribution(data.transactions)}
                />
              </>
            )}

            {/* Exactly one chart. Owners get allocations against what is owed —
                the gap between the two lines is the margin. Everyone else gets
                the ordinary performance chart. */}
            {/* The per-person view is the chart's investor filter, and each
                person's movements open from the Transactions tab. */}
            {ownsMethods ? (
              showCharts && (
                <Card>
                  <CardContent>
                    {data.marginStatus.unconfigured ? (
                      // With nothing priced, Allocations is a flat zero
                      // under the owed line — which reads as a total loss.
                      <EmptyState
                        icon={ChartLine}
                        title="Nothing is priced yet"
                        description="Set where each method's money goes (Methods tab, edit a method). The daily price run then values every contribution at its day's price."
                      />
                    ) : (
                      <MarginChart
                        input={data.marginHistoryInput}
                        hideValues={hideValues}
                        status={<PriceFreshness {...data.priceFreshness} />}
                      />
                    )}
                  </CardContent>
                </Card>
              )
            ) : (
              showCharts && performanceChart
            )}
          </TabsContent>

          <TabsContent value="transactions" className="flex flex-col gap-6">
            <div className="flex flex-col gap-3">
              {ownsMethods && (
                <Heading level="h5" as="h2" className="text-muted-foreground">
                  Yours
                </Heading>
              )}
              <Card>
                <CardContent>
                  <TransactionsTable
                    rows={ownRows}
                    showStatus={ownRows.some((t) => t.status !== "approved")}
                    showPositions={ownsMethods}
                    balanceLabel="Balance"
                    hideValues={hideValues}
                  />
                </CardContent>
              </Card>
            </div>

            {ownsMethods && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <Heading level="h5" as="h2" className="text-muted-foreground">
                      Investors
                    </Heading>
                    <Text variant="small">
                      One line per person investing in the methods you run. Open
                      one to see each of their movements.
                    </Text>
                  </div>
                  {investorSummary.length > 0 && (
                    <InputGroup className="sm:max-w-64">
                      <InputGroupAddon>
                        <Search aria-hidden />
                      </InputGroupAddon>
                      <InputGroupInput
                        placeholder="Filter by name…"
                        value={investorQuery}
                        onChange={(e) => setInvestorQuery(e.target.value)}
                        aria-label="Filter investors by name"
                      />
                      {investorQuery && (
                        <InputGroupAddon align="inline-end">
                          <InputGroupButton
                            size="icon-xs"
                            aria-label="Clear the filter"
                            onClick={() => setInvestorQuery("")}
                          >
                            <X />
                          </InputGroupButton>
                        </InputGroupAddon>
                      )}
                    </InputGroup>
                  )}
                </div>
                <Card>
                  <CardContent>
                    {visibleInvestors.length === 0 && investorQuery ? (
                      <EmptyState
                        icon={Search}
                        title="No investor matches your filter"
                        action={
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setInvestorQuery("")}
                          >
                            Clear filter
                          </Button>
                        }
                      />
                    ) : (
                      <InvestorSummaryTable
                        rows={visibleInvestors}
                        movements={investorMovements}
                        hideValues={hideValues}
                      />
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>

          {/* The deep view of the methods catalogue, folded in from what used
              to be its own /portal/investment-methods page. */}
          {ownsMethods && (
            <TabsContent value="methods">
              <InvestmentMethodsView
                methods={data.methods}
                ownedMethodIds={ownedMethodIds}
                allocations={data.methodAllocations}
                capital={methodCapital}
                hideValues={hideValues}
                onEditMethod={setEditingMethod}
              />
            </TabsContent>
          )}
        </Tabs>
      </div>

      {editingMethod && (
        <MethodEditorDialog
          method={editingMethod}
          allocations={
            data.methodAllocations.find((a) => a.methodId === editingMethod.id)
              ?.allocations ?? []
          }
          onEditAllocation={() => {
            setAllocatingMethod(editingMethod);
            setEditingMethod(null);
          }}
          onClose={() => setEditingMethod(null)}
        />
      )}

      {allocatingMethod && (
        <AllocationDialog
          open
          methodId={allocatingMethod.id}
          methodName={allocatingMethod.name}
          assets={data.priceAssets}
          initial={
            data.methodAllocations.find((a) => a.methodId === allocatingMethod.id)
              ?.allocations ?? []
          }
          onClose={() => setAllocatingMethod(null)}
        />
      )}

      <AddTransactionDialog
        open={isDialogOpen}
        onClose={() => setIsDialogOpen(false)}
        methods={enabledMethods}
        onSubmit={handleAddTransaction}
        isAdmin={data.isAdmin}
        users={data.users}
        adminUserId={data.currentUserId}
      />

      {data.isAdmin && (
        <ManualSnapshotDialog
          open={isSnapshotDialogOpen}
          onOpenChange={setIsSnapshotDialogOpen}
        />
      )}

      {data.isAdmin && (
        <AlertDialog
          open={isClearDialogOpen}
          onOpenChange={(open) => !isClearing && setIsClearDialogOpen(open)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Clear manual snapshots</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently deletes every manual snapshot from every
                portfolio, not only yours. Snapshots created by the system, by
                transaction approvals or marked admin enforce stay intact.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isClearing}>Cancel</AlertDialogCancel>
              {/* preventDefault keeps the dialog open until the delete settles:
                  Radix closes on click, which hid the pending label and let a
                  failure arrive with no dialog to show it in. */}
              <AlertDialogAction
                variant="destructive"
                onClick={(e) => {
                  e.preventDefault();
                  void handleClearSnapshots();
                }}
                disabled={isClearing}
              >
                {isClearing && <Spinner />}
                {isClearing ? "Clearing…" : "Clear all manual snapshots"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

/** Slots of the categorical palette, in order; a method past them is "Other". */
const METHOD_COLORS = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4"];

/**
 * Where the money sits: one bar split by method, then each method's share.
 * Shares, never amounts, so the card needs no masking. Past four methods the
 * rest are one "Other" slice — the palette is five slots that are not cycled.
 */
function MethodDistributionCard({ methods }: { methods: MethodShare[] }): React.ReactElement {
  const named = methods.slice(0, METHOD_COLORS.length);
  const rest = methods.slice(METHOD_COLORS.length);
  const slices = [
    ...named.map((m, i) => ({ key: m.methodId, name: m.name, share: m.share, color: METHOD_COLORS[i] })),
    ...(rest.length > 0
      ? [{ key: "other", name: `${rest.length} more`, share: rest.reduce((s, m) => s + m.share, 0), color: "bg-chart-5" }]
      : []),
  ];
  const positions = methods.reduce((sum, m) => sum + m.positions, 0);
  return (
    <Card size="sm">
      <CardHeader>
        <Eyebrow as="div">By method</Eyebrow>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {slices.length === 0 ? (
          <Text variant="small">Nothing held in a method yet.</Text>
        ) : (
          <>
            <div
              role="img"
              aria-label={slices.map((s) => `${s.name} ${formatPercent(s.share * 100)}`).join(", ")}
              className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
            >
              {slices.map((s) => (
                <span key={s.key} className={s.color} style={{ width: `${Math.max(s.share * 100, 2)}%` }} />
              ))}
            </div>
            <ul className="flex flex-col gap-1">
              {slices.map((s) => (
                <li key={s.key} className="flex items-center justify-between gap-3 text-xs">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className={cn("size-2 shrink-0 rounded-full", s.color)} />
                    <span className="truncate">{s.name}</span>
                  </span>
                  <Mono className="shrink-0 text-xs">{formatPercent(s.share * 100)}</Mono>
                </li>
              ))}
            </ul>
            <Text variant="small" as="p">
              {positions} {positions === 1 ? "position" : "positions"} in {methods.length}{" "}
              {methods.length === 1 ? "method" : "methods"}
            </Text>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Any approved money at all — otherwise the KPI grid is four zeros. */
const EMPTY_STATS: PortfolioStats = {
  totalValue: 0,
  costBasis: 0,
  totalWithdrawn: 0,
  allTimeProfit: 0,
  allTimeProfitPercentage: 0,
  totalInvestmentMethods: 0,
  activeTransactions: 0,
};

const EMPTY_OWNER_KPIS = { contributed: 0, deployed: 0, liability: 0 };

function hasSettledMoney(stats: PortfolioStats): boolean {
  return stats.costBasis > 0 || stats.totalWithdrawn > 0 || stats.activeTransactions > 0;
}

function PortfolioKpiGrid({
  stats,
  hideValues,
  onToggleHideValues,
  sparkline,
  recentGain,
  methods,
}: {
  stats: PortfolioStats;
  hideValues: boolean;
  onToggleHideValues: () => void;
  /** Value history behind the headline figure — drawn as a bare trend line,
   *  no axes, so the number carries a direction without a second chart. */
  sparkline: ChartDataPoint[];
  /** What the last 30 days earned: the chart's 1M figure, as a card. */
  recentGain: { gain: number; percent: number };
  /** What is held in each method, biggest first. */
  methods: MethodShare[];
}) {
  // Nothing gained is not green: an empty book reads neutral, not as a win.
  const profitTone =
    moneySign(stats.allTimeProfit) > 0 ? "positive" : moneySign(stats.allTimeProfit) < 0 ? "negative" : undefined;
  const profitSublabel = (
    <span className={cn("font-medium", statToneClass(profitTone))}>
      {stats.allTimeProfit >= 0 ? "up" : "down"}{" "}
      {formatPercent(Math.abs(stats.allTimeProfitPercentage))}
    </span>
  );
  const money = (v: number): string => (hideValues ? maskValue(formatCurrency(v)) : formatCurrency(v));
  const recentTone =
    moneySign(recentGain.gain) > 0 ? "positive" : moneySign(recentGain.gain) < 0 ? "negative" : undefined;

  return (
    <div className="@container">
      {/* Columns follow the width the grid actually has, not the viewport: at
         1024px the sidebar leaves ~736px, and four cards there clipped every
         figure mid-number. */}
      <div className="grid gap-4 @md:grid-cols-2 @4xl:grid-cols-4">
        <StatCard
          label="Total value"
          value={
            hideValues
              ? maskValue(formatCurrency(stats.totalValue))
              : formatCurrency(stats.totalValue)
          }
          tone={moneySign(stats.totalValue) > 0 ? "positive" : undefined}
          sublabel="Your balance today"
          chart={<TrendLine data={sparkline} />}
          action={
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              onClick={onToggleHideValues}
              aria-label={hideValues ? "Show portfolio values" : "Hide portfolio values"}
              aria-pressed={hideValues}
            >
              {hideValues ? <EyeOff /> : <Eye />}
            </Button>
          }
        />
        <StatCard
          label="Last 30 days"
          value={hideValues ? formatSignedPercent(recentGain.percent) : formatSignedCurrency(recentGain.gain)}
          tone={recentTone}
          sublabel={
            hideValues ? (
              "Return over the last 30 days"
            ) : recentTone === undefined ? (
              "No change in your balance"
            ) : (
              <>
                <span className={cn("font-medium", statToneClass(recentTone))}>
                  {recentGain.gain >= 0 ? "up" : "down"} {formatPercent(Math.abs(recentGain.percent))}
                </span>{" "}
                on your balance, interest included
              </>
            )
          }
        />
        <StatCard
          label="All-time profit"
          value={
            hideValues
              ? formatSignedPercent(stats.allTimeProfitPercentage)
              : formatSignedCurrency(stats.allTimeProfit)
          }
          tone={profitTone}
          sublabel={
            <>
              {profitSublabel} on {money(stats.costBasis)} put in
              {stats.totalWithdrawn > 0 ? `, ${money(stats.totalWithdrawn)} withdrawn` : ""}
            </>
          }
        />
        <MethodDistributionCard methods={methods} />
      </div>
    </div>
  );
}
