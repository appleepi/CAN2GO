"use client";
/**
 * /staff/payments (§5.7, §6): one Manila day of the ledger. A day picker
 * (a GET form, default today), the day's totals by kind and method from SQL
 * (voided entries left out), every entry grouped by kind (voided ones struck
 * through with the reason), Void where the staff member may (own entries the
 * same day; admins any), and Record credit payment.
 */
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { buttonClass, Button } from "@/components/ui/button";
import type { StaffActionResult } from "@/lib/actions/board";
import type { LedgerEntry, LedgerKind, LedgerTotal } from "@/lib/credit/types";
import { entryTitle, groupTotals, KIND_LABEL } from "@/lib/credit/words";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";
import { formatDate, formatTime } from "@/lib/time";
import type { FoundCustomer } from "@/lib/actions/credit";
import type { CreditSummary } from "@/lib/credit/types";
import type { OrderPaymentMethod } from "@/lib/orders/payment";
import { CreditPaymentDialog, type CreditPaymentActions } from "./credit-payment-dialog";
import { VoidDialog, type VoidTarget } from "./void-dialog";

export type PaymentsActions = CreditPaymentActions & {
  voidPayment: (input: { paymentId: string; reason: string }) => Promise<StaffActionResult>;
};

type Props = {
  /** "2026-11-30" (Manila) */
  day: string;
  today: string;
  entries: LedgerEntry[];
  totals: LedgerTotal[];
  actions: PaymentsActions;
  /** the page's own path, for the day form */
  basePath?: string;
  /** fixtures only: open a dialog straight away */
  preview?:
    | { dialog: "void"; entryId: string; reason?: string }
    | { dialog: "credit-payment"; customer?: FoundCustomer; summary?: CreditSummary; amount?: string; method?: OrderPaymentMethod; cashReceived?: string };
};

const KIND_ORDER: LedgerKind[] = ["order_payment", "credit_charge", "credit_payment", "credit_adjustment"];
const SECTION_TITLE: Record<LedgerKind, string> = {
  order_payment: "Order payments",
  credit_charge: "Charged to accounts",
  credit_payment: "Credit payments",
  credit_adjustment: "Adjustments",
};

const fieldClass = "mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base text-ink ring-1 ring-line-strong ring-inset";

export function PaymentsView({ day, today, entries, totals, actions, basePath = "/staff/payments", preview }: Props) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [voiding, setVoiding] = useState<VoidTarget | null>(() => {
    if (preview?.dialog !== "void") return null;
    return entries.find((e) => e.id === preview.entryId) ?? null;
  });
  const [recording, setRecording] = useState(preview?.dialog === "credit-payment");
  const groups = groupTotals(totals);
  const isToday = day === today;
  const dayLabel = formatDate(`${day}T12:00:00+08:00`);

  function done(result?: StaffActionResult) {
    if (!result) return;
    const change = result.ok && result.changeDue && result.changeDue !== "0.00" ? ` Change: ${formatPeso(result.changeDue)}.` : "";
    setMessage({ ok: result.ok, text: `${result.message}${change}` });
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form action={basePath} className="flex items-end gap-2">
          <div>
            <label htmlFor="payments-day" className="block text-sm font-semibold">
              Day
            </label>
            <input id="payments-day" name="day" type="date" defaultValue={day} max={today} className={fieldClass} />
          </div>
          <button type="submit" className={buttonClass("secondary")}>
            Show
          </button>
          {!isToday && (
            <Link href={basePath} className="inline-flex min-h-11 items-center px-2 font-semibold text-red-deep underline underline-offset-4">
              Today
            </Link>
          )}
        </form>
        <Button onClick={() => setRecording(true)}>
          <Plus aria-hidden className="size-5" />
          Record credit payment
        </Button>
      </div>

      <p role="status" aria-live="polite" className={cx("mt-3 min-h-6 font-medium", message?.ok ? "text-leaf" : "text-chili")}>
        {message?.text}
      </p>

      <section aria-labelledby="totals-title" className="mt-2 rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
        <h2 id="totals-title" className="text-lg font-semibold">
          Totals for {isToday ? "today" : dayLabel}
        </h2>
        <p className="text-sm text-muted">Voided entries are left out.</p>
        {groups.length === 0 ? (
          <p className="mt-3 text-muted">Nothing recorded.</p>
        ) : (
          <div data-testid="payment-totals" className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {groups.map((g) => (
              <div key={g.title}>
                <h3 className="text-sm font-semibold text-muted">{g.title}</h3>
                <dl className="mt-1 divide-y divide-line">
                  {g.rows.map((r) => (
                    <div key={r.label} className="flex items-baseline justify-between gap-3 py-1.5">
                      <dt>
                        {r.label} <span className="text-sm text-muted">({r.entries})</span>
                      </dt>
                      <dd className="font-semibold tabular-nums">{formatPeso(r.total)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        )}
      </section>

      {entries.length === 0 ? (
        <p className="mt-6 rounded-xl bg-paper px-4 py-6 text-center text-muted shadow-1 ring-1 ring-line">No payments recorded on {isToday ? "today" : dayLabel}.</p>
      ) : (
        KIND_ORDER.filter((k) => entries.some((e) => e.kind === k)).map((kind) => (
          <section key={kind} aria-labelledby={`entries-${kind}`} className="mt-5 rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
            <h2 id={`entries-${kind}`} className="text-lg font-semibold">
              {SECTION_TITLE[kind]}
            </h2>
            <ul data-testid={`entries-${kind}`} className="mt-2 divide-y divide-line">
              {entries
                .filter((e) => e.kind === kind)
                .map((e) => (
                  <EntryRow key={e.id} entry={e} onVoid={e.canVoid ? () => setVoiding(e) : undefined} />
                ))}
            </ul>
          </section>
        ))
      )}

      {voiding && (
        <VoidDialog
          entry={voiding}
          initialReason={preview?.dialog === "void" ? preview.reason : undefined}
          onSubmit={actions.voidPayment}
          onClose={(r) => {
            setVoiding(null);
            done(r);
          }}
        />
      )}
      {recording && (
        <CreditPaymentDialog
          actions={actions}
          initial={preview?.dialog === "credit-payment" && preview.customer && preview.summary ? { ...preview, customer: preview.customer, summary: preview.summary } : undefined}
          onClose={(r) => {
            setRecording(false);
            done(r);
          }}
        />
      )}
    </div>
  );
}

function EntryRow({ entry: e, onVoid }: { entry: LedgerEntry; onVoid?: () => void }) {
  const voided = e.voidedAt !== null;
  return (
    <li data-voided={voided || undefined} className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1 py-3 sm:grid-cols-[auto_1fr_auto]">
      {/* tablets and up: the time in its own column; phones: in the line under the title */}
      <span className={cx("hidden w-16 pt-0.5 text-sm text-muted tabular-nums sm:block", voided && "line-through")}>{formatTime(e.recordedAt)}</span>
      <div className={cx("min-w-0", voided && "text-muted line-through")}>
        <p className="font-semibold">
          {e.orderCode ? (
            <Link href={`/staff/orders/${e.orderCode}`} className="underline-offset-4 hover:underline">
              {entryTitle(e)}
            </Link>
          ) : (
            entryTitle(e)
          )}
        </p>
        <p className="text-sm">
          <span className="text-muted sm:hidden">{formatTime(e.recordedAt)}, </span>
          <Link href={`/staff/customers/${e.customerId}`} className="underline-offset-4 hover:underline">
            {e.customerName}
          </Link>
          {e.recordedByName && <span className="text-muted">, by {e.recordedByName}</span>}
        </p>
        {e.referenceNo && <p className="text-sm">Ref. {e.referenceNo}</p>}
        {e.cashReceived !== null && (
          <p className="text-sm tabular-nums">
            Received {formatPeso(e.cashReceived)}, change {formatPeso(e.changeDue ?? "0")}
          </p>
        )}
        {e.note && <p className="text-sm">{e.note}</p>}
      </div>
      <p className={cx("text-right font-semibold whitespace-nowrap tabular-nums", voided && "text-muted line-through")}>
        <span className="sr-only">{KIND_LABEL[e.kind]}: </span>
        {formatPeso(e.amount)}
      </p>
      {voided && (
        <p className="col-span-2 text-sm font-semibold text-chili sm:col-start-2">
          Voided{e.voidReason ? `: ${e.voidReason}` : ""}
          {e.voidedByName ? `, by ${e.voidedByName}` : ""}. Not counted in the totals.
        </p>
      )}
      {onVoid && (
        <div className="col-span-2 sm:col-start-2">
          <button type="button" onClick={onVoid} className="min-h-11 font-semibold text-chili underline underline-offset-4">
            Void<span className="sr-only"> {entryTitle(e)}, {e.customerName}</span>
          </button>
        </div>
      )}
    </li>
  );
}
