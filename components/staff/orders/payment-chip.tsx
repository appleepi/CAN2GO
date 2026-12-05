/** The payment chip on staff cards and lists (§5.5): an icon and words, never colour alone (§11). */
import { CircleCheck, CreditCard, Wallet, type LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { staffPaymentChip, type PaymentChip } from "@/lib/orders/payment";
import type { PaymentPreference, PaymentState } from "@/lib/orders/types";

const TONE: Record<PaymentChip["tone"], { icon: LucideIcon; className: string }> = {
  unpaid: { icon: Wallet, className: "bg-paper text-ink ring-1 ring-inset ring-line-strong" },
  paid: { icon: CircleCheck, className: "bg-leaf-tint text-leaf" },
  credit: { icon: CreditCard, className: "bg-canvas text-ink ring-1 ring-inset ring-line" },
};

export function PaymentChipView({ payment, preference, className }: { payment: PaymentState; preference: PaymentPreference; className?: string }) {
  const chip = staffPaymentChip(payment, preference);
  const { icon: Icon, className: colours } = TONE[chip.tone];
  return (
    <span
      data-testid="payment-chip"
      data-tone={chip.tone}
      className={cx("inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold whitespace-nowrap", colours, className)}
    >
      <Icon aria-hidden className="size-4 shrink-0" strokeWidth={2.25} />
      {chip.label}
    </span>
  );
}
