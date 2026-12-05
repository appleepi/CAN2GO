/**
 * /staff/orders/[code] (staff and admin, §5.5): one order's details, status
 * steps with who and when, payment entries, and the same actions as the board.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderDetailView } from "@/components/staff/orders/order-detail";
import { StaffFrame } from "@/components/staff/staff-frame";
import { Notice } from "@/components/ui/notice";
import { cancelOrderAction, handOverAction, recordPaymentAction, setOrderStatusAction } from "@/lib/actions/board";
import { customerCreditAction, voidPaymentAction } from "@/lib/actions/credit";
import { loadOrderDetail } from "@/lib/data/staff-orders";
import { requireStaff } from "@/lib/data/viewer";
import { orderCode } from "@/lib/validation/orders";

export const metadata: Metadata = { title: "Order" };

const ACTIONS = {
  setStatus: setOrderStatusAction,
  cancel: cancelOrderAction,
  handOver: handOverAction,
  recordPayment: recordPaymentAction,
  loadCredit: customerCreditAction,
};

export default async function StaffOrderPage({ params }: PageProps<"/staff/orders/[code]">) {
  const viewer = await requireStaff("/staff/orders/[code]");
  const code = orderCode(decodeURIComponent((await params).code));
  if (!code) notFound();
  const loaded = await loadOrderDetail(code);
  if (loaded.ok && !loaded.data) notFound();

  return (
    <StaffFrame viewer={viewer} current="orders">
      {loaded.ok && loaded.data ? (
        <OrderDetailView key={loaded.data.id} order={loaded.data} actions={ACTIONS} voidAction={voidPaymentAction} />
      ) : (
        <div className="mx-auto max-w-5xl px-4 py-8">
          <h1 className="font-display text-3xl font-extrabold">Order {code}</h1>
          <Notice tone="error" className="mt-6">
            The order didn&apos;t load. Check your connection, then reload the page.
          </Notice>
        </div>
      )}
    </StaffFrame>
  );
}
