/** /staff/customers (staff and admin, §5.1): search customer records. */
import type { Metadata } from "next";
import { CustomersList } from "@/components/staff/customers-list";
import { SearchForm } from "@/components/staff/search-form";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { searchCustomers } from "@/lib/data/accounts";
import { requireStaff } from "@/lib/data/viewer";
import { searchQuery } from "@/lib/validation/accounts";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: PageProps<"/staff/customers">) {
  const viewer = await requireStaff("/staff/customers");
  const query = searchQuery((await searchParams).q);
  const loaded = await searchCustomers(query);

  return (
    <StaffFrame viewer={viewer} current="customers">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title="Customers" intro="Search by name, email, mobile number or student number.">
          <SearchForm action="/staff/customers" query={query} label="Search customers" placeholder="Name, email, mobile or student no." />
        </StaffPageHeader>
        <div className="mt-6">
          {loaded.ok ? (
            <CustomersList customers={loaded.data} query={query} />
          ) : (
            <Notice tone="error">The customers didn&apos;t load. Check your connection, then reload the page.</Notice>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
