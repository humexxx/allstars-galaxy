"use client";

import { CalendarPlus, History } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * The barbershop page's two jobs: book the next cut, or look back at the
 * past ones. Without history (not connected, or an admin looking) there is
 * only booking, so no tabs at all.
 */
export function BarbershopTabs({
  children,
  history,
}: {
  children: React.ReactNode;
  history: React.ReactNode | null;
}): React.ReactElement {
  if (!history) return <div className="flex flex-col gap-6">{children}</div>;
  return (
    <Tabs defaultValue="book" className="gap-6">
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
      <TabsContent value="book" className="flex flex-col gap-6">
        {children}
      </TabsContent>
      {/* Mounted while hidden: the shop's record streams in behind the Book tab, ready when opened. */}
      <TabsContent value="history" forceMount className="data-[state=inactive]:hidden">
        {history}
      </TabsContent>
    </Tabs>
  );
}
