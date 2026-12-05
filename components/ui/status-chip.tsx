/**
 * Order status chip: an icon and a word, never colour alone (§11).
 * Colour pairs are the ones in the §11 table (lib/design/tokens.ts).
 */
import { Bell, Check, Clock, Flame, X, type LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { STATUS_LABEL, type OrderStatus } from "@/lib/orders/status";

export const STATUS_STYLE: Record<OrderStatus, { icon: LucideIcon; className: string }> = {
  pending: { icon: Clock, className: "bg-amber-tint text-amber" },
  processing: { icon: Flame, className: "bg-achuete-tint text-achuete" },
  ready: { icon: Bell, className: "bg-leaf-tint text-leaf" },
  completed: { icon: Check, className: "bg-muted-tint text-muted" },
  cancelled: { icon: X, className: "bg-chili-tint text-chili" },
};

export function StatusChip({ status, className }: { status: OrderStatus; className?: string }) {
  const { icon: Icon, className: colours } = STATUS_STYLE[status];
  return (
    <span
      data-testid="status-chip"
      data-status={status}
      className={cx(
        "inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold whitespace-nowrap",
        colours,
        className,
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" strokeWidth={2.25} />
      {STATUS_LABEL[status]}
    </span>
  );
}
