import { PhoneHeader } from "@/components/portal/phone-header";
import type { Metadata } from "next";
import { getAdminTransactions } from "@/lib/services/admin-service";
import { getAllUsers } from "@/lib/services/user-service";
import { DataTable } from "@/components/admin/transactions/data-table";
import { TransactionFilters } from "@/components/admin/transactions/filters";
import { requireAdminOrRedirect } from "@/lib/services/auth-server";
import { adminTransactionFiltersSchema } from "@/schemas/admin";

export const metadata: Metadata = {
  title: "Transaction management",
  description: "Approve or reject user transactions and manage investment requests",
};

type AdminTransactionsPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function AdminTransactionsPage({
  searchParams,
}: AdminTransactionsPageProps) {
  await requireAdminOrRedirect();

  // Every field falls back instead of failing, so this cannot throw — and a
  // partial id never reaches `users.id = $1`, where Postgres would reject it.
  const filters = adminTransactionFiltersSchema.parse(await searchParams);
  const [data, users] = await Promise.all([getAdminTransactions(filters), getAllUsers()]);

  return (
    <section className="flex flex-col gap-6">
      <h1 className="sr-only">Transaction management</h1>
      <PhoneHeader title="Transactions" />
      <TransactionFilters
        users={users.map((u) => ({ id: u.id, fullName: u.fullName, email: u.email }))}
      />
      <DataTable
        data={data}
        queue={filters.status === "pending" && !filters.userId && !filters.type}
      />
    </section>
  );
}
