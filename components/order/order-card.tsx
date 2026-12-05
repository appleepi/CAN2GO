/**
 * A compact ticket for an order in progress (§5.2 "the customer's active order
 * ticket pinned at the top", §5.4 My orders): the pickup number, the status
 * chip and the pickup time, linking to the order page. Same claim-stub shape
 * as the big ticket, at list size; the stub turns the whole card yellow on Ready.
 */
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { StatusChip } from "@/components/ui/status-chip";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";
import { pickupLabel } from "@/lib/orders/pickup";
import { formatPickupNo } from "@/lib/orders/status";
import type { MyOrder } from "@/lib/orders/types";

type Props = { order: Pick<MyOrder, "code" | "pickupNo" | "status" | "pickupAt" | "total" | "lines">; className?: string };

export function OrderCard({ order, className }: Props) {
  const number = formatPickupNo(order.pickupNo);
  const ready = order.status === "ready";
  const dishes = order.lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <Link
      href={`/orders/${order.code}`}
      data-testid="order-card"
      data-status={order.status}
      // text-ink: on the ink board (pinned on the menu) the card would otherwise inherit white text
      className={cx("ticket-outline block rounded-sm text-ink transition-transform motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0", className)}
    >
      <div className="ticket-notched grid grid-cols-[1fr_auto]">
        <div className={cx("flex min-w-0 items-center gap-4 py-3 pr-3 pl-6 transition-colors duration-500", ready ? "bg-stub" : "bg-paper")}>
          <p className="font-display text-3xl leading-none font-extrabold tabular-nums">
            <span className="sr-only">Order #</span>
            {number}
          </p>
          <div className="min-w-0">
            <StatusChip status={order.status} />
            <p className={cx("mt-1 truncate text-sm", ready ? "text-ink" : "text-muted")}>
              {ready ? `Show #${number} at the counter` : pickupLabel(order.pickupAt)}
            </p>
            <p className={cx("text-sm tabular-nums", ready ? "text-ink" : "text-muted")}>
              {dishes} {dishes === 1 ? "dish" : "dishes"}, {formatPeso(order.total)}
            </p>
          </div>
        </div>
        <div className="flex w-12 items-center justify-center border-l-2 border-dashed border-ink/30 bg-stub">
          <ChevronRight aria-hidden className="size-6 text-ink" />
        </div>
      </div>
    </Link>
  );
}
