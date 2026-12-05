/**
 * /staff/customers/[id] (§5.1): the customer's details, their account, the
 * credit account (Phase 5: figures and history; the admin sets the limit and
 * status and records adjustments), the staff note, their orders (date, pickup
 * number, status, total), each linking to /staff/orders/[code], and, for the
 * admin, the deletion request.
 */
import { ArrowLeft, ReceiptText } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import Link from "next/link";
import type { ReactNode } from "react";
import { CreditPanel, type CreditPanelActions } from "@/components/staff/credit-panel";
import { CustomerNoteForm } from "@/components/staff/customer-note-form";
import { DeleteCustomerControl } from "@/components/staff/delete-customer";
import { Notice } from "@/components/ui/notice";
import type { StaffActionResult } from "@/lib/actions/board";
import type { CreditEntry, CreditSummary, UnpaidOrder } from "@/lib/credit/types";
import type { CustomerDetail } from "@/lib/data/types";
import type { FormAction } from "@/lib/forms";
import { ROLE_LABEL } from "@/lib/labels";
import { formatPeso } from "@/lib/money";
import { formatPickupNo } from "@/lib/orders/status";
import type { CustomerOrderRow } from "@/lib/orders/types";
import { formatPhMobile } from "@/lib/phone";
import { formatDate, formatTime } from "@/lib/time";
import { CUSTOMER_TYPE_LABEL } from "@/lib/validation/accounts";

type Props = {
  customer: CustomerDetail;
  /** newest first; null when they couldn't be loaded */
  orders: CustomerOrderRow[] | null;
  saveNoteAction: FormAction;
  /** the credit account (null when it couldn't be loaded) */
  credit: { summary: CreditSummary; history: CreditEntry[]; unpaid?: UnpaidOrder[]; defaultLimit: string } | null;
  isAdmin: boolean;
  creditActions: CreditPanelActions & { anonymize: (input: unknown) => Promise<StaffActionResult> };
  /** fixtures only: open the delete confirmation */
  deleteOpen?: boolean;
};

export function CustomerDetailView({ customer: c, orders, saveNoteAction, credit, isAdmin, creditActions, deleteOpen }: Props) {
  const account = !c.hasAccount
    ? "No sign-in account"
    : `${ROLE_LABEL[c.accountRole ?? "customer"]}${c.accountActive === false ? ", deactivated" : ""}`;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link href="/staff/customers" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-red-deep">
        <ArrowLeft aria-hidden className="size-4" />
        All customers
      </Link>
      <h1 className="mt-2 font-display text-3xl font-extrabold">{c.fullName}</h1>
      <p className="mt-1 text-muted">
        {CUSTOMER_TYPE_LABEL[c.customerType]}
        {c.isDemo && ", demo record"}
      </p>
      {c.anonymizedAt && (
        <Notice className="mt-4">
          This customer&apos;s details were deleted on {formatDate(c.anonymizedAt)} (a deletion request). Orders and payments are kept.
        </Notice>
      )}

      <section aria-labelledby="details-title" className="mt-6 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="details-title" className="text-xl font-semibold">
          Details
        </h2>
        <dl className="mt-3 divide-y divide-line">
          <Fact term="Email">{c.email ?? <None />}</Fact>
          <Fact term="Mobile">{c.mobile ? <span className="tabular-nums">{formatPhMobile(c.mobile)}</span> : <None />}</Fact>
          {c.customerType === "student" && <Fact term="Student number">{c.studentNo ?? <None />}</Fact>}
          <Fact term="Account">{account}</Fact>
          <Fact term="Privacy consent">
            {c.consentAt ? `Version ${c.noticeVersion}, given ${formatDate(c.consentAt)}` : <None />}
          </Fact>
          <Fact term="Customer since">{formatDate(c.createdAt)}</Fact>
        </dl>
      </section>

      <section aria-labelledby="credit-title" data-testid="credit-panel" className="mt-6 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="credit-title" className="text-xl font-semibold">
          Credit account
        </h2>
        <CreditPanel customerId={c.id} credit={credit} isAdmin={isAdmin} anonymized={!!c.anonymizedAt} actions={creditActions} />
      </section>

      <section aria-labelledby="note-title" className="mt-6 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="note-title" className="mb-4 text-xl font-semibold">
          Note
        </h2>
        <CustomerNoteForm
          action={saveNoteAction}
          customerId={c.id}
          note={c.note}
          updatedLine={c.noteUpdatedAt ? `Only staff see this. Last changed ${formatDate(c.noteUpdatedAt)}.` : undefined}
        />
      </section>

      <section aria-labelledby="orders-title" className="mt-6 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <h2 id="orders-title" className="text-xl font-semibold">
          Orders
        </h2>
        <CustomerOrders orders={orders} />
      </section>

      {isAdmin && !c.anonymizedAt && (
        <section aria-labelledby="delete-title" className="mt-6 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
          <h2 id="delete-title" className="text-xl font-semibold">
            Deletion request
          </h2>
          <DeleteCustomerControl customerId={c.id} customerName={c.fullName} hasSignIn={c.hasAccount} run={creditActions.anonymize} initialOpen={deleteOpen} />
        </section>
      )}
    </div>
  );
}

function CustomerOrders({ orders }: { orders: CustomerOrderRow[] | null }) {
  if (orders === null) {
    return <p className="mt-2 text-chili">The orders didn&apos;t load. Reload the page to try again.</p>;
  }
  if (orders.length === 0) {
    return (
      <p className="mt-2 flex items-center gap-2 text-muted">
        <ReceiptText aria-hidden className="size-5 shrink-0" />
        No orders yet.
      </p>
    );
  }
  return (
    <div className="mt-3">
      {/* phones: one card per order */}
      <ul className="divide-y divide-line sm:hidden">
        {orders.map((o) => (
          <li key={o.code}>
            <Link href={`/staff/orders/${o.code}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 py-3 hover:bg-canvas">
            <span className="font-display text-2xl font-extrabold tabular-nums">#{formatPickupNo(o.pickupNo)}</span>
            <span className="min-w-0">
              <span className="block">{formatDate(o.placedAt)}</span>
              <span className="block text-sm text-muted">{formatTime(o.placedAt)}</span>
              <span className="block text-sm whitespace-nowrap text-muted">{o.code}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <StatusChip status={o.status} />
              <span className="font-semibold tabular-nums">{formatPeso(o.total)}</span>
            </span>
            </Link>
          </li>
        ))}
      </ul>
      {/* tablets and up: a table */}
      <table data-testid="customer-orders" className="hidden w-full text-left sm:table">
        <thead className="text-sm text-muted">
          <tr className="border-b border-line">
            <th scope="col" className="py-2 pr-3 font-semibold">
              Date
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              Number
            </th>
            <th scope="col" className="py-2 pr-3 font-semibold">
              Status
            </th>
            <th scope="col" className="py-2 text-right font-semibold">
              Total
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {orders.map((o) => (
            <tr key={o.code}>
              <td className="py-2.5 pr-3">
                <span className="block whitespace-nowrap">{formatDate(o.placedAt)}</span>
                <span className="block text-sm text-muted">
                  {formatTime(o.placedAt)}, {o.code}
                </span>
              </td>
              <td className="py-2.5 pr-3 font-display text-xl font-extrabold tabular-nums">
                <Link href={`/staff/orders/${o.code}`} className="inline-flex min-h-11 items-center text-red-deep underline-offset-4 hover:underline">
                  #{formatPickupNo(o.pickupNo)}
                  <span className="sr-only">, open the order</span>
                </Link>
              </td>
              <td className="py-2.5 pr-3">
                <StatusChip status={o.status} />
              </td>
              <td className="py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">{formatPeso(o.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 py-2.5 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="text-sm font-semibold text-muted sm:text-base sm:font-medium">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function None() {
  return <span className="text-muted">None</span>;
}
