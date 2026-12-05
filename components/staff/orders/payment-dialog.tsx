"use client";
/**
 * The payment step (§5.5, §5.7): opened by Hand over when the order isn't
 * paid yet, and by Record payment (paid before pickup, or collecting again
 * after a void). Cash: staff type the amount received and see the change;
 * GCash / Maya / bank / other: the reference number; Account: charge the
 * total to the customer's credit account, shown with the credit available
 * for THIS order (its own reservation left out). Credit-preference orders
 * start on Account. The amount recorded is always the order total; SQL checks
 * it, the available credit and the account's status, and computes the change.
 */
import { CreditCard } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import type { CreditLookup } from "@/lib/actions/credit";
import type { StaffActionResult } from "@/lib/actions/board";
import type { CreditSummary } from "@/lib/credit/types";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";
import { changePreview, METHOD_LABEL, needsReference, ORDER_PAYMENT_METHODS, toCentavos, type SettleMethod } from "@/lib/orders/payment";
import { formatPickupNo } from "@/lib/orders/status";
import type { PaymentPreference } from "@/lib/orders/types";
import type { PaymentInput } from "@/lib/validation/board";

export type PaymentDialogProps = {
  order: { pickupNo: number; total: string; paymentPreference?: PaymentPreference; customerName?: string };
  mode: "hand-over" | "record";
  onSubmit: (payment: PaymentInput) => Promise<StaffActionResult>;
  /** after a successful payment (with the change from SQL), or Close */
  onClose: (result?: StaffActionResult) => void;
  /** reads the customer's credit account for this order (null: no lookup, e.g. no backend) */
  loadCredit?: () => Promise<CreditLookup>;
  /** fixtures: start with these values (credit: the summary instead of loading it) */
  initial?: { method?: SettleMethod; cashReceived?: string; reference?: string; credit?: CreditSummary | null };
};

type CreditState = { state: "loading" } | { state: "none" } | { state: "error"; message: string } | { state: "ready"; summary: CreditSummary };

/** Can this order go on the account? Display only; charge_order_to_credit() decides. */
function creditCheck(credit: CreditState, total: string): { ok: boolean; reason?: string } {
  if (credit.state === "loading") return { ok: false };
  if (credit.state === "error") return { ok: false, reason: credit.message };
  if (credit.state === "none") return { ok: false, reason: "This customer has no credit account. Choose another way to pay." };
  if (credit.summary.status !== "active") return { ok: false, reason: "The account is suspended, so it can't be charged." };
  if ((toCentavos(credit.summary.available) ?? 0) < (toCentavos(total) ?? 0)) {
    return { ok: false, reason: `Only ${formatPeso(credit.summary.available)} is available. Choose another way to pay.` };
  }
  return { ok: true };
}

export function PaymentDialog({ order, mode, onSubmit, onClose, loadCredit, initial }: PaymentDialogProps) {
  const prefersCredit = order.paymentPreference === "credit";
  const [method, setMethod] = useState<SettleMethod>(initial?.method ?? (prefersCredit ? "credit" : "cash"));
  const [cash, setCash] = useState(initial?.cashReceived ?? "");
  const [reference, setReference] = useState(initial?.reference ?? "");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<StaffActionResult | null>(null);
  const [credit, setCredit] = useState<CreditState>(() => {
    if (initial?.credit !== undefined) return initial.credit ? { state: "ready", summary: initial.credit } : { state: "none" };
    return loadCredit ? { state: "loading" } : { state: "none" };
  });
  const number = formatPickupNo(order.pickupNo);
  const preview = method === "cash" ? changePreview(order.total, cash) : null;
  const errors = result && !result.ok ? (result.fieldErrors ?? {}) : {};
  const charge = creditCheck(credit, order.total);
  const showAccount = credit.state === "loading" || credit.state === "ready" || prefersCredit;
  const methods: SettleMethod[] = showAccount ? ["credit", ...ORDER_PAYMENT_METHODS] : [...ORDER_PAYMENT_METHODS];

  useEffect(() => {
    if (credit.state !== "loading" || !loadCredit) return;
    let live = true;
    loadCredit()
      .then((r) => {
        if (!live) return;
        if (!r.ok) setCredit({ state: "error", message: r.message });
        else setCredit(r.summary?.hasAccount ? { state: "ready", summary: r.summary } : { state: "none" });
      })
      .catch(() => live && setCredit({ state: "error", message: "The customer's credit account didn't load." }));
    return () => {
      live = false;
    };
    // load once, when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    let r: StaffActionResult;
    try {
      r = await onSubmit({ method, amount: order.total, cashReceived: cash, reference });
    } catch {
      r = { ok: false, message: "We couldn't reach the canteen's system. Check your connection and try again." };
    }
    setSending(false);
    if (r.ok) onClose(r);
    else setResult(r);
  }

  const blocked = sending || preview?.kind === "short" || (method === "credit" && !charge.ok);
  const submitLabel =
    method === "credit"
      ? mode === "hand-over"
        ? "Charge to account and hand over"
        : "Charge to account"
      : mode === "hand-over"
        ? "Record payment and hand over"
        : "Record payment";

  return (
    <Dialog
      title={mode === "hand-over" ? `Hand over #${number}` : `Record payment for #${number}`}
      description={
        mode === "hand-over"
          ? prefersCredit
            ? "The customer chose Charge to my account."
            : "This order isn't paid yet. Record the payment, then hand it over."
          : "For an order paid before pickup, or to collect again after a void."
      }
      onClose={() => onClose()}
      testId="payment-dialog"
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="flex items-baseline justify-between rounded-xl bg-canvas px-4 py-3">
          <span className="font-semibold">Total</span>
          <span data-testid="payment-total" className="font-display text-3xl font-extrabold tabular-nums">
            {formatPeso(order.total)}
          </span>
        </div>

        <fieldset>
          <legend className="text-sm font-semibold">Paid with</legend>
          <div className={cx("mt-1.5 grid grid-cols-3 gap-2", showAccount ? "sm:grid-cols-6" : "sm:grid-cols-5")}>
            {methods.map((m) => (
              <label
                key={m}
                className={cx(
                  "flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-2 text-center text-sm font-semibold ring-1 ring-inset",
                  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
                  method === m ? "bg-ink text-white ring-ink" : "bg-paper text-ink ring-line-strong hover:bg-canvas",
                )}
              >
                <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} className="sr-only" />
                {m === "bank" ? "Bank" : METHOD_LABEL[m]}
              </label>
            ))}
          </div>
        </fieldset>

        {method === "credit" && <CreditBox credit={credit} name={order.customerName} reason={charge.reason} />}

        {method === "cash" && (
          <div>
            <div className="flex items-end gap-2">
              <TextField
                className="flex-1"
                label="Amount received"
                name="cashReceived"
                inputMode="decimal"
                autoComplete="off"
                placeholder="e.g. 200"
                value={cash}
                onChange={(e) => setCash(e.target.value)}
                error={errors.cashReceived}
              />
              <Button variant="secondary" onClick={() => setCash(order.total)} className={errors.cashReceived ? "mb-7" : undefined}>
                Exact amount
              </Button>
            </div>
            <p data-testid="change-preview" aria-live="polite" className="mt-3 min-h-8 text-lg">
              {preview?.kind === "change" && (
                <>
                  Change: <span className="font-display text-2xl font-extrabold tabular-nums">{formatPeso(preview.amount)}</span>
                </>
              )}
              {preview?.kind === "short" && <span className="font-semibold text-chili">{formatPeso(preview.amount)} short of the total</span>}
            </p>
          </div>
        )}

        {method !== "cash" && method !== "credit" && (
          <TextField
            label="Reference number"
            name="reference"
            autoComplete="off"
            maxLength={60}
            hint={needsReference(method) ? `From the customer's ${method === "bank" ? "transfer" : METHOD_LABEL[method]} receipt.` : undefined}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            error={errors.reference}
          />
        )}

        {result && !result.ok && !result.fieldErrors && <Notice tone="error">{result.message}</Notice>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => onClose()} disabled={sending}>
            Back
          </Button>
          <Button type="submit" disabled={blocked}>
            {sending ? "Saving…" : submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The customer's credit for this order, from credit_summary() (its own reservation left out). */
function CreditBox({ credit, name, reason }: { credit: CreditState; name?: string; reason?: string }) {
  return (
    <div data-testid="credit-box" aria-live="polite" className="rounded-xl p-4 ring-1 ring-line ring-inset">
      <p className="flex items-center gap-2 font-semibold">
        <CreditCard aria-hidden className="size-5 text-muted" />
        {name ? `${name}'s account` : "The customer's account"}
      </p>
      {credit.state === "loading" && <p className="mt-2 text-muted">Checking the account…</p>}
      {credit.state === "ready" && (
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
          <dt className="text-muted">Available for this order</dt>
          <dd data-testid="credit-available" className="text-right font-display text-2xl font-extrabold tabular-nums">
            {formatPeso(credit.summary.available)}
          </dd>
          <dt className="text-muted">Balance now</dt>
          <dd className="text-right tabular-nums">{formatPeso(credit.summary.balance)}</dd>
          <dt className="text-muted">Limit</dt>
          <dd className="text-right tabular-nums">{formatPeso(credit.summary.limit)}</dd>
        </dl>
      )}
      {reason && <p className="mt-2 font-semibold text-chili">{reason}</p>}
    </div>
  );
}
