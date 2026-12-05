/**
 * /staff/orders (§5.5): order search and history. A GET form (pickup number,
 * code or customer name; day; status), so results can be bookmarked and work
 * without JavaScript. A table on desktop, cards on phones (§11); each row
 * links to /staff/orders/[code].
 */
import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { StatusChip } from "@/components/ui/status-chip";
import { buttonClass } from "@/components/ui/button";
import { formatPeso } from "@/lib/money";
import { pickupShort } from "@/lib/orders/pickup";
import { formatPickupNo, ORDER_STATUSES, STATUS_LABEL, type OrderStatus } from "@/lib/orders/status";
import type { StaffOrder } from "@/lib/orders/types";
import { formatDate, formatTime } from "@/lib/time";
import { PaymentChipView } from "./payment-chip";

type FilterProps = {
  action: string;
  query: string;
  /** "YYYY-MM-DD" or "all" */
  day: string;
  status: OrderStatus | null;
};

const fieldClass = "mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base text-ink ring-1 ring-line-strong ring-inset";

export function OrdersFilter({ action, query, day, status }: FilterProps) {
  return (
    <form action={action} role="search" className="grid gap-3 rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
      <div>
        <label htmlFor="orders-q" className="block text-sm font-semibold">
          Pickup number, code or customer
        </label>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 mt-0.75 size-5 -translate-y-1/2 text-muted" />
          <input id="orders-q" name="q" type="search" defaultValue={query} maxLength={60} placeholder="e.g. 47, C2G-7KQ2MD or Ana" className={`${fieldClass} pl-10 placeholder:text-muted`} />
        </div>
      </div>
      <div>
        <label htmlFor="orders-day" className="block text-sm font-semibold">
          Day
        </label>
        <input id="orders-day" name="day" type="date" defaultValue={day === "all" ? "" : day} aria-describedby="orders-day-hint" className={fieldClass} />
        <span id="orders-day-hint" className="sr-only">
          Leave it empty to search every day.
        </span>
      </div>
      <div>
        <label htmlFor="orders-status" className="block text-sm font-semibold">
          Status
        </label>
        <select id="orders-status" name="status" defaultValue={status ?? ""} className={fieldClass}>
          <option value="">Any status</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className={buttonClass("primary")}>
        Search
      </button>
      <p className="text-sm sm:col-span-4">
        {day === "all" ? (
          <Link href={action} className="font-semibold text-red-deep underline underline-offset-4">
            Back to today
          </Link>
        ) : (
          <Link href={`${action}?day=all${query ? `&q=${encodeURIComponent(query)}` : ""}`} className="font-semibold text-red-deep underline underline-offset-4">
            Search every day
          </Link>
        )}
      </p>
    </form>
  );
}

export function OrdersList({ orders, hasFilters }: { orders: StaffOrder[]; hasFilters: boolean }) {
  if (orders.length === 0) {
    return (
      <p data-testid="orders-empty" className="rounded-xl bg-paper px-5 py-8 text-center text-muted shadow-1 ring-1 ring-line">
        {hasFilters ? "No orders match. Try another day or search." : "No orders yet today."}
      </p>
    );
  }
  return (
    <div className="rounded-xl bg-paper shadow-1 ring-1 ring-line">
      {/* phones and tablets: cards */}
      <ul data-testid="orders-cards" className="divide-y divide-line lg:hidden">
        {orders.map((o) => (
          <li key={o.id}>
            <Link href={`/staff/orders/${o.code}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas">
              <span className="w-14 shrink-0 font-display text-3xl font-extrabold tabular-nums">{formatPickupNo(o.pickupNo)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{o.customerName}</span>
                <span className="block text-sm text-muted">
                  {formatDate(o.placedAt)}, {formatTime(o.placedAt)}
                </span>
                <span className="mt-1 flex flex-wrap gap-1.5">
                  <StatusChip status={o.status} />
                  <PaymentChipView payment={o.payment} preference={o.paymentPreference} />
                </span>
              </span>
              <span className="shrink-0 text-right font-semibold tabular-nums">{formatPeso(o.total)}</span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
      {/* desktops: a table */}
      <table data-testid="orders-table" className="hidden w-full text-left lg:table">
        <thead className="border-b border-line text-sm text-muted">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">No.</th>
            <th scope="col" className="px-4 py-3 font-semibold">Customer</th>
            <th scope="col" className="px-4 py-3 font-semibold">Placed</th>
            <th scope="col" className="px-4 py-3 font-semibold">Pickup</th>
            <th scope="col" className="px-4 py-3 font-semibold">Status</th>
            <th scope="col" className="px-4 py-3 font-semibold">Payment</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {orders.map((o) => (
            <tr key={o.id} className="hover:bg-canvas">
              <td className="px-4 py-2.5">
                <Link href={`/staff/orders/${o.code}`} className="flex min-h-11 flex-col justify-center font-semibold text-red-deep underline-offset-4 hover:underline">
                  <span className="font-display text-2xl font-extrabold text-ink tabular-nums">#{formatPickupNo(o.pickupNo)}</span>
                  <span className="text-sm">{o.code}</span>
                </Link>
              </td>
              <td className="px-4 py-2.5 font-medium">{o.customerName}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">
                {formatDate(o.placedAt)}
                <span className="block text-sm text-muted">{formatTime(o.placedAt)}</span>
              </td>
              <td className="px-4 py-2.5 tabular-nums">{pickupShort(o.pickupAt)}</td>
              <td className="px-4 py-2.5">
                <StatusChip status={o.status} />
              </td>
              <td className="px-4 py-2.5">
                <PaymentChipView payment={o.payment} preference={o.paymentPreference} />
              </td>
              <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatPeso(o.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
