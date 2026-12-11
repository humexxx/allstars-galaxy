import type { Metadata } from "next";

import { IntegrationsCatalog } from "@/components/integrations/integrations-catalog";
import { PageHeader } from "@/components/portal/page-header";
import { PortalPageContainer } from "@/components/portal/page-container";
import { listUserIntegrations } from "@/lib/services/integrations-service";
import { requireModulePage } from "@/lib/services/module-access-service";

export const metadata: Metadata = {
  title: "Integrations",
  description: "Connect the services you use and let the portal do the routine for you",
};

export default async function IntegrationsPage(): Promise<React.ReactElement> {
  const ctx = await requireModulePage("integrations");
  const added = await listUserIntegrations(ctx.effectiveUserId);

  return (
    <PortalPageContainer>
      <PageHeader
        title="Integrations"
        description="Connect the places you book with, and do the routine from here."
      />
      <IntegrationsCatalog added={added} />
    </PortalPageContainer>
  );
}
