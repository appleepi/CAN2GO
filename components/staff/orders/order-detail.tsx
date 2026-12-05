"use client";
/**
 * /staff/orders/[code] (§5.5): one order for staff. The status steps with who
 * did each and when, the customer (linked to their record), the pickup time,
 * the dishes and notes, the total, the payment status and every ledger entry
 * (voided ones struck through with the reason, and Void where the staff
 * member may), the receipt link, and the same actions as the board. A
 * picked-up order whose payment was voided says "Payment voided. Collect it
 * again." (Phase 5).
 */
import { ArrowLeft, Check, Circle, Printer, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { cancelReasonText } from "@/components/order/order-steps";
import { VoidDialog, type VoidTarget } from "@/components/staff/payments/void-dialog";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { StatusChip } from "@/components/ui/status-chip";
import type { StaffActionResult } from "@/lib/actions/board";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";
import { METHOD_LABEL } from "@/lib/orders/payment";
import { pickupLabel } from "@/lib/orders/pickup";
import { formatPickupNo } from "@/lib/orders/status";
import type { PaymentEntry, StaffOrderDetail } from "@/lib/orders/types";
import { formatDate, formatTime } from "@/lib/time";
import { OrderActions, type OpenDialog, type StaffOrderActionSet } from "./order-actions";
import { PaymentChipView } from "./payment-chip";

type Props = {
  order: StaffOrderDetail;
  actions: StaffOrderActionSet;
  /** void_payment (lib/actions/credit.ts), or the gallery's preview */
  voidAction?: (input: { paymentId: string; reason: string }) => Promise<StaffActionResult>;
  /** fixtures only */
  initialDialog?: OpenDialog;
  /** fixtures only: open the void dialog for this entry */
  initialVoidId?: string;
};

type Step = { label: string; at: string | null; by: string | null };

export function staffSteps(o: StaffOrderDetail): Step[] {
  return [
    { label: "Placed", at: o.placedAt, by: o.customerName },
    { label: "Preparing", at: o.acceptedAt, by: o.acceptedByName },
    { label: "Ready for pickup", at: o.readyAt, by: null },
    { label: "Picked up", at: o.completedAt, by: o.completedByName },
  ];
}

export function OrderDetailView({ order, actions, voidAction, initialDialog, initialVoidId }: Props) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [voiding, setVoiding] = useState<VoidTarget | null>(() => {
    const p = order.payments.find((x) => x.id === initialVoidId);
    return p ? { ...p, pickupNo: order.pickupNo } : null;
  });
  const number = formatPickupNo(order.pickupNo);
  const cancelled = order.status === "cancelled";
  const steps = staffSteps(order).filter((s) => !cancelled || s.at);
  const collectAgain = order.status === "completed" && order.payment.status === "unpaid" && order.payments.some((p) => p.voidedAt);
  const settled = order.payment.status !== "unpaid";

  function onResult(result: StaffActionResult) {
    const change = result.ok && result.changeDue ? ` Change: ${formatPeso(result.changeDue)}.` : "";
    setMessage({ ok: result.ok, text: `${result.message}${change}` });
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 pb-12">
      <Link href="/staff/orders" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-red-deep">
        <ArrowLeft aria-hidden className="size-4" />
        Orders
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-display text-3xl font-extrabold">Order #{number}</h1>
        <StatusChip status={order.status} />
        <PaymentChipView payment={order.payment} preference={order.paymentPreference} />
      </div>
      <p className="mt-1 text-muted">
        {order.code}, placed {formatDate(order.placedAt)} at {formatTime(order.placedAt)}
      </p>

      {collectAgain && (
        <Notice tone="error" className="mt-4">
          <span data-testid="collect-again">Payment voided. Collect it again.</span>
        </Notice>
      )}

      <div className="mt-5 flex flex-wrap items-start gap-2">
        <OrderActions order={order} actions={actions} where="page" onResult={onResult} initialDialog={initialDialog} />
        {settled && (
          <ButtonLink href={`/staff/orders/${order.code}/receipt`} variant="secondary">
            <Printer aria-hidden className="size-5" />
            Receipt
          </ButtonLink>
        )}
      </div>
      <p role="status" aria-live="polite" className={cx("mt-2 min-h-6 font-medium", message?.ok ? "text-leaf" : "text-chili")}>
        {message?.text}
      </p>

      <div className="mt-3 grid gap-5 md:grid-cols-[1fr_1.2fr]">
        <section aria-labelledby="steps-title" className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
          <h2 id="steps-title" className="text-lg font-semibold">
            Status
          </h2>
          <ol data-testid="staff-steps" className="mt-3 space-y-2">
            {steps.map((s) => (
              <li key={s.label} className="flex items-start gap-3">
                <span
                  aria-hidden
                  className={cx(
                    "flex size-7 shrink-0 items-center justify-center rounded-full",
                    s.at ? "bg-leaf text-white" : "ring-1 ring-line-strong text-line-strong",
                  )}
                >
                  {s.at ? <Check className="size-4" strokeWidth={3} /> : <Circle className="size-2.5 fill-current" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx("block", s.at ? "font-semibold" : "text-muted")}>
                    {s.label}
                    {!s.at && <span className="sr-only"> (not yet)</span>}
                  </span>
                  {s.at && s.by && <span className="block text-sm text-muted">by {s.by}</span>}
                </span>
                {s.at && <span className="pt-0.5 text-muted tabular-nums">{formatTime(s.at)}</span>}
              </li>
            ))}
            {cancelled && (
              <li className="flex items-start gap-3">
                <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-chili text-white">
                  <X className="size-4" strokeWidth={3} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-chili">Cancelled</span>
                  <span className="block text-sm text-muted">
                    Reason: {cancelReasonText(order)}
                    {order.cancelledByName && `, by ${order.cancelledByCustomer ? "the customer" : order.cancelledByName}`}
                  </span>
                </span>
                {order.cancelledAt && <span className="pt-0.5 text-muted tabular-nums">{formatTime(order.cancelledAt)}</span>}
              </li>
            )}
          </ol>
          <dl className="mt-4 grid gap-3 border-t border-line pt-3 text-sm">
            <div>
              <dt className="font-semibold text-muted">Pickup time</dt>
              <dd className="mt-0.5 text-base">{pickupLabel(order.pickupAt)}</dd>
            </div>
            <div>
              <dt className="font-semibold text-muted">Customer</dt>
              <dd className="mt-0.5 text-base">
                <Link href={`/staff/customers/${order.customerId}`} className="font-semibold text-red-deep underline underline-offset-4">
                  {order.customerName}
                </Link>
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="dishes-title" className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
          <h2 id="dishes-title" className="text-lg font-semibold">
            Dishes
          </h2>
          <ul className="mt-2 divide-y divide-line">
            {order.lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p>
                    <span className="font-semibold tabular-nums">{l.quantity} ×</span> {l.name}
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
              <span className="font-semibold">Order note:</span> {order.note}
            </p>
          )}
          <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
            <span className="font-semibold">Total</span>
            <span className="text-xl font-semibold tabular-nums">{formatPeso(order.total)}</span>
          </div>
        </section>
      </div>

      <section aria-labelledby="payments-title" className="mt-5 rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
        <h2 id="payments-title" className="text-lg font-semibold">
          Payment
        </h2>
        {order.payments.length === 0 ? (
          <p className="mt-2 text-muted">No payment recorded yet.</p>
        ) : (
          <ul data-testid="payment-entries" className="mt-2 divide-y divide-line">
            {order.payments.map((p) => (
              <PaymentRow key={p.id} entry={p} onVoid={voidAction && p.canVoid ? () => setVoiding({ ...p, pickupNo: order.pickupNo }) : undefined} />
            ))}
          </ul>
        )}
      </section>

      {voiding && voidAction && (
        <VoidDialog
          entry={voiding}
          initialReason={initialVoidId ? "Wrong reference number" : undefined}
          onSubmit={voidAction}
          onClose={(result) => {
            setVoiding(null);
            if (result) onResult(result);
          }}
        />
      )}
    </div>
  );
}

function PaymentRow({ entry: p, onVoid }: { entry: PaymentEntry; onVoid?: () => void }) {
  const voided = p.voidedAt !== null;
  return (
    <li className="grid gap-1 py-3 sm:grid-cols-[1fr_auto] sm:items-start">
      <div className={cx("min-w-0", voided && "text-muted line-through")}>
        <p className="font-semibold">
          {p.kind === "credit_charge" ? "Charged to account" : METHOD_LABEL[p.method]}
          {p.referenceNo && <span className="font-normal">, ref. {p.referenceNo}</span>}
        </p>
        {p.cashReceived !== null && (
          <p className="text-sm tabular-nums">
            Received {formatPeso(p.cashReceived)}, change {formatPeso(p.changeDue ?? "0")}
          </p>
        )}
        <p className="text-sm text-muted">
          {formatDate(p.recordedAt)}, {formatTime(p.recordedAt)}
          {p.recordedByName && `, by ${p.recordedByName}`}
        </p>
        {p.note && <p className="text-sm">{p.note}</p>}
      </div>
      <p className={cx("font-semibold tabular-nums sm:text-right", voided && "text-muted line-through")}>{formatPeso(p.amount)}</p>
      {voided && (
        <p className="text-sm font-semibold text-chili sm:col-span-2">
          Voided{p.voidReason ? `: ${p.voidReason}` : ""}
        </p>
      )}
      {onVoid && (
        <div className="sm:col-span-2">
          <button type="button" onClick={onVoid} className="min-h-11 font-semibold text-chili underline underline-offset-4">
            Void<span className="sr-only"> this entry</span>
          </button>
        </div>
      )}
    </li>
  );
}
