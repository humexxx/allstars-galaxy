import { AdminTableSkeleton } from "@/components/admin/admin-table-skeleton";

/** The suggestions table on its card; there is nothing above it. */
export default function AdminIntegrationRequestsLoading(): React.ReactElement {
  return (
    <section className="flex flex-col gap-6" aria-hidden="true">
      <AdminTableSkeleton rows={5} />
    </section>
  );
}
