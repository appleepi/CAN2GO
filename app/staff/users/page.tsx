/** /staff/users (admin only, §3, §6): accounts, roles and status. Staff get 403. */
import type { Metadata } from "next";
import { SearchForm } from "@/components/staff/search-form";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { UsersList } from "@/components/staff/users-list";
import { Notice } from "@/components/ui/notice";
import { setActiveAction, setRoleAction } from "@/lib/actions/staff";
import { loadUsers } from "@/lib/data/accounts";
import { requireStaff } from "@/lib/data/viewer";
import { searchQuery } from "@/lib/validation/accounts";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: PageProps<"/staff/users">) {
  const viewer = await requireStaff("/staff/users");
  const query = searchQuery((await searchParams).q);
  const loaded = await loadUsers(query);

  return (
    <StaffFrame viewer={viewer} current="users">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader
          title="Users"
          intro="Everyone who signs up is a customer. Make canteen crew staff, and the owner an admin."
        >
          <SearchForm action="/staff/users" query={query} label="Search accounts" placeholder="Name or email" />
        </StaffPageHeader>
        <div className="mt-6">
          {loaded.ok ? (
            <UsersList users={loaded.data} currentUserId={viewer.userId} setRoleAction={setRoleAction} setActiveAction={setActiveAction} />
          ) : (
            <Notice tone="error">The accounts didn&apos;t load. Check your connection, then reload the page.</Notice>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
