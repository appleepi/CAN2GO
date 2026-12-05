"use client";
/**
 * A deletion request (§5.1, §12), admin only: anonymize the customer. The
 * name becomes "Deleted customer", the email, mobile and student number are
 * cleared and the sign-in is deactivated; orders, payments, amounts and dates
 * stay for the canteen's records. SQL refuses it while the credit balance
 * isn't zero or an order is in progress (admin_anonymize_customer).
 * Removing the sign-in itself needs the secret key, which the app never has
 * (D-15): the admin then deletes the user in the Supabase dashboard.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import type { StaffActionResult } from "@/lib/actions/board";

type Props = {
  customerId: string;
  customerName: string;
  hasSignIn: boolean;
  run: (input: unknown) => Promise<StaffActionResult>;
  /** fixtures: open the confirmation straight away */
  initialOpen?: boolean;
};

export function DeleteCustomerControl({ customerId, customerName, hasSignIn, run, initialOpen = false }: Props) {
  const [open, setOpen] = useState(initialOpen);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<StaffActionResult | null>(null);

  async function confirm() {
    if (sending) return;
    setSending(true);
    let r: StaffActionResult;
    try {
      r = await run({ customerId });
    } catch {
      r = { ok: false, message: "We couldn't reach the canteen's system. Check your connection and try again." };
    }
    setSending(false);
    setResult(r);
    if (r.ok) setOpen(false);
  }

  return (
    <div>
      <p className="text-muted">
        When a customer asks to have their details deleted. Their name, email, mobile and student number are removed; orders and payments
        stay for the canteen&apos;s records. Not possible while they owe money or have an order in progress.
      </p>
      {result?.ok ? (
        <Notice tone="success" className="mt-3">
          {result.message}
        </Notice>
      ) : (
        <Button variant="danger-secondary" className="mt-3" onClick={() => setOpen(true)}>
          Delete customer details
        </Button>
      )}
      {open && (
        <Dialog
          title="Delete this customer's details?"
          description={customerName}
          onClose={() => {
            setOpen(false);
            setResult(null);
          }}
          testId="delete-customer-dialog"
        >
          <ul className="list-disc space-y-1 pl-5">
            <li>The name becomes &quot;Deleted customer&quot;; the email, mobile, student number and staff note are removed.</li>
            {hasSignIn && <li>Their sign-in stops working.</li>}
            <li>Orders, payments, amounts and dates are kept.</li>
            <li>This can&apos;t be undone.</li>
          </ul>
          {hasSignIn && (
            <p className="mt-3 text-sm">
              Afterwards, delete the sign-in itself in the Supabase dashboard: Authentication, Users, then the user&apos;s menu, Delete user.
            </p>
          )}
          {result && !result.ok && (
            <Notice tone="error" className="mt-3">
              {result.message}
            </Notice>
          )}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={sending}>
              Keep the details
            </Button>
            <Button variant="danger" onClick={confirm} disabled={sending}>
              {sending ? "Deleting…" : "Delete details"}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
