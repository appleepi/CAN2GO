/** /staff/customers/[id] (staff and admin, §5.1): one customer record, the credit account, the staff note and their orders. */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomerDetailView } from "@/components/staff/customer-detail";
import { StaffFrame } from "@/components/staff/staff-frame";
import { Notice } from "@/components/ui/notice";
import { anonymizeCustomerAction, creditAdjustmentAction, setCreditAccountAction } from "@/lib/actions/credit";
import { saveCustomerNoteAction } from "@/lib/actions/staff";
import { loadCustomer } from "@/lib/data/accounts";
import { loadCustomerCredit } from "@/lib/data/credit";
import { loadCustomerOrders } from "@/lib/data/orders";
import { requireStaff } from "@/lib/data/viewer";
import { z } from "@/lib/zod";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params }: PageProps<"/staff/customers/[id]">) {
  const viewer = await requireStaff("/staff/customers");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [loaded, orders, credit] = await Promise.all([loadCustomer(id), loadCustomerOrders(id), loadCustomerCredit(id)]);
  if (loaded.ok && !loaded.data) notFound();

  return (
    <StaffFrame viewer={viewer} current="customers">
      {loaded.ok && loaded.data ? (
        <CustomerDetailView
          customer={loaded.data}
          orders={orders.ok ? orders.data : null}
          saveNoteAction={saveCustomerNoteAction}
          credit={credit.ok ? credit.data : null}
          isAdmin={viewer.role === "admin"}
          creditActions={{ setAccount: setCreditAccountAction, adjust: creditAdjustmentAction, anonymize: anonymizeCustomerAction }}
        />
      ) : (
        <div className="mx-auto max-w-3xl px-4 py-8">
          <Notice tone="error">This customer didn&apos;t load. Check your connection, then reload the page.</Notice>
        </div>
      )}
    </StaffFrame>
  );
}
