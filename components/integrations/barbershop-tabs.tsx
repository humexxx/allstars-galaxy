"use client";

import { createContext, useContext, useState } from "react";
import { Bike, CalendarPlus, Gift, History, Pizza, UserRound, type LucideIcon } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const MAIN: Record<"book" | "order", { label: string; icon: LucideIcon }> = {
  book: { label: "Book", icon: CalendarPlus },
  order: { label: "Order", icon: Pizza },
};

/**
 * An integration's page: a toolbar (which shop, and its tabs), then the chosen
 * tab beside the side column (a map, points). The toolbar sits above both
 * columns, so the side column lines up with the first card and not with the
 * tabs. The side column keeps its own size. The tabs are the main one (Book or Order), History when it can be
 * read, Points for a loyalty programme, and Account. Until the account is connected, Account is the only one
 * that opens and the page starts on it; connecting draws the page again on
 * the main tab. Without an account to set (not added yet) there are no tabs.
 */
export function BarbershopTabs({
  children,
  history = null,
  points = null,
  current = null,
  initialTab,
  sides,
  account,
  connected = false,
  picker,
  aside,
  main = "book",
}: {
  children: React.ReactNode;
  history?: React.ReactNode | null;
  /** The order under way, while there is one. */
  current?: React.ReactNode | null;
  /** A tab's own side column, in place of `aside` while that tab is open. */
  sides?: Partial<Record<"current" | "history" | "points", React.ReactNode>>;
  /** The tab to open on, from the address (`?tab=current`); ignored when it is not one shown. */
  initialTab?: string;
  /** A points tab, for an integration with a loyalty programme. */
  points?: React.ReactNode | null;
  /** The account card. Absent before the integration is added: then the page has no tabs. */
  account?: React.ReactNode;
  connected?: boolean;
  picker?: React.ReactNode;
  aside?: React.ReactNode | null;
  /** What the main tab does: book an appointment, or order. */
  main?: "book" | "order";
}): React.ReactElement {
  const { label, icon: Icon } = MAIN[main];
  const hasSide = (aside !== null && aside !== undefined && aside !== false) || Object.keys(sides ?? {}).length > 0;
  const wide = hasSide ? "xl:col-span-2" : "xl:col-span-3";
  const shown = ["main", "account", ...(current !== null ? ["current"] : []), ...(history !== null ? ["history"] : []), ...(points !== null ? ["points"] : [])];
  // Until the account is connected only its tab opens; once it is, the page opens on the main tab.
  const [picked, setTab] = useState<string | null>(initialTab && shown.includes(initialTab) ? initialTab : null);
  const tab = !connected ? "account" : picked && shown.includes(picked) ? picked : "main";
  const own = Object.entries(sides ?? {}).filter(([t]) => shown.includes(t));
  // Every side stays mounted, so each streams in behind its tab; only the open tab's shows. The side
  // column keeps its own height: a map that stretched to the left column grew with it.
  const side = hasSide ? (
    <div className="flex min-w-0 flex-col gap-6 self-start">
      <div className={cn("flex flex-col gap-6", own.some(([t]) => t === tab) && "hidden")}>{aside}</div>
      {own.map(([t, node]) => (
        <div key={t} className={cn("flex flex-col gap-6", t !== tab && "hidden")}>
          {node}
        </div>
      ))}
    </div>
  ) : null;

  if (account === undefined) {
    return (
      <div className="flex flex-col gap-6">
        {picker}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className={cn("flex min-w-0 flex-col gap-6 *:last:flex-1", wide)}>{children}</div>
          {side}
        </div>
      </div>
    );
  }

  return (
    <IntegrationTabContext.Provider value={setTab}>
    <Tabs value={tab} onValueChange={(v) => connected && setTab(v)} className="gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {picker}
        <TabsList>
          <TabsTrigger value="main" disabled={!connected}>
            <Icon data-icon="inline-start" />
            {label}
          </TabsTrigger>
          {current !== null && (
            <TabsTrigger value="current" disabled={!connected}>
              <Bike data-icon="inline-start" />
              Current
            </TabsTrigger>
          )}
          {history !== null && (
            <TabsTrigger value="history" disabled={!connected}>
              <History data-icon="inline-start" />
              History
            </TabsTrigger>
          )}
          {points !== null && (
            <TabsTrigger value="points" disabled={!connected}>
              <Gift data-icon="inline-start" />
              Points
            </TabsTrigger>
          )}
          <TabsTrigger value="account">
            <UserRound data-icon="inline-start" />
            Account
          </TabsTrigger>
        </TabsList>
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className={cn("flex min-w-0 flex-col", wide)}>
          {/* Mounted while hidden: the order card draws the side column's favourites, which stay on every tab. */}
          <TabsContent
            value="main"
            forceMount
            className="flex-1 flex-col gap-6 *:last:flex-1 data-[state=active]:flex data-[state=inactive]:hidden"
          >
            {children}
          </TabsContent>
          {current !== null && (
            <TabsContent value="current" className="flex flex-1 flex-col gap-6">
              {current}
            </TabsContent>
          )}
          {history !== null && (
            // Mounted while hidden: the record streams in behind the main tab, ready when opened.
            <TabsContent value="history" forceMount className="flex-1 flex-col *:flex-1 data-[state=active]:flex data-[state=inactive]:hidden">
              {history}
            </TabsContent>
          )}
          {points !== null && (
            <TabsContent value="points" className="flex flex-1 flex-col gap-6 *:last:flex-1">
              {points}
            </TabsContent>
          )}
          <TabsContent value="account" className="flex flex-col gap-6">
            {account}
          </TabsContent>
        </div>
        {side}
      </div>
    </Tabs>
    </IntegrationTabContext.Provider>
  );
}

const IntegrationTabContext = createContext<(tab: string) => void>(() => {});

/** Opens one of the integration page's tabs, for a control outside the tab bar (a favourite in the side column). */
export function useIntegrationTab(): (tab: string) => void {
  return useContext(IntegrationTabContext);
}
