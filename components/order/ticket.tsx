/**
 * The ticket: the one bold element of CAN2GO (§11). A claim stub with notched
 * sides, a perforation and the pickup number in Big Shoulders.
 *
 * The tear-off stub is always stub yellow while the order is live; on Ready the
 * whole ticket flips to stub yellow (§5.4 "Ready moment", §11 Motion). Picked up
 * and cancelled tickets go quiet grey. prefers-reduced-motion makes the flip
 * instant (globals.css).
 */
import { Bell, Check, Clock, Flame, X, type LucideIcon } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { cx } from "@/lib/cx";
import { STATUS_LABEL, formatPickupNo, ticketMessage, type OrderStatus } from "@/lib/orders/status";

export type TicketProps = {
  pickupNo: number;
  code: string;
  status: OrderStatus;
  canteenName: string;
  pickupCounter: string;
  /** the cancel reason's words, e.g. "Sold out" */
  cancelReason?: string | null;
  /** e.g. "As soon as possible" or "Later today, 12:15 PM" */
  pickupTime?: string;
  className?: string;
};

const STAMP: Record<OrderStatus, { icon: LucideIcon; className: string }> = {
  pending: { icon: Clock, className: "ring-2 ring-ink text-ink" },
  processing: { icon: Flame, className: "ring-2 ring-ink text-ink" },
  ready: { icon: Bell, className: "bg-leaf text-white" },
  completed: { icon: Check, className: "ring-2 ring-muted text-muted" },
  cancelled: { icon: X, className: "ring-2 ring-chili text-chili" },
};

export function Ticket({ pickupNo, code, status, canteenName, pickupCounter, cancelReason, pickupTime, className }: TicketProps) {
  const number = formatPickupNo(pickupNo);
  const live = status === "pending" || status === "processing" || status === "ready";
  const ready = status === "ready";
  const { icon: StampIcon, className: stampClass } = STAMP[status];

  // Text on stub yellow is ink (12.06:1); on paper, muted (6.55:1).
  // Done tickets keep a white body (so the grey Picked up chip stays visible)
  // and a grey stub: the yellow is gone once the order is over.
  const body = ready ? "bg-stub" : "bg-paper";
  const stub = live ? "bg-stub" : "bg-muted-tint";
  const secondary = ready ? "text-ink" : "text-muted";

  return (
    <article
      data-testid="ticket"
      data-status={status}
      aria-label={`Pickup number ${number}, ${STATUS_LABEL[status]}`}
      className={cx("ticket-outline text-ink", className)}
    >
      <div className="ticket-notched grid grid-cols-[1fr_auto]">
        <div className={cx("min-w-0 py-4 pr-4 pl-7 transition-colors duration-500", body)}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={cx("text-sm font-semibold", secondary)}>Pickup number</p>
            <StatusChip status={status} />
          </div>
          <p
            className={cx(
              "mt-1 font-display text-ticket font-extrabold tabular-nums sm:text-ticket-lg",
              live ? "text-ink" : "text-muted",
            )}
          >
            {number}
          </p>
          <p className="mt-2 text-base font-semibold text-ink">{ticketMessage(status, number, cancelReason)}</p>
          {pickupTime && live && <p className={cx("mt-1 text-sm", secondary)}>Pickup: {pickupTime}</p>}
          <div className={cx("mt-3 text-sm", secondary)}>
            <p>Order {code}</p>
            <p>{canteenName}</p>
            <p>{pickupCounter}</p>
          </div>
        </div>
        <div
          className={cx(
            "flex w-18 flex-col items-center justify-center border-l-2 border-dashed border-ink/30 pr-3 pl-2 transition-colors duration-500 sm:w-24",
            stub,
          )}
        >
          <span aria-hidden className={cx("flex size-11 items-center justify-center rounded-full", stampClass)}>
            <StampIcon className="size-6" strokeWidth={2.25} />
          </span>
        </div>
      </div>
    </article>
  );
}
