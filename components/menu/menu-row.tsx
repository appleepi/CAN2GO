"use client";
/**
 * One dish on the menu board (§5.2, §11 "a menu board, not a photo grid"):
 * the thumbnail or category glyph, name, optional description, availability,
 * the price right-aligned in tabular figures and a "+" to open the dish
 * sheet. The whole row is one button (a big tap target).
 *
 * Sold-out dishes stay in the list, greyed, without the "+": they open the
 * sheet only to read the description; it has no "Add to order" (BR-1).
 */
import { Plus } from "lucide-react";
import { cx } from "@/lib/cx";
import type { MenuDish } from "@/lib/menu/types";
import { formatPeso } from "@/lib/money";
import { AvailabilityLabel } from "./availability-label";
import { DishGlyph } from "./dish-glyph";

export type MenuRowDish = Pick<
  MenuDish,
  "id" | "name" | "description" | "price" | "availability" | "servingsLeft" | "thumbUrl" | "categoryIcon"
>;

type Props = {
  dish: MenuRowDish;
  /** how many of this dish are in the cart already (shown on the row) */
  inCart?: number;
  onSelect?: (id: string) => void;
};

export function MenuRow({ dish, inCart = 0, onSelect }: Props) {
  const soldOut = dish.availability === "sold_out";
  return (
    <li data-testid="menu-row" data-availability={dish.availability} className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={() => onSelect?.(dish.id)}
        aria-haspopup="dialog"
        className="flex min-h-16 w-full items-center gap-3 py-3.5 text-left hover:bg-canvas/60"
      >
        {/* A photo when there is one. Without one the row is text only, like a
            printed menu: the category glyph is on the section heading, not
            repeated on every row (D-106). */}
        {dish.thumbUrl && <DishGlyph icon={dish.categoryIcon} src={dish.thumbUrl} muted={soldOut} />}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-baseline">
            <span className={cx("font-semibold", soldOut ? "text-muted" : "text-ink")}>{dish.name}</span>
            <span aria-hidden className="menu-leader" />
            <span className={cx("shrink-0 text-right font-semibold tabular-nums", soldOut ? "text-muted" : "text-ink")}>
              {formatPeso(dish.price)}
            </span>
          </span>
          {dish.description && <span className="mt-0.5 line-clamp-2 text-sm text-muted">{dish.description}</span>}
          <AvailabilityLabel availability={dish.availability} servingsLeft={dish.servingsLeft} />
          {inCart > 0 && <span className="mt-1 text-sm font-semibold text-leaf">{inCart} in your order</span>}
        </span>
        {soldOut ? (
          <span aria-hidden className="size-8 shrink-0" />
        ) : (
          <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-white shadow-1">
            <Plus className="size-4" strokeWidth={2.75} />
          </span>
        )}
      </button>
    </li>
  );
}
