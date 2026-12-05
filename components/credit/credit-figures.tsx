/**
 * A credit account's figures (§5.7, §8.3), the same component on the staff
 * customer page and on /account, fed by the same credit_summary() row, so
 * both always show the same balance. Staff also see what is reserved by
 * orders in progress. Every amount comes from SQL; this only formats.
 */
import { CreditCard } from "lucide-react";
import type { CreditSummary } from "@/lib/credit/types";
import { creditStatusText } from "@/lib/credit/words";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";

type Props = { summary: CreditSummary; audience: "staff" | "customer"; className?: string };

export function CreditFigures({ summary: s, audience, className }: Props) {
  const status = creditStatusText(s);
  const figures: { id: string; label: string; value: string; big?: boolean }[] = [
    { id: "balance", label: audience === "customer" ? "You owe" : "Balance", value: s.balance, big: true },
    { id: "available", label: "Available", value: s.available, big: true },
    { id: "limit", label: "Limit", value: s.limit },
  ];
  if (audience === "staff") figures.push({ id: "reserved", label: "Reserved by orders in progress", value: s.reserved });

  return (
    <div className={className}>
      <p className="flex items-center gap-2">
        <CreditCard aria-hidden className="size-5 text-muted" />
        <span className="font-semibold">Status:</span>
        <span
          data-testid="credit-status"
          className={cx(
            "rounded-full px-2.5 py-0.5 text-sm font-semibold",
            s.status === "active" ? "bg-leaf-tint text-leaf" : s.status === "suspended" ? "bg-chili-tint text-chili" : "bg-muted-tint text-muted",
          )}
        >
          {status}
        </span>
      </p>
      {s.status === "suspended" && (
        <p className="mt-2 text-sm text-muted">
          {audience === "customer"
            ? "Your account can't be charged right now. Pay at the counter, or ask the canteen owner."
            : "The account can't be charged. Payments toward the balance are still taken."}
        </p>
      )}
      <dl className={cx("mt-3 grid grid-cols-2 gap-3", figures.length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
        {figures.map((f) => (
          <div key={f.id} className={cx("rounded-xl bg-canvas px-3 py-2.5", f.id === "reserved" && "col-span-2 sm:col-span-1")}>
            <dt className="text-sm text-muted">{f.label}</dt>
            <dd
              data-testid={`credit-${f.id}`}
              className={cx("tabular-nums", f.big ? "font-display text-[length:clamp(1.375rem,7vw,1.75rem)] leading-tight font-extrabold sm:text-3xl" : "mt-1 text-lg font-semibold")}
            >
              {formatPeso(f.value)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
