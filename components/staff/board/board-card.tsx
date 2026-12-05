"use client";
/**
 * One order on the board (§5.5): the pickup number (large), the customer's
 * first name and last initial, the dishes × quantity with notes, the pickup
 * time (ASAP or 12:30 PM), the age, the total, the payment chip and the
 * actions. A new order slides in with a stub-yellow edge and a "New" tag
 * (instant with reduced motion).
 */
import { Clock, MessageSquareText } from "lucide-react";
import Link from "next/link";
import { StatusChip } from "@/components/ui/status-chip";
import type { StaffActionResult } from "@/lib/actions/board";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";
import { ageLabel, shortName } from "@/lib/orders/board";
import { pickupShort } from "@/lib/orders/pickup";
import { formatPickupNo } from "@/lib/orders/status";
import { isInProgress, type StaffOrder } from "@/lib/orders/types";
import { OrderActions, type OpenDialog, type StaffOrderActionSet } from "../orders/order-actions";
import { PaymentChipView } from "../orders/payment-chip";

type Props = {
  order: StaffOrder;
  now: number;
  actions: StaffOrderActionSet;
  onResult: (result: StaffActionResult, order: StaffOrder) => void;
  /** arrived while the board was open */
  highlight?: boolean;
  initialDialog?: OpenDialog;
};

export function BoardCard({ order, now, actions, onResult, highlight, initialDialog }: Props) {
  const number = formatPickupNo(order.pickupNo);
  const live = isInProgress(order.status);
  return (
    <article
      data-testid="board-card"
      data-status={order.status}
      data-highlight={highlight || undefined}
      aria-label={`Order #${number}, ${shortName(order.customerName)}`}
      className={cx(
        "rounded-xl bg-paper p-4",
        // a new order sits one level higher, ringed in stub yellow, until it's seen
        // (the "New" word carries the meaning; D-104 replaced the side bar)
        highlight ? "board-arrive shadow-3 ring-2 ring-stub" : "shadow-2 ring-1 ring-line",
        !live && "opacity-90",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-ticket leading-none font-extrabold tabular-nums">
            <span className="sr-only">Pickup number </span>
            {number}
          </p>
          <p className="mt-1.5 truncate font-semibold">{shortName(order.customerName)}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {highlight && <span className="rounded-full bg-stub px-2 text-sm font-bold text-ink">New</span>}
          <span className={cx("rounded-full px-2 py-0.5 text-sm font-bold tabular-nums", order.pickupAt ? "bg-ink text-white" : "bg-muted-tint text-ink")}>
            {pickupShort(order.pickupAt)}
          </span>
        </div>
      </div>

      <ul className="mt-3 space-y-1 border-t border-line pt-2.5">
        {order.lines.map((l) => (
          <li key={l.id}>
            <span className="font-semibold tabular-nums">{l.quantity} ×</span> {l.name}
            {l.note && <span className="block pl-6 text-sm text-muted">“{l.note}”</span>}
          </li>
        ))}
      </ul>
      {order.note && (
        <p className="mt-2 flex gap-1.5 text-sm font-medium">
          <MessageSquareText aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
          <span>{order.note}</span>
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        {live ? (
          <span className="inline-flex items-center gap-1 text-sm text-muted">
            <Clock aria-hidden className="size-4" />
            <span className="sr-only">Placed </span>
            {ageLabel(order.placedAt, now)}
            <span className="sr-only"> ago</span>
          </span>
        ) : (
          <StatusChip status={order.status} />
        )}
        <span className="font-semibold tabular-nums">{formatPeso(order.total)}</span>
      </div>
      {(order.status !== "cancelled" || order.payment.status !== "unpaid") && (
        <PaymentChipView className="mt-2" payment={order.payment} preference={order.paymentPreference} />
      )}
      {order.status === "completed" && order.payment.status === "unpaid" && (
        <p className="mt-2 text-sm font-semibold text-chili">
          Payment voided. Collect it again.{" "}
          <Link href={`/staff/orders/${order.code}`} className="underline underline-offset-4">
            Open the order
          </Link>
        </p>
      )}

      {live && (
        <div className="mt-3">
          <OrderActions order={order} actions={actions} where="board" onResult={onResult} initialDialog={initialDialog} />
        </div>
      )}
    </article>
  );
}
