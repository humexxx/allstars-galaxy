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
  MoreHorizontal,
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
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { InvestmentMethodsView } from "@/components/portfolio/investment-methods-view";
import type { Holding } from "@/components/portfolio/holdings";
import { HoldingsView } from "@/components/portfolio/holdings-view";
import type { NextInterest } from "@/components/portfolio/next-interest";
import { OwnerKpiGrid } from "@/components/portfolio/owner-kpi-grid";
import { PageHeader } from "@/components/portal/page-header";

import { StatCard, maskValue, maskedCurrency, moneyTone, statToneClass } from "@/components/ui/stat-card";
import { Heading, Mono, Text } from "@/components/ui/typography";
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
} from "@/lib/utils/format";
import { formatShortDay } from "@/lib/utils/date";

import { TransactionsTable } from "@/components/portfolio/transactions-table";
import { InvestorSummaryTable } from "@/components/portfolio/investor-summary-table";
import { MarginChartSkeleton, PerformanceChartSkeleton } from "@/components/portfolio/chart-skeletons";
import { PriceFreshness } from "@/components/portfolio/price-freshness";
import type { CashFlowPoint } from "@/components/portfolio/performance-series";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { useRegisterDevTool } from "@/components/dev-tools/dev-tools-context";

import { createTransactionAction } from "@/app/actions/transactions";
import { deleteManualSnapshotsAction } from "@/app/actions/portfolio-snapshots";
import { repriceContributionsAction } from "@/app/actions/allocations";
import type { MarginPoint } from "@/lib/finance/margin-history";
import type { ChartDataPoint } from "@/types/chart";
import type { UserOption } from "@/types/user";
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
  MethodInvestors,
  PriceFreshnessData,
  TransactionTableRow,
} from "@/types/portfolio";
import { ThumbBar } from "@/components/portal/thumb-bar";
import { deferred, useDeferredMount, useReturnFocus, useWarm } from "@/components/ui/deferred";

type PortfolioData = {
  portfolio: Pick<Portfolio, "id" | "name"> | null;
  stats: PortfolioStats | null;
  transactionCount: number;
  pendingCount: number;
  /** What the account holds, worked out on the server from its rows. */
  holdings: Holding[];
  chartData: ChartDataPoint[];
  /** Approved cash in (+) and out (-), so the performance chart can tell a
   *  deposit from a gain. */
  cashFlows: CashFlowPoint[];
  /** What the last 30 days earned, money moved in or out left aside. */
  recentGain: { gain: number; percent: number };
  /** The interest the 1st of next month credits; null when nothing earns. */
  nextInterest: NextInterest | null;
  methods: InvestmentMethod[];
  isAdmin: boolean;
  users?: UserOption[];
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
    import("@/components/portfolio/margin-chart").then((mod) => mod.MarginChart),
  {
    ssr: false,
    loading: () => <MarginChartSkeleton />,
  }
);

// The page's one form: everyone may open it, most visits do not.
const loadAddTransaction = (): Promise<
  typeof import("@/components/portfolio/add-transaction-dialog")
> => import("@/components/portfolio/add-transaction-dialog");
const AddTransactionDialog = deferred(() =>
  loadAddTransaction().then((mod) => mod.AddTransactionDialog)
);

// Owner and admin forms: fetched when one is opened, not with the page every
// investor loads.
const loadMethodEditor = (): Promise<typeof import("@/components/portfolio/method-editor-dialog")> =>
  import("@/components/portfolio/method-editor-dialog");
const loadAllocation = (): Promise<typeof import("@/components/portfolio/allocation-dialog")> =>
  import("@/components/portfolio/allocation-dialog");
const loadOwnerForms = (): Promise<unknown> => Promise.all([loadMethodEditor(), loadAllocation()]);
const MethodEditorDialog = deferred(() => loadMethodEditor().then((mod) => mod.MethodEditorDialog));
const AllocationDialog = deferred(() => loadAllocation().then((mod) => mod.AllocationDialog));
const ManualSnapshotDialog = deferred(() =>
  import("@/components/portfolio/manual-snapshot-dialog").then((mod) => mod.ManualSnapshotDialog)
);

const PerformanceChart = dynamic(
  () =>
    import("@/components/portfolio/performance-chart").then(
      (mod) => mod.PerformanceChart
    ),
  {
    ssr: false,
    loading: () => <PerformanceChartSkeleton />,
  }
);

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
  const addTransaction = useDeferredMount(loadAddTransaction, isDialogOpen);
  const transactionFocus = useReturnFocus();
  // One for the editor and the allocation form it leads to: both go back to the method's card.
  const methodFocus = useReturnFocus();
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
    data.transactionCount > 0 || data.investorTransactions.length > 0;
  const { pendingCount, holdings } = data;
  // Only someone who runs a method can open them.
  useWarm(loadOwnerForms, data.methodInvestors.length > 0);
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
          badge={data.portfolio && <Badge variant="secondary" className="max-md:hidden">Default</Badge>}
          phoneActions={
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label={hideValues ? "Show values" : "Hide values"}
                aria-pressed={hideValues}
                onClick={() => setHideValues((v) => !v)}
              >
                {hideValues ? <EyeOff /> : <Eye />}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="More portfolio actions">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {hasTransactions ? (
                    <DropdownMenuItem asChild>
                      <a href="/api/portfolio/export" download>
                        {exportLabel}
                      </a>
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem disabled>
                      <Download /> No transactions to export yet
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
          actions={
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="hidden md:inline-flex"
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
                <Button asChild variant="outline" className="hidden md:inline-flex">
                  <a href="/api/portfolio/export" download>
                    {exportLabel}
                  </a>
                </Button>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="hidden md:inline-flex">
                      <Button variant="outline" disabled className="hidden md:inline-flex">
                        {exportLabel}
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>No transactions to export yet</TooltipContent>
                </Tooltip>
              )}
              <ThumbBar>
                <Button
                  onClick={(e) => {
                    transactionFocus.rememberOpener(e.currentTarget);
                    setIsDialogOpen(true);
                  }}
                  onPointerEnter={addTransaction.warm}
                  onFocus={addTransaction.warm}
                >
                  <Plus /> Add transaction
                </Button>
              </ThumbBar>
            </>
          }
        />

        <Tabs defaultValue="overview" className="gap-6">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            {!ownsMethods && <TabsTrigger value="holdings">Holdings</TabsTrigger>}
            <TabsTrigger value="transactions">Transactions</TabsTrigger>
            {/* The catalogue is its owners' workbench; an investor's methods
                are their holdings. */}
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
                      <AlertDescription className="max-w-prose">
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
                    <AlertDescription className="max-w-prose">
                      {pendingCount === 1
                        ? "Your first transaction is waiting for an admin. Your balance and performance fill in once it is approved."
                        : `${pendingCount} transactions are waiting for an admin. Your balance and performance fill in once one is approved.`}
                    </AlertDescription>
                  </Alert>
                )}
                <PortfolioKpiGrid
                  stats={stats}
                  hideValues={hideValues}
                  recentGain={data.recentGain}
                  nextInterest={data.nextInterest}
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

          {/* What is held, apart from the money that went in and out: a
              transaction is an event, a holding is where things stand. */}
          {!ownsMethods && (
            <TabsContent value="holdings">
              <Card>
                <CardContent>
                  <HoldingsView
                    holdings={holdings}
                    interestDay={data.nextInterest?.day ?? null}
                    hasPending={pendingCount > 0}
                    hideValues={hideValues}
                  />
                </CardContent>
              </Card>
            </TabsContent>
          )}

          <TabsContent value="transactions" className="flex flex-col gap-6">
            <div className="flex flex-col gap-3">
              {ownsMethods && (
                <Heading level="h5" as="h2">
                  Yours
                </Heading>
              )}
              <Card>
                <CardContent>
                  <TransactionsTable
                    rows={ownRows}
                    showStatus={ownRows.some((t) => t.status !== "approved")}
                    showPositions={ownsMethods}
                    showBalance={ownsMethods}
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
                    <Heading level="h5" as="h2">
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
                onEditMethod={(method, opener) => {
                  methodFocus.rememberOpener(opener);
                  setEditingMethod(method);
                }}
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
          onCloseAutoFocus={methodFocus.onCloseAutoFocus}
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
          onCloseAutoFocus={methodFocus.onCloseAutoFocus}
        />
      )}

      {addTransaction.mounted && (
        <AddTransactionDialog
          open={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
          methods={enabledMethods}
          onSubmit={handleAddTransaction}
          isAdmin={data.isAdmin}
          users={data.users}
          adminUserId={data.currentUserId}
          onCloseAutoFocus={transactionFocus.onCloseAutoFocus}
        />
      )}

      {data.isAdmin && (
        <ManualSnapshotDialog
          open={isSnapshotDialogOpen}
          onOpenChange={setIsSnapshotDialogOpen}
        />
      )}

      {data.isAdmin && (
        <ConfirmAction
          open={isClearDialogOpen}
          onOpenChange={(open) => !isClearing && setIsClearDialogOpen(open)}
          title="Clear manual snapshots"
          description="This permanently deletes every manual snapshot from every portfolio, not only yours. Snapshots created by the system, by transaction approvals or marked admin enforce stay intact."
          confirmLabel="Clear all manual snapshots"
          cancelLabel="Cancel"
          pending={isClearing}
          pendingLabel="Clearing…"
          onConfirm={handleClearSnapshots}
        />
      )}
    </>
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

/**
 * What an investor opens the page for, each figure once: what they have, what
 * the last month and the whole time earned, and what the next credit will be.
 * The history is the chart's, below; hiding values is the header's.
 */
function PortfolioKpiGrid({
  stats,
  hideValues,
  recentGain,
  nextInterest,
}: {
  stats: PortfolioStats;
  hideValues: boolean;
  /** What the last 30 days earned: the chart's 1M figure, as a card. */
  recentGain: { gain: number; percent: number };
  nextInterest: NextInterest | null;
}): React.ReactElement {
  const money = (v: number): string => maskedCurrency(v, hideValues);
  const direction = (n: number, percent: number, tone: ReturnType<typeof moneyTone>): React.ReactElement => (
    <span className={cn("font-medium", statToneClass(tone))}>
      {n >= 0 ? "up" : "down"} {formatPercent(Math.abs(percent))}
    </span>
  );
  const recentTone = moneyTone(recentGain.gain);
  // Nothing gained is not green: an empty book reads neutral, not as a win.
  const profitTone = moneyTone(stats.allTimeProfit);
  const paying = nextInterest?.methods ?? [];

  const rest: { label: string; value: string; tone?: ReturnType<typeof moneyTone>; sublabel: React.ReactNode }[] = [
    {
      label: "Last 30 days",
      value: hideValues ? formatSignedPercent(recentGain.percent) : formatSignedCurrency(recentGain.gain),
      tone: recentTone,
      sublabel: hideValues ? (
        "Earned in the last 30 days"
      ) : recentTone === undefined ? (
        "Nothing earned yet"
      ) : (
        <>{direction(recentGain.gain, recentGain.percent, recentTone)} on your balance</>
      ),
    },
    {
      label: "Earned in total",
      value: hideValues
        ? formatSignedPercent(stats.allTimeProfitPercentage)
        : formatSignedCurrency(stats.allTimeProfit),
      tone: profitTone,
      sublabel: hideValues ? (
        "On what you put in"
      ) : profitTone === undefined ? (
        "Nothing earned yet"
      ) : (
        <>{direction(stats.allTimeProfit, stats.allTimeProfitPercentage, profitTone)} on what you put in</>
      ),
    },
    {
      label: "Next interest",
      value:
        nextInterest === null
          ? "—"
          : hideValues
            ? maskValue(formatCurrency(nextInterest.amount))
            : formatSignedCurrency(nextInterest.amount),
      sublabel:
        nextInterest === null
          ? "Nothing is earning yet"
          : `On ${formatShortDay(nextInterest.day)} · ${
              paying.length === 1
                ? `${formatPercent(paying[0].monthlyRoi)} a month in ${paying[0].name}`
                : `across ${paying.length} methods`
            }`,
    },
  ];

  return (
    <div className="@container">
      {/* Columns follow the width the grid actually has, not the viewport: at
         1024px the sidebar leaves ~736px, and four cards there clipped every
         figure mid-number. */}
      <div className="grid gap-4 @md:grid-cols-2 @4xl:grid-cols-4">
        <StatCard
          lead
          label="Balance"
          value={money(stats.totalValue)}
          sublabel={
            <>
              {money(stats.costBasis)} put in
              {stats.totalWithdrawn > 0 ? `, ${money(stats.totalWithdrawn)} withdrawn` : ""}
            </>
          }
        />
        {/* One column: the other three are rows of one card, so the balance
            leads and the chart starts within the first screen. */}
        <Card size="sm" className="@md:hidden">
          <CardContent>
            <dl className="flex flex-col gap-3">
              {rest.map((figure) => (
                <div key={figure.label} className="flex items-baseline justify-between gap-3">
                  <dt className="flex min-w-0 flex-col">
                    <span className="font-medium">{figure.label}</span>
                    <Text variant="small" as="span">
                      {figure.sublabel}
                    </Text>
                  </dt>
                  <dd className="shrink-0">
                    <Mono className={cn("text-base font-semibold", statToneClass(figure.tone))}>{figure.value}</Mono>
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        {rest.map((figure) => (
          <StatCard key={figure.label} {...figure} className="hidden @md:flex" />
        ))}
      </div>
    </div>
  );
}
