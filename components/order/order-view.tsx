"use client";
/**
 * /orders/[code] (§5.4, US-03): the ticket with the real pickup number, the
 * status steps with times, the pickup time, the dishes, notes and total, the
 * payment status, and **Cancel order** (with a confirmation) while Placed.
 * Live: Realtime with the polling fallback (use-live-order.ts). When the
 * order turns Ready the ticket flips to stub yellow, the change is announced
 * and the phone vibrates if it can; the bell in the header shows the pop-up
 * and, if allowed, the browser notification (Phase 4). While the order is in
 * progress the page offers to turn on that browser notification.
 */
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ReadyAlertPrompt } from "@/components/notifications/ready-alert-prompt";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { CancelOrderResult } from "@/lib/actions/orders";
import { formatPeso } from "@/lib/money";
import type { LiveMode } from "@/lib/orders/live-connection";
import { customerPaymentText } from "@/lib/orders/payment";
import { pickupLabel } from "@/lib/orders/pickup";
import { formatPickupNo, STATUS_LABEL } from "@/lib/orders/status";
import { isInProgress, type MyOrder } from "@/lib/orders/types";
import { formatDate } from "@/lib/time";
import { LiveBadge } from "./live-badge";
import { cancelReasonText, OrderSteps } from "./order-steps";
import { Ticket } from "./ticket";
import { useLiveOrder } from "./use-live-order";

type Props = {
  order: MyOrder;
  canteen: { canteenName: string; pickupCounter: string };
  cancelAction: (code: string) => Promise<CancelOrderResult>;
  /** fixtures only: no Realtime or polling, and this badge (and the permission prompt shown) */
  preview?: { mode: LiveMode; prompt?: boolean };
};

export function OrderView({ order: initial, canteen, cancelAction, preview }: Props) {
  const { order, mode } = useLiveOrder(initial, !preview);
  const shownMode = preview?.mode ?? mode;
  const number = formatPickupNo(order.pickupNo);
  const lastStatus = useRef(order.status);

  // The Ready moment (§5.4): the phone vibrates once, when it happens while the page is open.
  useEffect(() => {
    if (lastStatus.current === order.status) return;
    lastStatus.current = order.status;
    if (order.status !== "ready") return;
    try {
      navigator.vibrate?.([200, 100, 200]);
    } catch {
      // not supported
    }
  }, [order.status]);

  return (
    <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
      <Link href="/orders" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-red-deep">
        <ArrowLeft aria-hidden className="size-4" />
        My orders
      </Link>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="font-display text-3xl font-extrabold">Order #{number}</h1>
        {isInProgress(order.status) && <LiveBadge mode={shownMode} />}
      </div>
      <p className="mt-1 text-muted">{formatDate(order.placedAt)}</p>
      {/* a screen reader hears each change of status (the first text isn't announced) */}
      <p aria-live="polite" className="sr-only">
        {order.status === "ready" ? `Ready for pickup. Show #${number} at the counter.` : `Order #${number}: ${STATUS_LABEL[order.status]}.`}
      </p>

      <Ticket
        className="mt-5"
        pickupNo={order.pickupNo}
        code={order.code}
        status={order.status}
        canteenName={canteen.canteenName}
        pickupCounter={canteen.pickupCounter}
        cancelReason={cancelReasonText(order)}
        pickupTime={pickupLabel(order.pickupAt)}
      />

      {isInProgress(order.status) && (!preview || preview.prompt) && <ReadyAlertPrompt preview={preview?.prompt} />}

      <div className="mt-6 grid gap-5 sm:grid-cols-[1fr_1.2fr]">
        <section aria-labelledby="steps-title" className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
          <h2 id="steps-title" className="text-lg font-semibold">
            Status
          </h2>
          <div className="mt-3">
            <OrderSteps order={order} />
          </div>
          <dl className="mt-4 border-t border-line pt-3 text-sm">
            <dt className="font-semibold text-muted">Pickup time</dt>
            <dd className="mt-0.5 text-base">{pickupLabel(order.pickupAt)}</dd>
          </dl>
        </section>

        <section aria-labelledby="dishes-title" className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
          <h2 id="dishes-title" className="text-lg font-semibold">
            Your order
          </h2>
          <ul data-testid="order-lines" className="mt-2 divide-y divide-line">
            {order.lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p>
                    <span className="font-semibold tabular-nums">{l.quantity}</span> {l.name}
                  </p>
                  {l.note && <p className="text-sm text-muted">“{l.note}”</p>}
                  {l.quantity > 1 && <p className="text-sm text-muted tabular-nums">{formatPeso(l.unitPrice)} each</p>}
                </div>
                <p className="shrink-0 tabular-nums">{formatPeso(l.lineTotal)}</p>
              </li>
            ))}
          </ul>
          {order.note && (
            <p className="border-t border-line py-2.5 text-sm">
              <span className="font-semibold">Note:</span> {order.note}
            </p>
          )}
          <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
            <span className="font-semibold">Total</span>
            <span data-testid="order-total" className="text-xl font-semibold tabular-nums">
              {formatPeso(order.total)}
            </span>
          </div>
          <dl className="mt-3 border-t border-line pt-3 text-sm">
            <dt className="font-semibold text-muted">Payment</dt>
            <dd data-testid="payment-status" className="mt-0.5 text-base">
              {customerPaymentText(order.payment, order.status, order.paymentPreference)}
            </dd>
          </dl>
        </section>
      </div>

      {order.status === "pending" && <CancelOrder code={order.code} cancelAction={cancelAction} />}
    </div>
  );
}

function CancelOrder({ code, cancelAction }: { code: string; cancelAction: Props["cancelAction"] }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function cancel() {
    setSending(true);
    setMessage(null);
    let result: CancelOrderResult;
    try {
      result = await cancelAction(code);
    } catch {
      result = { ok: false, message: "We couldn't reach the canteen. Check your connection and try again." };
    }
    setSending(false);
    if (result.ok) {
      setConfirming(false);
      router.refresh();
    } else {
      setMessage(result.message);
    }
  }

  return (
    <section aria-label="Cancel order" className="mt-6">
      {message && (
        <Notice tone="error" className="mb-3">
          {message}
        </Notice>
      )}
      {confirming ? (
        <div data-testid="cancel-confirm" className="rounded-xl bg-paper p-4 ring-1 ring-chili/40">
          <p className="font-semibold">Cancel this order?</p>
          <p className="mt-1 text-muted">The kitchen won&apos;t make it. You can order again any time.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => void cancel()} disabled={sending}>
              {sending ? "Cancelling…" : "Yes, cancel order"}
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={sending}>
              Keep my order
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="danger-secondary" onClick={() => setConfirming(true)} data-testid="cancel-order">
          Cancel order
        </Button>
      )}
      <p className="mt-2 text-sm text-muted">You can cancel until the kitchen starts preparing it.</p>
    </section>
  );
}
