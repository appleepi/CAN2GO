/** /orders (§5.4, §6): the customer's orders, in progress and past. Signed-in users only. */
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MyOrdersView } from "@/components/order/my-orders-view";
import { CustomerPage } from "@/components/shell/customer-page";
import { Notice } from "@/components/ui/notice";
import { loadMyOrders } from "@/lib/data/orders";
import { getViewer } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "My orders", robots: { index: false, follow: false } };

export default async function MyOrdersPage() {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent("/orders")}`);
  const loaded = await loadMyOrders();

  return (
    <CustomerPage>
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
        <h1 className="font-display text-3xl font-extrabold">My orders</h1>
        {loaded.ok ? (
          <MyOrdersView orders={loaded.data} />
        ) : (
          <Notice tone="error" className="mt-6">
            Your orders didn&apos;t load. Check your connection, then reload the page.
          </Notice>
        )}
      </div>
    </CustomerPage>
  );
}
