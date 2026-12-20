import { Text } from "@/components/ui/typography";
import { PhoneHeader } from "@/components/portal/phone-header";
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccountConnection } from "@/components/integrations/account-connection";
import { AddIntegrationButton } from "@/components/integrations/add-integration-button";
import { BarbershopBooking } from "@/components/integrations/barbershop-booking";
import { FoodOrder } from "@/components/integrations/food-order";
import { BarbershopTabs } from "@/components/integrations/barbershop-tabs";
import { PastAppointments, PastAppointmentsSkeleton } from "@/components/integrations/past-appointments";
import { UpcomingAppointments } from "@/components/integrations/upcoming-appointments";
import { BookingCardSkeleton, FoodOrderCardSkeleton } from "@/components/integrations/integration-skeletons";
import { PageHeader } from "@/components/portal/page-header";
import { PortalPageContainer } from "@/components/portal/page-container";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { getIntegrationDefinition, type IntegrationKey } from "@/lib/integrations/catalog";
import {
  bookingWindow,
  getBookingServices,
  getPastAppointments,
  getUserIntegration,
} from "@/lib/services/integrations-service";
import { getFoodOrderSetup, ordersEnabled } from "@/lib/services/food-order-service";
import { requireModulePage } from "@/lib/services/module-access-service";
import { Refusal } from "@/lib/errors/refusal";
import type { BookingServiceOption, FoodOrderSetup, PastAppointment } from "@/types/integrations";

type Params = { params: Promise<{ key: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const def = getIntegrationDefinition((await params).key);
  return { title: def ? `${def.name} · Integrations` : "Integrations" };
}

export default async function IntegrationPage({ params }: Params): Promise<React.ReactElement> {
  const ctx = await requireModulePage("integrations");
  const def = getIntegrationDefinition((await params).key);
  if (!def) notFound();
  const key = def.key as IntegrationKey;

  const integration = await getUserIntegration(ctx.effectiveUserId, key);
  const header = (
    <>
      <PhoneHeader back={{ href: "/portal/integrations", label: "Integrations" }} title={def.name} heading />
      <PageHeader
      className="max-md:hidden"
      title={def.name}
      description={`${def.location} · ${def.description}`}
      back={{ href: "/portal/integrations", label: "Integrations" }}
      />
      {/* The top bar has the name on a phone; this line it has no room for. */}
      <Text variant="muted" className="md:hidden">{`${def.location} · ${def.description}`}</Text>
    </>
  );

  if (!integration) {
    return (
      <PortalPageContainer>
        {header}
        <EmptyState
          title="Not added yet"
          description="Add it to your integrations to connect your account and use it from here."
          action={<AddIntegrationButton integrationKey={key} />}
        />
      </PortalPageContainer>
    );
  }

  const food = def.provider.kind === "papajohns-order";
  return (
    <PortalPageContainer>
      {header}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="flex flex-col gap-6 xl:col-span-2">
          {food ? (
            <Suspense fallback={<FoodOrderCardSkeleton />}>
              <FoodOrderPanel
                userId={ctx.effectiveUserId}
                integrationKey={key}
                connected={integration.connected}
                impersonating={ctx.isImpersonating}
              />
            </Suspense>
          ) : (
            <BarbershopTabs
              // Read with the owner's own sign-in, so never for an admin looking at the account.
              history={
                integration.connected && !ctx.isImpersonating ? (
                  <Suspense fallback={<PastAppointmentsSkeleton />}>
                    <PastAppointmentsPanel userId={ctx.effectiveUserId} integrationKey={key} />
                  </Suspense>
                ) : null
              }
            >
              <UpcomingAppointments
                integrationKey={key}
                appointments={integration.upcoming}
                readOnly={ctx.isImpersonating}
              />
              {/* The shop answers slowly; the header and the account card do not wait for it. */}
              <Suspense fallback={<BookingCardSkeleton />}>
                <BookingPanel integrationKey={key} connected={integration.connected} />
              </Suspense>
            </BarbershopTabs>
          )}
        </div>
        {/* Not connected yet: on a phone the sign-in comes before the form it unlocks. */}
        <div className={integration.connected ? undefined : "max-xl:order-first"}>
          <AccountConnection definition={def} integration={integration} />
        </div>
      </div>
    </PortalPageContainer>
  );
}

async function FoodOrderPanel({
  userId,
  integrationKey,
  connected,
  impersonating,
}: {
  userId: string;
  integrationKey: IntegrationKey;
  connected: boolean;
  impersonating: boolean;
}): Promise<React.ReactElement> {
  if (!connected) {
    return (
      <Alert>
        <AlertTitle>Connect your Papa John&apos;s account</AlertTitle>
        <AlertDescription>
          Your addresses and the store that delivers to you come from your account. Connect it to set up your order.
        </AlertDescription>
      </Alert>
    );
  }
  if (impersonating) {
    return (
      <Alert>
        <AlertTitle>Only the account owner can order</AlertTitle>
        <AlertDescription>The order is read and placed with their own Papa John&apos;s account.</AlertDescription>
      </Alert>
    );
  }
  let setup: FoodOrderSetup | null = null;
  let problem = "Papa John's is unreachable right now. Try again in a few minutes.";
  try {
    setup = await getFoodOrderSetup(userId, integrationKey);
  } catch (err) {
    if (err instanceof Refusal) problem = err.message;
    else console.error("[integrations] papa john's unavailable:", err);
  }
  return setup ? (
    <FoodOrder integrationKey={integrationKey} setup={setup} ordersEnabled={ordersEnabled()} />
  ) : (
    <Alert variant="destructive">
      <AlertTitle>Papa John&apos;s did not answer</AlertTitle>
      <AlertDescription>{problem}</AlertDescription>
    </Alert>
  );
}

async function PastAppointmentsPanel({
  userId,
  integrationKey,
}: {
  userId: string;
  integrationKey: IntegrationKey;
}): Promise<React.ReactElement> {
  let appointments: PastAppointment[] | null = null;
  let problem: string | undefined;
  try {
    appointments = await getPastAppointments(userId, integrationKey);
  } catch (err) {
    // A refusal is the owner's to fix (a changed password, a sign-in that no longer opens).
    if (err instanceof Refusal) problem = err.message;
    else console.error("[integrations] past appointments unavailable:", err);
  }
  return <PastAppointments appointments={appointments} today={bookingWindow(integrationKey).first} problem={problem} />;
}

async function BookingPanel({
  integrationKey,
  connected,
}: {
  integrationKey: IntegrationKey;
  connected: boolean;
}): Promise<React.ReactElement> {
  let services: BookingServiceOption[] | null = null;
  try {
    services = await getBookingServices(integrationKey);
  } catch (err) {
    console.error("[integrations] services unavailable:", err);
  }
  return services ? (
    <BarbershopBooking
      integrationKey={integrationKey}
      services={services}
      bookingWindow={bookingWindow(integrationKey)}
      connected={connected}
    />
  ) : (
    <Alert variant="destructive">
      <AlertTitle>The barbershop did not answer</AlertTitle>
      <AlertDescription>Its booking system is unreachable right now. Try again in a few minutes.</AlertDescription>
    </Alert>
  );
}
