import type { Metadata } from "next";

import { IntegrationsCatalog } from "@/components/integrations/integrations-catalog";
import { PageHeader } from "@/components/portal/page-header";
import { PortalPageContainer } from "@/components/portal/page-container";
import { listMyIntegrationRequests } from "@/lib/services/integration-requests-service";
import { listUserIntegrations } from "@/lib/services/integrations-service";
import { requireModulePage } from "@/lib/services/module-access-service";

export const metadata: Metadata = {
  title: "Integrations",
  description: "Connect the services you use and let the portal do the routine for you",
};

export default async function IntegrationsPage(): Promise<React.ReactElement> {
  const ctx = await requireModulePage("integrations");
  const [added, suggestions] = await Promise.all([
    listUserIntegrations(ctx.effectiveUserId),
    // A suggestion is the account holder's own: none is shown or sent while impersonating.
    ctx.isImpersonating ? null : listMyIntegrationRequests(ctx.effectiveUserId),
  ]);

  return (
    <PortalPageContainer>
      <PageHeader
        title="Integrations"
        description="Connect the places you book with, and do the routine from here."
      />
      <IntegrationsCatalog added={added} suggestions={suggestions} />
    </PortalPageContainer>
  );
}
