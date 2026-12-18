import { PhoneHeader } from "@/components/portal/phone-header";
import type { Metadata } from "next";
import { requireAdminOrRedirect } from "@/lib/services/auth-server";
import { getAllUsers } from "@/lib/services/user-service";
import { UsersTable } from "@/components/admin/users/users-table";

export const metadata: Metadata = {
  title: "Users",
  description: "View and manage users",
};

export default async function AdminUsersPage() {
  const admin = await requireAdminOrRedirect();
  const users = await getAllUsers();

  return (
    <section className="flex flex-col gap-6">
      <h1 className="sr-only">Users</h1>
      <PhoneHeader title="Users" />
      <UsersTable users={users} currentAdminId={admin.id} />
    </section>
  );
}
