"use client";

import { CalendarPlus, History } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * The barbershop page: a toolbar (which shop, and Book or History), then the
 * chosen tab beside the side column (the account, the shop's location). The
 * toolbar sits above both columns, so the side column lines up with the first
 * card and not with the tabs. Without history (not connected, or an admin
 * looking) there is only booking, so no tabs.
 */
export function BarbershopTabs({
  children,
  history,
  picker,
  aside,
  asideFirstOnPhone = false,
}: {
  children: React.ReactNode;
  history: React.ReactNode | null;
  picker?: React.ReactNode;
  aside: React.ReactNode;
  /** Not connected yet: on a phone the sign-in comes before the form it unlocks. */
  asideFirstOnPhone?: boolean;
}): React.ReactElement {
  const side = <div className={cn("flex min-w-0 flex-col gap-6", asideFirstOnPhone && "max-xl:order-first")}>{aside}</div>;
  if (!history) {
    return (
      <div className="flex flex-col gap-6">
        {picker}
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">{children}</div>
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
            <CalendarPlus data-icon="inline-start" />
            Book
          </TabsTrigger>
          <TabsTrigger value="history">
            <History data-icon="inline-start" />
            History
          </TabsTrigger>
        </TabsList>
      </div>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <TabsContent value="book" className="flex flex-col gap-6">
            {children}
          </TabsContent>
          {/* Mounted while hidden: the shop's record streams in behind the Book tab, ready when opened. */}
          <TabsContent value="history" forceMount className="data-[state=inactive]:hidden">
            {history}
          </TabsContent>
        </div>
        {side}
      </div>
    </Tabs>
  );
}
