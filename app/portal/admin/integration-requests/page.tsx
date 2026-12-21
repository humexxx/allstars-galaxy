import type { Metadata } from "next";

import { IntegrationRequestsTable } from "@/components/admin/integration-requests/requests-table";
import { PhoneHeader } from "@/components/portal/phone-header";
import { requireAdminOrRedirect } from "@/lib/services/auth-server";
import { listAllIntegrationRequests } from "@/lib/services/integration-requests-service";

export const metadata: Metadata = {
  title: "Integration requests",
  description: "Services accounts asked to connect, and where each one stands",
};

export default async function AdminIntegrationRequestsPage(): Promise<React.ReactElement> {
  await requireAdminOrRedirect();
  const requests = await listAllIntegrationRequests();

  return (
    <section className="flex flex-col gap-6">
      <h1 className="sr-only">Integration requests</h1>
      <PhoneHeader title="Requests" />
      <IntegrationRequestsTable requests={requests} />
    </section>
  );
}
