"use client";
/**
 * The credit panel on /staff/customers/[id] (§5.1, §5.7): unpaid picked-up
 * orders (D-101), the account's figures and history for staff and admins (the
 * same components as /account),
 * and, for the admin only, the limit and status, and adjustments with a note.
 * Every rule is checked again in SQL (admin_set_credit_account,
 * admin_credit_adjustment); hiding the forms from staff is only a convenience.
 */
import { useState } from "react";
import { CreditFigures } from "@/components/credit/credit-figures";
import { CreditHistory } from "@/components/credit/credit-history";
import { UnpaidOrders } from "@/components/credit/unpaid-orders";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import type { StaffActionResult } from "@/lib/actions/board";
import type { CreditEntry, CreditStatus, CreditSummary, UnpaidOrder } from "@/lib/credit/types";
import { cx } from "@/lib/cx";

type Run = (input: unknown) => Promise<StaffActionResult>;

export type CreditPanelActions = { setAccount: Run; adjust: Run };

type Props = {
  customerId: string;
  /** null when the account couldn't be loaded */
  credit: { summary: CreditSummary; history: CreditEntry[]; unpaid?: UnpaidOrder[]; defaultLimit: string } | null;
  isAdmin: boolean;
  /** an anonymized record can't get credit */
  anonymized: boolean;
  actions: CreditPanelActions;
};

const OFFLINE = "We couldn't reach the canteen's system. Check your connection and try again.";

async function call(run: Run, input: unknown): Promise<StaffActionResult> {
  try {
    return await run(input);
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

export function CreditPanel({ customerId, credit, isAdmin, anonymized, actions }: Props) {
  if (!credit) return <p className="mt-2 text-chili">The credit account didn&apos;t load. Reload the page to try again.</p>;
  const { summary, history, unpaid = [] } = credit;
  return (
    <div>
      <UnpaidOrders orders={unpaid} audience="staff" className="mt-3" />
      {summary.hasAccount ? (
        <CreditFigures summary={summary} audience="staff" className="mt-3" />
      ) : (
        <p className="mt-2 text-muted">No credit account. {isAdmin ? "Set a limit below to open one." : "The owner (admin) can open one."}</p>
      )}

      {isAdmin && !anonymized && (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <AccountForm customerId={customerId} summary={summary} defaultLimit={credit.defaultLimit} run={actions.setAccount} />
          {summary.hasAccount && <AdjustmentForm customerId={customerId} run={actions.adjust} />}
        </div>
      )}

      <h3 className="mt-6 text-lg font-semibold">History</h3>
      <CreditHistory entries={history} audience="staff" />
    </div>
  );
}

function Result({ result }: { result: StaffActionResult | null }) {
  if (!result || (!result.ok && result.fieldErrors)) return null;
  return (
    <p role="status" className={cx("text-sm font-semibold", result.ok ? "text-leaf" : "text-chili")}>
      {result.message}
    </p>
  );
}

function AccountForm({ customerId, summary, defaultLimit, run }: { customerId: string; summary: CreditSummary; defaultLimit: string; run: Run }) {
  const [limit, setLimit] = useState(summary.hasAccount ? summary.limit : defaultLimit);
  const [status, setStatus] = useState<CreditStatus>(summary.status ?? "active");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<StaffActionResult | null>(null);
  const errors = result && !result.ok ? (result.fieldErrors ?? {}) : {};

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setResult(await call(run, { customerId, limit, status }));
    setSending(false);
  }

  return (
    <form onSubmit={submit} noValidate data-testid="credit-account-form" className="space-y-3 rounded-xl p-4 ring-1 ring-line ring-inset">
      <h3 className="font-semibold">{summary.hasAccount ? "Limit and status" : "Open a credit account"}</h3>
      <TextField
        label="Credit limit (₱)"
        name="limit"
        inputMode="decimal"
        autoComplete="off"
        hint="₱0.00 means no credit. Lowering it below the balance stops new charges."
        value={limit}
        onChange={(e) => setLimit(e.target.value)}
        error={errors.limit}
      />
      <fieldset>
        <legend className="text-sm font-semibold">Status</legend>
        <div className="mt-1.5 flex gap-2">
          {(["active", "suspended"] as const).map((s) => (
            <label
              key={s}
              className={cx(
                "flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg px-3 font-semibold ring-1 ring-inset",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
                status === s ? "bg-ink text-white ring-ink" : "bg-paper ring-line-strong hover:bg-canvas",
              )}
            >
              <input type="radio" name="status" value={s} checked={status === s} onChange={() => setStatus(s)} className="sr-only" />
              {s === "active" ? "Active" : "Suspended"}
            </label>
          ))}
        </div>
      </fieldset>
      <Result result={result} />
      <Button type="submit" disabled={sending}>
        {sending ? "Saving…" : summary.hasAccount ? "Save" : "Open account"}
      </Button>
    </form>
  );
}

function AdjustmentForm({ customerId, run }: { customerId: string; run: Run }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<StaffActionResult | null>(null);
  const errors = result && !result.ok ? (result.fieldErrors ?? {}) : {};

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    const r = await call(run, { customerId, amount, note });
    setResult(r);
    if (r.ok) {
      setAmount("");
      setNote("");
    }
    setSending(false);
  }

  return (
    <form onSubmit={submit} noValidate data-testid="credit-adjustment-form" className="space-y-3 rounded-xl p-4 ring-1 ring-line ring-inset">
      <h3 className="font-semibold">Adjustment</h3>
      <TextField
        label="Amount (₱)"
        name="amount"
        autoComplete="off"
        placeholder="e.g. -10 or 25.50"
        hint="Minus lowers the balance (a write-off); plus raises it."
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        error={errors.amount}
      />
      <TextField label="Note" name="note" maxLength={200} placeholder="e.g. rounding" value={note} onChange={(e) => setNote(e.target.value)} error={errors.note} />
      <Result result={result} />
      <Button type="submit" variant="secondary" disabled={sending}>
        {sending ? "Saving…" : "Record adjustment"}
      </Button>
    </form>
  );
}
