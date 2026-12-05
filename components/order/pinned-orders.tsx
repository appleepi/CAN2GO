/** The home page's pinned ticket(s): the customer's orders in progress (§5.2, §11 "your order"). */
import type { MyOrder } from "@/lib/orders/types";
import { OrderCard } from "./order-card";

export function PinnedOrders({ orders }: { orders: MyOrder[] }) {
  if (orders.length === 0) return null;
  return (
    <section aria-label="Your orders in progress" data-testid="pinned-orders" className="mt-4">
      <ul className="grid gap-3 sm:grid-cols-2">
        {orders.map((o) => (
          <li key={o.id}>
            <OrderCard order={o} />
          </li>
        ))}
      </ul>
    </section>
  );
}
