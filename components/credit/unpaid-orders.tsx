/**
 * "Unpaid orders" in a customer's credit section (D-101): picked-up orders
 * whose payment was voided and not collected again. They aren't part of the
 * credit balance, so without this list that debt would vanish from view. The
 * same list on the staff customer page and on /account; each order links to
 * its page (staff: where *Record payment* is). Nothing when there are none.
 * Amounts come from SQL; this only formats.
 */
import { CircleAlert } from "lucide-react";
import Link from "next/link";
import type { UnpaidOrder } from "@/lib/credit/types";
import { formatPeso } from "@/lib/money";
import { formatPickupNo } from "@/lib/orders/status";
import { formatDate } from "@/lib/time";

type Props = { orders: UnpaidOrder[]; audience: "staff" | "customer"; className?: string };

export function UnpaidOrders({ orders, audience, className }: Props) {
  if (orders.length === 0) return null;
  return (
    // A section of the credit card it sits in, marked by its chili heading and
    // icon, not a tinted box inside the card (D-104: no nested cards).
    <div data-testid="unpaid-orders" className={className}>
      <h3 className="flex items-center gap-2 text-lg font-semibold text-chili">
        <CircleAlert aria-hidden className="size-5 shrink-0" />
        Unpaid orders
      </h3>
      <p className="mt-1 text-sm">
        {audience === "customer"
          ? "You picked these up, but the payment was cancelled. Please pay at the counter."
          : "Picked up, but the payment was voided and not collected again. Open the order to record the payment."}
      </p>
      <ul className="mt-2 divide-y divide-line">
        {orders.map((o) => (
          <li key={o.orderId}>
            <Link
              href={audience === "staff" ? `/staff/orders/${o.code}` : `/orders/${o.code}`}
              className="flex min-h-11 items-center justify-between gap-3 py-2 underline-offset-4 hover:underline"
            >
              <span className="min-w-0">
                <span className="font-semibold">Order #{formatPickupNo(o.pickupNo)}</span>
                <span className="block text-sm">Picked up {formatDate(o.completedAt)}</span>
              </span>
              <span className="font-semibold whitespace-nowrap tabular-nums">{formatPeso(o.total)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
