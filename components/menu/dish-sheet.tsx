"use client";
/**
 * The dish sheet (§5.2): opens when a dish on the menu is tapped. Photo or
 * glyph, description, a quantity stepper, a note (up to 100 characters) and
 * **Add to order**. A native <dialog> opened with showModal(), so focus stays
 * inside, Escape closes it and the page behind is inert. A bottom sheet on
 * phones, a centred dialog on wider screens.
 *
 * Sold-out dishes show "Sold out today" and no add button (BR-1). The cart's
 * total is a preview; the server decides prices at checkout (§8.1).
 */
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { QtyStepper } from "@/components/order/qty-stepper";
import { cartErrorMessage, maxQtyFor, NOTE_MAX, previewTotal, removeLine, setLine, type Cart } from "@/lib/cart/cart";
import type { CartLimits, MenuDish } from "@/lib/menu/types";
import { formatPeso } from "@/lib/money";
import { AvailabilityLabel } from "./availability-label";
import { DishGlyph } from "./dish-glyph";

type Props = {
  dish: MenuDish;
  cart: Cart;
  limits: CartLimits;
  onCartChange: (cart: Cart) => void;
  /** called after the dialog has closed (Escape, the close button, the backdrop or after adding) */
  onClose: (message?: string) => void;
};

export function DishSheet({ dish, cart, limits, onCartChange, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const noteId = useId();
  const existing = cart.lines.find((l) => l.dishId === dish.id);
  const soldOut = dish.availability === "sold_out";
  const max = maxQtyFor(dish, limits);
  const [qty, setQty] = useState(() => Math.min(Math.max(existing?.qty ?? 1, 1), Math.max(max, 1)));
  const [note, setNote] = useState(existing?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const closeMessage = useRef<string | undefined>(undefined);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // start on the panel itself, so screen readers read the dish and no button looks pressed
    panel.current?.focus();
  }, []);

  function close(message?: string) {
    closeMessage.current = message;
    ref.current?.close();
  }

  function add() {
    const result = setLine(cart, dish, qty, note, limits);
    if (!result.ok) {
      setError(cartErrorMessage(result.error, dish.name, max, limits));
      return;
    }
    onCartChange(result.cart);
    close(existing ? `Updated ${dish.name} in your order.` : `Added ${dish.name} to your order.`);
  }

  function remove() {
    onCartChange(removeLine(cart, dish.id));
    close(`Removed ${dish.name} from your order.`);
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid="dish-sheet"
      onClose={() => onClose(closeMessage.current)}
      onClick={(e) => {
        // a click on the backdrop (the dialog element itself, outside the panel) closes it
        if (e.target === e.currentTarget) close();
      }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-paper p-0 text-ink shadow-4 backdrop:bg-ink/50 sm:m-auto sm:max-w-md sm:rounded-2xl"
    >
      <div ref={panel} tabIndex={-1} className="relative p-4 pb-5 outline-none sm:p-5">
        <button
          type="button"
          onClick={() => close()}
          aria-label="Close"
          className="absolute top-3 right-3 z-10 flex size-11 items-center justify-center rounded-full bg-paper/90 text-ink ring-1 ring-line hover:bg-canvas"
        >
          <X aria-hidden className="size-5" />
        </button>

        <DishGlyph icon={dish.categoryIcon} src={dish.photoUrl} size="sheet" muted={soldOut} />

        <div className="mt-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="font-display text-2xl font-extrabold">
            {dish.name}
          </h2>
          <p className="shrink-0 pt-0.5 text-lg font-semibold tabular-nums">{formatPeso(dish.price)}</p>
        </div>
        <AvailabilityLabel availability={dish.availability} servingsLeft={dish.servingsLeft} />
        {dish.description && <p className="mt-2 text-muted">{dish.description}</p>}

        {soldOut ? (
          <div className="mt-5">
            <p className="font-semibold">Sold out today. Check the menu again later.</p>
            <Button variant="secondary" className="mt-4 w-full" onClick={() => close()}>
              Back to the menu
            </Button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <span className="font-semibold">Quantity</span>
              <QtyStepper value={qty} max={max} onChange={(v) => { setQty(v); setError(null); }} label={`Quantity of ${dish.name}`} />
            </div>

            <div>
              <label htmlFor={noteId} className="block text-sm font-semibold">
                Note for the kitchen (optional)
              </label>
              <textarea
                id={noteId}
                value={note}
                maxLength={NOTE_MAX}
                rows={2}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. no onions, sauce on the side"
                className="mt-1.5 block w-full rounded-lg bg-paper px-3 py-2.5 text-base ring-1 ring-line-strong ring-inset placeholder:text-muted"
              />
              <p className="mt-1 text-right text-sm text-muted tabular-nums">
                {note.length}/{NOTE_MAX}
              </p>
            </div>

            {error && (
              <p role="alert" className="font-medium text-chili">
                {error}
              </p>
            )}

            <Button size="lg" className="w-full" onClick={add}>
              <span className="flex-1 text-left">{existing ? "Update order" : "Add to order"}</span>
              <span className="tabular-nums">{formatPeso(previewTotal([{ price: dish.price, qty }]))}</span>
            </Button>
            {existing && (
              <Button variant="ghost" className="w-full text-chili hover:bg-chili-tint" onClick={remove}>
                Remove from order
              </Button>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
