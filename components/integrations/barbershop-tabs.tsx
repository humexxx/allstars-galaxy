"use client";

import { CalendarPlus, History, Pizza, type LucideIcon } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const MAIN: Record<"book" | "order", { label: string; icon: LucideIcon }> = {
  book: { label: "Book", icon: CalendarPlus },
  order: { label: "Order", icon: Pizza },
};

/**
 * An integration's page: a toolbar (which shop, and the main tab or History),
 * then the chosen tab beside the side column (the account, a map, points).
 * The toolbar sits above both columns, so the side column lines up with the
 * first card and not with the tabs; the side column stretches to the left
 * one's height and its last card fills the rest. Without history (not
 * connected, or an admin looking) there is only the main view, so no tabs.
 */
export function BarbershopTabs({
  children,
  history,
  picker,
  aside,
  asideFirstOnPhone = false,
  main = "book",
}: {
  children: React.ReactNode;
  history: React.ReactNode | null;
  picker?: React.ReactNode;
  aside: React.ReactNode;
  /** Not connected yet: on a phone the sign-in comes before the form it unlocks. */
  asideFirstOnPhone?: boolean;
  /** What the main tab does: book an appointment, or order. */
  main?: "book" | "order";
}): React.ReactElement {
  const { label, icon: Icon } = MAIN[main];
  const side = (
    <div className={cn("flex min-w-0 flex-col gap-6 *:last:flex-1", asideFirstOnPhone && "max-xl:order-first")}>{aside}</div>
  );
  if (!history) {
    return (
      <div className="flex flex-col gap-6">
        {picker}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-6 xl:col-span-2 *:last:flex-1">{children}</div>
          {side}
        </div>
      </div>
    );
  }
  return (
    <Tabs defaultValue="book" className="gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {picker}
        <TabsList>
          <TabsTrigger value="book">
            <Icon data-icon="inline-start" />
            {label}
          </TabsTrigger>
          <TabsTrigger value="history">
            <History data-icon="inline-start" />
            History
          </TabsTrigger>
        </TabsList>
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Both columns stretch to the row; each one's last card takes the rest, so their bottoms meet. */}
        <div className="flex min-w-0 flex-col xl:col-span-2">
          <TabsContent value="book" className="flex flex-1 flex-col gap-6 *:last:flex-1">
            {children}
          </TabsContent>
          {/* Mounted while hidden: the shop's record streams in behind the Book tab, ready when opened. */}
          <TabsContent value="history" forceMount className="flex-1 flex-col *:flex-1 data-[state=active]:flex data-[state=inactive]:hidden">
            {history}
          </TabsContent>
        </div>
        {side}
      </div>
    </Tabs>
  );
}
