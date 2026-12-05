"use client";
/**
 * Void a ledger entry with a reason (§5.7). The entry stays visible, struck
 * through, with the reason, and is left out of every total. Voiding an
 * order's payment or charge makes the order Unpaid again. Staff void only
 * their own entries on the same day; admins any (SQL decides: void_payment).
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { TextArea } from "@/components/ui/text-area";
import type { StaffActionResult } from "@/lib/actions/board";
import { entryTitle } from "@/lib/credit/words";
import type { LedgerKind } from "@/lib/credit/types";
import { formatPeso } from "@/lib/money";
import type { PaymentMethod } from "@/lib/orders/types";
import { VOID_REASON_MAX } from "@/lib/validation/credit";

export type VoidTarget = {
  id: string;
  kind: LedgerKind;
  method: PaymentMethod;
  amount: string;
  pickupNo: number | null;
  customerName?: string;
};

type Props = {
  entry: VoidTarget;
  onSubmit: (input: { paymentId: string; reason: string }) => Promise<StaffActionResult>;
  onClose: (result?: StaffActionResult) => void;
  /** fixtures: start with this reason */
  initialReason?: string;
};

export function VoidDialog({ entry, onSubmit, onClose, initialReason = "" }: Props) {
  const [reason, setReason] = useState(initialReason);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<StaffActionResult | null>(null);
  const settles = entry.kind === "order_payment" || entry.kind === "credit_charge";
  const fieldError = result && !result.ok ? result.fieldErrors?.reason : undefined;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    if (!reason.trim()) {
      setResult({ ok: false, message: "Write why the entry is voided.", fieldErrors: { reason: "Write why the entry is voided." } });
      return;
    }
    setSending(true);
    let r: StaffActionResult;
    try {
      r = await onSubmit({ paymentId: entry.id, reason });
    } catch {
      r = { ok: false, message: "We couldn't reach the canteen's system. Check your connection and try again." };
    }
    setSending(false);
    if (r.ok) onClose(r);
    else setResult(r);
  }

  return (
    <Dialog
      title="Void this entry?"
      description={`${entryTitle(entry)}${entry.customerName ? `, ${entry.customerName}` : ""}: ${formatPeso(entry.amount)}`}
      onClose={() => onClose()}
      testId="void-dialog"
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <p>
          The entry stays in the list, struck through, with your reason. It no longer counts in any total.
          {settles && " The order becomes unpaid again, so collect the payment again."}
        </p>
        <TextArea
          label="Reason"
          name="reason"
          rows={2}
          maxLength={VOID_REASON_MAX}
          placeholder="e.g. Wrong reference number"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={fieldError}
        />
        {result && !result.ok && !result.fieldErrors && <Notice tone="error">{result.message}</Notice>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => onClose()} disabled={sending}>
            Keep it
          </Button>
          <Button type="submit" variant="danger" disabled={sending}>
            {sending ? "Voiding…" : "Void entry"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
