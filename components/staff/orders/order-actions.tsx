"use client";
/**
 * The actions on one order, shared by the board's cards and the staff order
 * page (§5.5): ONE primary button (Start preparing, Mark ready, Hand over),
 * plus Record payment (while unpaid, and on a picked-up order whose payment
 * was voided), Cancel order (with a reason) and, on the board, Details. Hand over opens the payment step when the order isn't
 * paid yet; staff_hand_over() records the payment and completes the order in
 * one transaction. Every call sends the status the staff member saw.
 */
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { OverflowMenu, type OverflowItem } from "@/components/ui/overflow-menu";
import type { StaffActionResult } from "@/lib/actions/board";
import type { CreditLookup } from "@/lib/actions/credit";
import { cx } from "@/lib/cx";
import { primaryAction } from "@/lib/orders/board";
import type { CreditSummary } from "@/lib/credit/types";
import type { SettleMethod } from "@/lib/orders/payment";
import { formatPickupNo, type CancelReason } from "@/lib/orders/status";
import { isInProgress, type StaffOrder } from "@/lib/orders/types";
import type { PaymentInput } from "@/lib/validation/board";
import { CancelDialog } from "./cancel-dialog";
import { PaymentDialog } from "./payment-dialog";

type Where = "board" | "page";

/** The Server Actions in lib/actions/board.ts (or the gallery's previews). */
export type StaffOrderActionSet = {
  setStatus: (input: unknown, where?: Where) => Promise<StaffActionResult>;
  cancel: (input: unknown, where?: Where) => Promise<StaffActionResult>;
  handOver: (input: unknown, where?: Where) => Promise<StaffActionResult>;
  recordPayment: (input: unknown, where?: Where) => Promise<StaffActionResult>;
  /** the customer's credit for the payment step (the order's own reservation left out) */
  loadCredit?: (customerId: string, orderId: string) => Promise<CreditLookup>;
};

/** Fixtures only: open a dialog straight away, with these values. */
export type OpenDialog =
  | { dialog: "hand-over" | "record"; method?: SettleMethod; cashReceived?: string; reference?: string; credit?: CreditSummary | null }
  | { dialog: "cancel"; reason?: CancelReason };

type Props = {
  order: StaffOrder;
  actions: StaffOrderActionSet;
  where: Where;
  /** a result to announce (the board shows it in its status line) */
  onResult: (result: StaffActionResult, order: StaffOrder) => void;
  initialDialog?: OpenDialog;
};

export function OrderActions({ order, actions, where, onResult, initialDialog }: Props) {
  const [dialog, setDialog] = useState<OpenDialog | null>(initialDialog ?? null);
  const [sending, setSending] = useState(false);
  const primary = primaryAction(order.status);
  const unpaid = order.payment.status === "unpaid";
  const number = formatPickupNo(order.pickupNo);

  async function run(call: () => Promise<StaffActionResult>) {
    if (sending) return;
    setSending(true);
    let result: StaffActionResult;
    try {
      result = await call();
    } catch {
      result = { ok: false, message: "We couldn't reach the canteen's system. Check your connection and try again." };
    }
    setSending(false);
    onResult(result, order);
  }

  function onPrimary() {
    if (!primary) return;
    if (primary.next === "completed") {
      if (unpaid) setDialog({ dialog: "hand-over" });
      else void run(() => actions.handOver({ orderId: order.id, expected: order.status, payment: null }, where));
      return;
    }
    void run(() => actions.setStatus({ orderId: order.id, expected: order.status, next: primary.next }, where));
  }

  const pay = (payment: PaymentInput) => ({ orderId: order.id, expected: order.status, payment });
  const closed = (result?: StaffActionResult) => {
    setDialog(null);
    if (result) onResult(result, order);
  };

  const more: OverflowItem[] = [];
  if ((isInProgress(order.status) || order.status === "completed") && unpaid) {
    more.push({ label: "Record payment", onSelect: () => setDialog({ dialog: "record" }) });
  }
  if (isInProgress(order.status)) more.push({ label: "Cancel order", onSelect: () => setDialog({ dialog: "cancel" }), tone: "danger" });
  if (where === "board") more.push({ label: "Details", href: `/staff/orders/${order.code}` });

  return (
    <>
      {where === "board" ? (
        <div className="flex gap-2">
          {primary && (
            <Button className="flex-1" onClick={onPrimary} disabled={sending} data-testid="primary-action">
              {sending ? "Saving…" : primary.label}
              <span className="sr-only"> #{number}</span>
            </Button>
          )}
          {more.length > 0 && <OverflowMenu label={`More actions for #${number}`} items={more} className={cx(!primary && "ml-auto")} />}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {primary && (
            <Button onClick={onPrimary} disabled={sending} data-testid="primary-action">
              {sending ? "Saving…" : primary.label}
            </Button>
          )}
          {more
            .filter((m): m is Extract<OverflowItem, { onSelect: () => void }> => "onSelect" in m)
            .map((m) => (
              <Button
                key={m.label}
                // a picked-up order whose payment was voided: collecting it is the main thing to do
                variant={m.tone === "danger" ? "danger-secondary" : !primary && m.label === "Record payment" ? "primary" : "secondary"}
                onClick={m.onSelect}
                disabled={sending}
              >
                {m.label}
              </Button>
            ))}
          {!primary && more.length === 0 && (
            <ButtonLink href="/staff" variant="secondary">
              Back to the board
            </ButtonLink>
          )}
        </div>
      )}

      {dialog && (dialog.dialog === "hand-over" || dialog.dialog === "record") && (
        <PaymentDialog
          order={order}
          mode={dialog.dialog}
          initial={dialog}
          loadCredit={actions.loadCredit ? () => actions.loadCredit!(order.customerId, order.id) : undefined}
          onSubmit={(payment) =>
            dialog.dialog === "hand-over"
              ? actions.handOver(pay(payment), where)
              : actions.recordPayment({ orderId: order.id, payment }, where)
          }
          onClose={closed}
        />
      )}
      {dialog?.dialog === "cancel" && (
        <CancelDialog
          order={order}
          initialReason={dialog.reason}
          onSubmit={(reason, note) => actions.cancel({ orderId: order.id, expected: order.status, reason, note }, where)}
          onClose={closed}
        />
      )}
    </>
  );
}
