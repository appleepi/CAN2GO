/**
 * /orders/[code] (§5.4, §6; FR-03, US-03): one of the customer's own orders.
 * Signed out -> sign in and come back. Someone else's code, or a code that
 * doesn't exist, is a 404 (my_orders() returns only the caller's orders).
 */
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { OrderView } from "@/components/order/order-view";
import { CustomerPage } from "@/components/shell/customer-page";
import { Notice } from "@/components/ui/notice";
import { cancelMyOrderAction } from "@/lib/actions/orders";
import { loadCanteenInfo } from "@/lib/data/menu";
import { loadMyOrder } from "@/lib/data/orders";
import { getViewer } from "@/lib/data/viewer";
import { orderCode } from "@/lib/validation/orders";
import { FALLBACK_CANTEEN } from "@/lib/brand";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };


export default async function OrderPage({ params }: PageProps<"/orders/[code]">) {
  const { code: raw } = await params;
  const code = orderCode(decodeURIComponent(raw));
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(`/orders/${code ?? ""}`)}`);
  if (!code) notFound();

  const [loaded, info] = await Promise.all([loadMyOrder(code), loadCanteenInfo()]);
  if (loaded.ok && !loaded.data) notFound();

  return (
    <CustomerPage>
      {loaded.ok && loaded.data ? (
        <OrderView key={loaded.data.id} order={loaded.data} canteen={info ?? FALLBACK_CANTEEN} cancelAction={cancelMyOrderAction} />
      ) : (
        <div className="mx-auto max-w-3xl px-4 py-8">
          <Notice tone="error">Your order didn&apos;t load. Check your connection, then reload the page.</Notice>
        </div>
      )}
    </CustomerPage>
  );
}
