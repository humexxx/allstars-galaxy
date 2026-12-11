import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccountConnection } from "@/components/integrations/account-connection";
import { AddIntegrationButton } from "@/components/integrations/add-integration-button";
import { BarbershopBooking } from "@/components/integrations/barbershop-booking";
import { PageHeader } from "@/components/portal/page-header";
import { PortalPageContainer } from "@/components/portal/page-container";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { getIntegrationDefinition, type IntegrationKey } from "@/lib/integrations/catalog";
import {
  bookingWindow,
  getBookingServices,
  getUserIntegration,
} from "@/lib/services/integrations-service";
import { requireModulePage } from "@/lib/services/module-access-service";
import type { BookingServiceOption } from "@/types/integrations";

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
    <PageHeader
      title={def.name}
      description={`${def.location} · ${def.description}`}
      back={{ href: "/portal/integrations", label: "Integrations" }}
    />
  );

  if (!integration) {
    return (
      <PortalPageContainer>
        {header}
        <EmptyState
          title="Not added yet"
          description="Add it to your integrations to connect your account and book from here."
          action={<AddIntegrationButton integrationKey={key} />}
        />
      </PortalPageContainer>
    );
  }

  let services: BookingServiceOption[] | null = null;
  try {
    services = await getBookingServices(key);
  } catch (err) {
    console.error("[integrations] services unavailable:", err);
  }

  return (
    <PortalPageContainer>
      {header}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {services ? (
            <BarbershopBooking
              integrationKey={key}
              services={services}
              bookingWindow={bookingWindow(key)}
              connected={integration.connected}
            />
          ) : (
            <Alert variant="destructive">
              <AlertTitle>The barbershop did not answer</AlertTitle>
              <AlertDescription>Its booking system is unreachable right now. Try again in a few minutes.</AlertDescription>
            </Alert>
          )}
        </div>
        <div>
          <AccountConnection definition={def} integration={integration} />
        </div>
      </div>
    </PortalPageContainer>
  );
}
