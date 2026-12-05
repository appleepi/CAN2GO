"use client";
/**
 * /cart (§5.3): the device cart, re-checked against the current menu. Sold-out
 * dishes and dishes no longer on the menu are marked and must be removed
 * before checkout; the price shown is the menu's price now. The total is a
 * PREVIEW: the server decides prices, availability and the total when the
 * order is placed (§8.1, Phase 3).
 *
 * Checkout needs an account: signed-out customers go to sign in first and
 * come back to /checkout.
 */
import { CircleAlert, Trash2 } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { DishGlyph } from "@/components/menu/dish-glyph";
import { QtyStepper } from "@/components/order/qty-stepper";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { CHECKOUT_PATH, SIGN_IN_FOR_CHECKOUT } from "@/lib/cart/paths";
import { changeNote, changeQty, NOTE_MAX, previewTotal, reconcile, removeLine, type Cart, type CheckedLine } from "@/lib/cart/cart";
import { cx } from "@/lib/cx";
import type { CartLimits, MenuDish } from "@/lib/menu/types";
import { formatPeso } from "@/lib/money";
import { useCart } from "./cart-context";
import { EmptyOrderArt } from "./empty-order-art";

type Props = {
  /** today's menu, or null when it couldn't be loaded (the lines can't be re-checked) */
  dishes: MenuDish[] | null;
  limits: CartLimits;
  signedIn: boolean;
};

export function CartView(props: Props) {
  const [cart, setCart] = useCart();
  return <CartContents {...props} cart={cart} setCart={setCart} />;
}

/** The cart page's body for a given cart (separate from the device store, so it can be tested). */
export function CartContents({ dishes, limits, signedIn, cart, setCart }: Props & { cart: Cart; setCart: (cart: Cart) => void }) {
  if (cart.lines.length === 0) {
    return (
      <div data-testid="cart-empty" className="mt-6 rounded-xl bg-paper px-5 py-8 text-center shadow-1 ring-1 ring-line">
        <EmptyOrderArt />
        <p className="text-lg">Your order is empty.</p>
        <ButtonLink href="/" variant="secondary" className="mt-4">
          Browse the menu
        </ButtonLink>
      </div>
    );
  }

  const lines: CheckedLine[] = dishes
    ? reconcile(cart, dishes, limits)
    : cart.lines.map((l) => ({ ...l, state: "ok", currentPrice: l.price, maxQty: limits.maxQty }));
  const icons = new Map((dishes ?? []).map((d) => [d.id, d]));
  const blocking = lines.filter((l) => l.state !== "ok");
  const orderable = lines.filter((l) => l.state === "ok");
  const total = previewTotal(orderable.map((l) => ({ price: l.currentPrice, qty: l.qty })));

  return (
    <div className="mt-6">
      {!dishes && (
        <Notice tone="info" className="mb-4">
          We couldn&apos;t check today&apos;s menu just now, so availability and prices are from when you added each dish.
        </Notice>
      )}

      <ul data-testid="cart-lines" className="divide-y divide-line rounded-xl bg-paper px-4 shadow-1 ring-1 ring-line">
        {lines.map((line) => (
          <CartLineItem
            key={line.dishId}
            line={line}
            dish={icons.get(line.dishId) ?? null}
            onQty={(qty) => setCart(changeQty(cart, line.dishId, qty, Math.max(1, line.maxQty)))}
            onNote={(note) => setCart(changeNote(cart, line.dishId, note))}
            onRemove={() => setCart(removeLine(cart, line.dishId))}
          />
        ))}
      </ul>

      <div className="mt-5 rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-lg font-semibold">Estimated total</span>
          <span data-testid="cart-total" className="text-xl font-semibold tabular-nums">
            {formatPeso(total)}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted">The canteen confirms prices and availability when you place the order.</p>

        {blocking.length > 0 && (
          <p role="status" className="mt-4 flex gap-2 font-medium text-chili">
            <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
            {blocking.some((l) => l.state === "too_many")
              ? "Fix the marked dishes to check out."
              : "Remove the dishes that aren't available to check out."}
          </p>
        )}

        <div className="mt-4">
          {blocking.length > 0 ? (
            <Button size="lg" className="w-full" disabled>
              Check out
            </Button>
          ) : (
            <ButtonLink href={signedIn ? CHECKOUT_PATH : SIGN_IN_FOR_CHECKOUT} size="lg" className="w-full" data-testid="checkout">
              {signedIn ? "Check out" : "Sign in to check out"}
            </ButtonLink>
          )}
        </div>
        <Link href="/" className="mt-3 flex min-h-11 items-center justify-center font-semibold text-red-deep underline-offset-4 hover:underline">
          Add more dishes
        </Link>
      </div>
    </div>
  );
}

type LineProps = {
  line: CheckedLine;
  dish: MenuDish | null;
  onQty: (qty: number) => void;
  onNote: (note: string) => void;
  onRemove: () => void;
};

export function CartLineItem({ line, dish, onQty, onNote, onRemove }: LineProps) {
  const noteId = useId();
  const unavailable = line.state === "sold_out" || line.state === "gone";
  const priceChanged = !unavailable && line.currentPrice !== line.price;
  return (
    <li data-testid="cart-line" data-state={line.state} className="py-4">
      <div className="flex items-start gap-3">
        <DishGlyph icon={dish?.categoryIcon ?? "general"} src={dish?.thumbUrl} muted={unavailable} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className={cx("font-semibold", unavailable && "text-muted line-through decoration-1")}>{line.name}</p>
            <p className={cx("shrink-0 font-semibold tabular-nums", unavailable && "text-muted")}>
              {formatPeso(previewTotal([{ price: line.currentPrice, qty: line.qty }]))}
            </p>
          </div>
          <p className="text-sm text-muted tabular-nums">
            {formatPeso(line.currentPrice)} each
            {priceChanged && <> (was {formatPeso(line.price)})</>}
          </p>
          {line.state === "sold_out" && <StateNote>Sold out. Remove it to check out.</StateNote>}
          {line.state === "gone" && <StateNote>No longer on the menu. Remove it to check out.</StateNote>}
          {line.state === "too_many" && (
            <StateNote>
              Only {line.maxQty} left. Lower the quantity to {line.maxQty} or fewer.
            </StateNote>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 sm:pl-14">
        {unavailable ? (
          <span />
        ) : (
          <QtyStepper value={line.qty} max={Math.max(line.maxQty, 1)} onChange={onQty} label={`Quantity of ${line.name}`} />
        )}
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 font-semibold text-chili hover:bg-chili-tint"
        >
          <Trash2 aria-hidden className="size-4" />
          Remove
          <span className="sr-only"> {line.name}</span>
        </button>
      </div>

      {!unavailable && (
        <div className="mt-2 sm:pl-14">
          <label htmlFor={noteId} className="sr-only">
            Note for {line.name}
          </label>
          <input
            id={noteId}
            value={line.note}
            maxLength={NOTE_MAX}
            onChange={(e) => onNote(e.target.value)}
            placeholder="Note for the kitchen (optional)"
            className="block min-h-11 w-full rounded-lg bg-paper px-3 text-base ring-1 ring-line-strong ring-inset placeholder:text-muted"
          />
        </div>
      )}
    </li>
  );
}

function StateNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-chili">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
