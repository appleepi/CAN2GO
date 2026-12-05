"use client";
/**
 * Record credit payment (§5.7, §7 flow 5): find the customer, see their
 * balance, then the amount, the method and the reference (cash: optionally
 * the cash received, for the change). record_credit_payment() refuses an
 * amount above the balance; the form only previews it.
 */
import { Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";
import type { StaffActionResult } from "@/lib/actions/board";
import type { CreditLookup, FoundCustomer } from "@/lib/actions/credit";
import type { CreditSummary } from "@/lib/credit/types";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";
import { changePreview, METHOD_LABEL, ORDER_PAYMENT_METHODS, toCentavos, type OrderPaymentMethod } from "@/lib/orders/payment";
import type { CreditPaymentInput } from "@/lib/validation/credit";

export type CreditPaymentActions = {
  findCustomers: (query: unknown) => Promise<{ ok: true; customers: FoundCustomer[] } | { ok: false; message: string }>;
  customerCredit: (customerId: unknown) => Promise<CreditLookup>;
  recordCreditPayment: (input: CreditPaymentInput) => Promise<StaffActionResult>;
};

type Props = {
  actions: CreditPaymentActions;
  onClose: (result?: StaffActionResult) => void;
  /** fixtures: start with a customer chosen and these values */
  initial?: { customer: FoundCustomer; summary: CreditSummary; amount?: string; method?: OrderPaymentMethod; cashReceived?: string };
};

const OFFLINE = "We couldn't reach the canteen's system. Check your connection and try again.";

export function CreditPaymentDialog({ actions, onClose, initial }: Props) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<FoundCustomer[] | null>(null);
  const [customer, setCustomer] = useState<FoundCustomer | null>(initial?.customer ?? null);
  const [summary, setSummary] = useState<CreditSummary | null>(initial?.summary ?? null);
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [method, setMethod] = useState<OrderPaymentMethod>(initial?.method ?? "cash");
  const [cash, setCash] = useState(initial?.cashReceived ?? "");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<StaffActionResult | null>(null);
  const errors = result && !result.ok ? (result.fieldErrors ?? {}) : {};

  async function find(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await actions.findCustomers(query);
      if (r.ok) setFound(r.customers);
      else setMessage(r.message);
    } catch {
      setMessage(OFFLINE);
    }
    setBusy(false);
  }

  async function choose(c: FoundCustomer) {
    setCustomer(c);
    setSummary(null);
    setMessage(null);
    setBusy(true);
    try {
      const r = await actions.customerCredit(c.id);
      if (r.ok && r.summary) setSummary(r.summary);
      else setMessage(r.ok ? "That customer no longer exists." : r.message);
    } catch {
      setMessage(OFFLINE);
    }
    setBusy(false);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !customer) return;
    setBusy(true);
    let r: StaffActionResult;
    try {
      r = await actions.recordCreditPayment({ customerId: customer.id, amount, method, reference, cashReceived: cash });
    } catch {
      r = { ok: false, message: OFFLINE };
    }
    setBusy(false);
    if (r.ok) onClose(r);
    else setResult(r);
  }

  const owes = summary ? (toCentavos(summary.balance) ?? 0) > 0 : false;
  const typed = toCentavos(amount);
  const tooMuch = summary !== null && typed !== null && typed > (toCentavos(summary.balance) ?? 0);
  const preview = method === "cash" && cash ? changePreview(amount || "0", cash) : null;

  return (
    <Dialog title="Record credit payment" description="Money toward a customer's account balance." onClose={() => onClose()} testId="credit-payment-dialog">
      {!customer ? (
        <div>
          <form onSubmit={find} role="search" className="flex items-end gap-2">
            <TextField
              className="flex-1"
              label="Customer"
              name="q"
              type="search"
              autoComplete="off"
              placeholder="Name, email, mobile or student no."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Button type="submit" variant="secondary" disabled={busy}>
              <Search aria-hidden className="size-5" />
              Find
            </Button>
          </form>
          {message && <Notice tone="error" className="mt-3">{message}</Notice>}
          {found && found.length === 0 && <p className="mt-3 text-muted">No customer matches “{query}”.</p>}
          {found && found.length > 0 && (
            <ul className="mt-3 divide-y divide-line rounded-xl ring-1 ring-line">
              {found.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => void choose(c)} className="flex min-h-12 w-full flex-col items-start px-3 py-2 text-left hover:bg-canvas">
                    <span className="font-semibold">{c.fullName}</span>
                    {c.detail && <span className="text-sm text-muted">{c.detail}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <div className="flex items-start justify-between gap-3 rounded-xl bg-canvas px-4 py-3">
            <div className="min-w-0">
              <p className="font-semibold">{customer.fullName}</p>
              {customer.detail && <p className="text-sm text-muted">{customer.detail}</p>}
            </div>
            {!initial && (
              <button type="button" className="min-h-11 shrink-0 font-semibold text-red-deep underline underline-offset-4" onClick={() => setCustomer(null)}>
                Change
              </button>
            )}
          </div>
          {busy && !summary && <p className="text-muted">Checking the account…</p>}
          {message && <Notice tone="error">{message}</Notice>}
          {summary && (
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">Balance</span>
              <span data-testid="credit-payment-balance" className="font-display text-3xl font-extrabold tabular-nums">
                {formatPeso(summary.balance)}
              </span>
            </p>
          )}
          {summary && !owes && <Notice>This customer owes nothing, so there is nothing to collect.</Notice>}
          {summary && owes && (
            <>
              <div className="flex items-end gap-2">
                <TextField
                  className="flex-1"
                  label="Amount paid"
                  name="amount"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="e.g. 200"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  error={errors.amount ?? (tooMuch ? `More than the balance of ${formatPeso(summary.balance)}.` : undefined)}
                />
                <Button variant="secondary" onClick={() => setAmount(summary.balance)} className={errors.amount || tooMuch ? "mb-7" : undefined}>
                  Whole balance
                </Button>
              </div>
              <fieldset>
                <legend className="text-sm font-semibold">Paid with</legend>
                <div className="mt-1.5 grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {ORDER_PAYMENT_METHODS.map((m) => (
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
              {method === "cash" ? (
                <div>
                  <TextField
                    label="Cash received (optional)"
                    name="cashReceived"
                    inputMode="decimal"
                    autoComplete="off"
                    hint="For the change. Leave it empty for the exact amount."
                    value={cash}
                    onChange={(e) => setCash(e.target.value)}
                    error={errors.cashReceived}
                  />
                  <p aria-live="polite" className="mt-2 min-h-7">
                    {preview?.kind === "change" && (
                      <>
                        Change: <span className="font-display text-xl font-extrabold tabular-nums">{formatPeso(preview.amount)}</span>
                      </>
                    )}
                    {preview?.kind === "short" && <span className="font-semibold text-chili">{formatPeso(preview.amount)} short of the amount</span>}
                  </p>
                </div>
              ) : (
                <TextField
                  label="Reference number"
                  name="reference"
                  autoComplete="off"
                  maxLength={60}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  error={errors.reference}
                />
              )}
            </>
          )}
          {result && !result.ok && !result.fieldErrors && <Notice tone="error">{result.message}</Notice>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => onClose()} disabled={busy}>
              Back
            </Button>
            <Button type="submit" disabled={busy || !summary || !owes || tooMuch || preview?.kind === "short"}>
              {busy && summary ? "Saving…" : "Record credit payment"}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
