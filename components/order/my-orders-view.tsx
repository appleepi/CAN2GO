/**
 * /orders (§5.4): *In progress* as ticket cards, and *Past* (date, pickup
 * number, status, total), newest first.
 */
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import { formatPeso } from "@/lib/money";
import { formatPickupNo } from "@/lib/orders/status";
import { isInProgress, type MyOrder } from "@/lib/orders/types";
import { formatDate } from "@/lib/time";
import { OrderCard } from "./order-card";

export function MyOrdersView({ orders }: { orders: MyOrder[] }) {
  const active = orders.filter((o) => isInProgress(o.status));
  const past = orders.filter((o) => !isInProgress(o.status));

  if (orders.length === 0) {
    return (
      <div data-testid="orders-empty" className="mt-6 rounded-xl bg-paper px-5 py-8 text-center shadow-1 ring-1 ring-line">
        <p className="text-lg">You haven&apos;t ordered yet.</p>
        <ButtonLink href="/" className="mt-4">
          Browse the menu
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-8">
      <section aria-labelledby="active-title">
        <h2 id="active-title" className="text-xl font-semibold">
          In progress
        </h2>
        {active.length ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {active.map((o) => (
              <li key={o.id}>
                <OrderCard order={o} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted">Nothing in progress right now.</p>
        )}
      </section>

      <section aria-labelledby="past-title">
        <h2 id="past-title" className="text-xl font-semibold">
          Past
        </h2>
        {past.length ? (
          <ul data-testid="past-orders" className="mt-3 divide-y divide-line rounded-xl bg-paper px-4 shadow-1 ring-1 ring-line">
            {past.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/orders/${o.code}`}
                  className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-3 sm:grid-cols-[9rem_4rem_1fr_auto]"
                >
                  <span className="text-muted">{formatDate(o.placedAt)}</span>
                  <span className="justify-self-end font-display text-2xl font-extrabold tabular-nums sm:justify-self-start">
                    #{formatPickupNo(o.pickupNo)}
                  </span>
                  <span>
                    <StatusChip status={o.status} />
                  </span>
                  <span className="justify-self-end font-semibold tabular-nums">{formatPeso(o.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted">Orders you&apos;ve picked up or cancelled appear here.</p>
        )}
      </section>
    </div>
  );
}
