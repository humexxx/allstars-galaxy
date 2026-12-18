import { PhoneHeader } from "@/components/portal/phone-header";
import type { Metadata } from "next";
import { Suspense } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/portal/page-header";
import { TripForm } from "@/components/travel/trip-form";
import { TripFormSkeleton } from "@/components/travel/trip-form-skeleton";
import { requireModulePage } from "@/lib/services/module-access-service";
import { getRequestTodayIso } from "@/lib/utils/request-today";

export const metadata: Metadata = {
  title: "New trip",
};

export const dynamic = "force-dynamic";

export default async function NewTripPage() {
  await requireModulePage("travel");
  const today = await getRequestTodayIso();
  return (
    <section className="flex flex-col gap-6">
      <PhoneHeader back={{ href: "/portal/entertainment/travel-planner", label: "All trips" }} title="New trip" heading />
      <PageHeader
        className="max-md:hidden"
        back={{ href: "/portal/entertainment/travel-planner", label: "All trips" }}
        title="New trip"
        description="Pick the dates and a cover photo. You can plan the itinerary on the next screen."
      />
      {/* A form caps itself: across the whole page its notes ran to one very long line. */}
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle as="h2">Trip basics</CardTitle>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<TripFormSkeleton />}>
            <TripForm today={today} />
          </Suspense>
        </CardContent>
      </Card>
    </section>
  );
}
