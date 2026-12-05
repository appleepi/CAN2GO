"use client";
/**
 * Cancel order with a reason (§5.5): Customer asked, Sold out, Not picked up,
 * Canteen closing or Other (a note is required). Cancelling a Placed order
 * puts counted servings back. A paid order can't be cancelled (§8.2): the
 * dialog says so, and SQL refuses it anyway.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { TextArea } from "@/components/ui/text-area";
import type { StaffActionResult } from "@/lib/actions/board";
import { CANCEL_REASON_LABEL, formatPickupNo, type CancelReason, type OrderStatus } from "@/lib/orders/status";
import type { PaymentState } from "@/lib/orders/types";
import { CANCEL_NOTE_MAX } from "@/lib/validation/board";

export type CancelDialogProps = {
  order: { pickupNo: number; status: OrderStatus; payment: PaymentState };
  onSubmit: (reason: CancelReason, note: string) => Promise<StaffActionResult>;
  onClose: (result?: StaffActionResult) => void;
  /** fixtures: start with this reason */
  initialReason?: CancelReason;
};

const REASONS = Object.entries(CANCEL_REASON_LABEL) as [CancelReason, string][];

export function CancelDialog({ order, onSubmit, onClose, initialReason }: CancelDialogProps) {
  const [reason, setReason] = useState<CancelReason | null>(initialReason ?? null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<StaffActionResult | null>(null);
  const paid = order.payment.status !== "unpaid";
  const noteError = result && !result.ok ? result.fieldErrors?.note : undefined;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (!reason) {
      setResult({ ok: false, message: "Choose why the order is cancelled." });
      return;
    }
    setSending(true);
    let r: StaffActionResult;
    try {
      r = await onSubmit(reason, note);
    } catch {
      r = { ok: false, message: "We couldn't reach the canteen's system. Check your connection and try again." };
    }
    setSending(false);
    if (r.ok) onClose(r);
    else setResult(r);
  }

  return (
    <Dialog
      title={`Cancel #${formatPickupNo(order.pickupNo)}?`}
      description="The customer gets a notification with the reason."
      onClose={() => onClose()}
      testId="cancel-dialog"
    >
      {paid ? (
        <div className="space-y-4">
          <Notice tone="error">This order is paid, so it can&apos;t be cancelled. The payment has to be voided first.</Notice>
          <Button variant="secondary" className="w-full" onClick={() => onClose()}>
            Back
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <fieldset>
            <legend className="text-sm font-semibold">Reason</legend>
            <div className="mt-1.5 grid gap-2">
              {REASONS.map(([value, label]) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 ring-1 ring-inset ring-line hover:bg-canvas has-[:checked]:ring-2 has-[:checked]:ring-ink">
                  <input
                    type="radio"
                    name="reason"
                    value={value}
                    checked={reason === value}
                    onChange={() => setReason(value)}
                    className="size-5 accent-ink"
                  />
                  <span className="font-medium">{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <TextArea
              label={reason === "other" ? "Note (required for Other)" : "Note (optional)"}
              name="note"
              rows={2}
              maxLength={CANCEL_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              hint={reason === "other" ? "The customer sees this as the reason." : undefined}
              error={noteError}
            />
          </div>
          {order.status === "pending" && <p className="text-sm text-muted">Counted servings go back on the menu.</p>}
          {result && !result.ok && !noteError && <Notice tone="error">{result.message}</Notice>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => onClose()} disabled={sending}>
              Keep order
            </Button>
            <Button type="submit" variant="danger" disabled={sending}>
              {sending ? "Cancelling…" : "Cancel order"}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
