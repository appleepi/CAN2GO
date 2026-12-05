/**
 * The status steps on the order page (§5.4): Placed → Preparing → Ready for
 * pickup → Picked up, each with its time. A cancelled order shows the steps
 * it reached and then the cancellation with the reason. Icon + word, never
 * colour alone (§11).
 */
import { Check, Circle, X } from "lucide-react";
import { cx } from "@/lib/cx";
import { CANCEL_REASON_LABEL } from "@/lib/orders/status";
import type { MyOrder } from "@/lib/orders/types";
import { formatTime } from "@/lib/time";

type Step = { label: string; at: string | null };

export function orderSteps(order: Pick<MyOrder, "placedAt" | "acceptedAt" | "readyAt" | "completedAt">): Step[] {
  return [
    { label: "Placed", at: order.placedAt },
    { label: "Preparing", at: order.acceptedAt },
    { label: "Ready for pickup", at: order.readyAt },
    { label: "Picked up", at: order.completedAt },
  ];
}

/** "Sold out", or the staff's note for "Other". */
export function cancelReasonText(order: Pick<MyOrder, "cancelReason" | "cancelNote">): string | null {
  if (!order.cancelReason) return null;
  if (order.cancelReason === "other") return order.cancelNote?.trim() || CANCEL_REASON_LABEL.other;
  return CANCEL_REASON_LABEL[order.cancelReason];
}

export function OrderSteps({ order }: { order: MyOrder }) {
  const cancelled = order.status === "cancelled";
  const steps = orderSteps(order).filter((s) => !cancelled || s.at);
  // the next step to happen (live orders only)
  const nextIndex = cancelled ? -1 : steps.findIndex((s) => !s.at);
  return (
    <ol data-testid="order-steps" className="space-y-1">
      {steps.map((s, i) => {
        const done = !!s.at;
        return (
          <li key={s.label} data-done={done} className="flex min-h-10 items-center gap-3">
            <span
              aria-hidden
              className={cx(
                "flex size-7 shrink-0 items-center justify-center rounded-full",
                done ? "bg-leaf text-white" : i === nextIndex ? "ring-2 ring-leaf text-leaf" : "ring-1 ring-line-strong text-line-strong",
              )}
            >
              {done ? <Check className="size-4" strokeWidth={3} /> : <Circle className="size-2.5 fill-current" />}
            </span>
            <span className={cx("flex-1", done ? "font-semibold" : "text-muted")}>
              {s.label}
              {!done && <span className="sr-only"> (not yet)</span>}
            </span>
            {s.at && <span className="text-muted tabular-nums">{formatTime(s.at)}</span>}
          </li>
        );
      })}
      {cancelled && (
        <li className="flex min-h-10 items-start gap-3 pt-1">
          <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-chili text-white">
            <X className="size-4" strokeWidth={3} />
          </span>
          <span className="flex-1">
            <span className="block font-semibold text-chili">Cancelled</span>
            {cancelReasonText(order) && <span className="block text-sm text-muted">Reason: {cancelReasonText(order)}</span>}
          </span>
          {order.cancelledAt && <span className="pt-0.5 text-muted tabular-nums">{formatTime(order.cancelledAt)}</span>}
        </li>
      )}
    </ol>
  );
}
