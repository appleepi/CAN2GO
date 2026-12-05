/** /staff/customers (staff and admin, §5.1): search results, a table on wide screens and cards on phones. */
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { CustomerRow } from "@/lib/data/types";
import { formatPhMobile } from "@/lib/phone";
import { CUSTOMER_TYPE_LABEL } from "@/lib/validation/accounts";

export function CustomersList({ customers, query }: { customers: CustomerRow[]; query: string }) {
  if (customers.length === 0) {
    return (
      <p className="rounded-xl bg-paper px-5 py-8 text-center text-muted shadow-1 ring-1 ring-line">
        {query ? "No customers match that search. Try part of the name, or the mobile number." : "No customers yet."}
      </p>
    );
  }
  return (
    <div className="overflow-hidden rounded-xl bg-paper shadow-1 ring-1 ring-line">
      <table data-testid="customers-table" className="hidden w-full text-left md:table">
        <thead className="border-b border-line text-sm text-muted">
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold">Name</th>
            <th scope="col" className="px-3 py-3 font-semibold">Type</th>
            <th scope="col" className="px-3 py-3 font-semibold">Email</th>
            <th scope="col" className="px-3 py-3 font-semibold">Mobile</th>
            <th scope="col" className="px-5 py-3 font-semibold">Student no.</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {customers.map((c) => (
            <tr key={c.id} className="hover:bg-canvas">
              <td className="px-5 py-3">
                <Link href={`/staff/customers/${c.id}`} className="font-semibold text-red-deep underline decoration-red-deep/40 underline-offset-4 hover:decoration-red-deep">
                  {c.fullName}
                </Link>
                <Tags customer={c} />
              </td>
              <td className="px-3 py-3">{CUSTOMER_TYPE_LABEL[c.customerType]}</td>
              <td className="max-w-56 truncate px-3 py-3">{c.email ?? <Missing />}</td>
              <td className="px-3 py-3 whitespace-nowrap tabular-nums">{c.mobile ? formatPhMobile(c.mobile) : <Missing />}</td>
              <td className="px-5 py-3 tabular-nums">{c.studentNo ?? <Missing />}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul data-testid="customers-cards" className="divide-y divide-line md:hidden">
        {customers.map((c) => (
          <li key={c.id}>
            <Link href={`/staff/customers/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {c.fullName}
                  <Tags customer={c} />
                </span>
                <span className="block text-sm text-muted">
                  {[CUSTOMER_TYPE_LABEL[c.customerType], c.mobile ? formatPhMobile(c.mobile) : null, c.studentNo].filter(Boolean).join(", ")}
                </span>
                {c.email && <span className="block truncate text-sm text-muted">{c.email}</span>}
              </span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tags({ customer }: { customer: CustomerRow }) {
  return (
    <>
      {!customer.hasAccount && <Tag>No account</Tag>}
      {customer.isDemo && <Tag>Demo</Tag>}
    </>
  );
}

function Tag({ children }: { children: string }) {
  return <span className="ml-2 inline-block rounded-full bg-muted-tint px-2 py-0.5 align-middle text-sm font-semibold whitespace-nowrap text-muted">{children}</span>;
}

function Missing() {
  return <span className="text-muted">None</span>;
}
