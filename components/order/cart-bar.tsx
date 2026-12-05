/**
 * The sticky bottom bar on the menu (§11 "one thumb"): how many items are in
 * the order and the total. The total is the cart's estimate; the real total is
 * computed in SQL when the order is placed (§8.1).
 */
import Link from "next/link";
import { formatPeso } from "@/lib/money";

export function CartBar({ count, total, href = "/cart" }: { count: number; total: string; href?: string }) {
  return (
    <div data-testid="cart-bar" className="border-t border-line bg-paper px-4 py-3 shadow-up">
      <Link
        href={href}
        className="mx-auto flex min-h-12 max-w-3xl items-center justify-between gap-4 rounded-lg bg-red-deep px-4 text-lg font-semibold text-white shadow-press transition-[background-color,box-shadow,transform] hover:bg-red-deeper active:shadow-none motion-safe:active:translate-y-px"
      >
        <span>View order ({count})</span>
        <span className="tabular-nums">{formatPeso(total)}</span>
      </Link>
    </div>
  );
}
