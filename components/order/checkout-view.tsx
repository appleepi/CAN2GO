"use client";
/**
 * /checkout (§5.3, §7 flows 1, 3 and 4): the device cart, re-checked against
 * today's menu, with steppers and notes, an order note, the pickup time
 * (As soon as possible, or a 15-minute slot later today), payment (Pay at the
 * counter, or Charge to my account for an active credit account, with the
 * credit available; greyed out when the total is higher) and the total. **Place order** sends only dish IDs, quantities,
 * notes, the pickup time and the request ID; place_order() decides the rest.
 *
 * The request ID is made once per checkout attempt and kept in
 * sessionStorage, so a double tap, a network retry or a reload sends the same
 * one and gets the same order back (§8.1 step 2). It is replaced after success.
 */
import { CircleAlert, Clock, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { TextArea } from "@/components/ui/text-area";
import type { PlaceOrderResult } from "@/lib/actions/orders";
import { changeNote, changeQty, EMPTY_CART, previewTotal, reconcile, removeLine, type Cart } from "@/lib/cart/cart";
import type { CreditSummary } from "@/lib/credit/types";
import { checkoutCreditChoice, notEnoughCreditText } from "@/lib/credit/words";
import { cx } from "@/lib/cx";
import { describeOpening } from "@/lib/menu/status";
import type { CanteenInfo, CanteenStatus, MenuDish } from "@/lib/menu/types";
import { formatPeso } from "@/lib/money";
import { orderErrorMessage } from "@/lib/orders/errors";
import { ASAP_LABEL } from "@/lib/orders/pickup";
import { checkoutRequestId, resetCheckoutRequestId } from "@/lib/orders/request-id";
import { pickupSlots } from "@/lib/orders/slots";
import { formatTime } from "@/lib/time";
import { ORDER_NOTE_MAX, type PlaceOrderInput } from "@/lib/validation/orders";
import { CartLineItem } from "./cart-view";
import { useCart } from "./cart-context";
import { EmptyOrderArt } from "./empty-order-art";

export type PlaceOrderFn = (input: PlaceOrderInput) => Promise<PlaceOrderResult>;

type Props = {
  /** today's menu, or null when it couldn't be loaded */
  dishes: MenuDish[] | null;
  status: CanteenStatus | null;
  info: Pick<CanteenInfo, "limits" | "ordering">;
  placeOrder: PlaceOrderFn;
  /** the customer's credit account (credit_summary()), or null: no "Charge to my account" */
  credit?: CreditSummary | null;
  /** fixtures only: start with "Later today" chosen, or with an error shown */
  initialPickup?: "asap" | "later";
  initialPayment?: "counter" | "credit";
  initialMessage?: string;
};

export function CheckoutView(props: Props) {
  const [cart, setCart] = useCart();
  return <CheckoutForm {...props} cart={cart} setCart={setCart} />;
}

/** The slots offered now: from the server's "now", moved on by the time the page has been open. */
function useSlots(status: CanteenStatus | null, info: Props["info"]): string[] {
  const make = (elapsedMs: number) =>
    status?.state === "open"
      ? pickupSlots({
          now: new Date(Date.parse(status.now) + elapsedMs),
          closesAt: status.closesAt,
          leadMinutes: info.ordering.leadMinutes,
          slotMinutes: info.ordering.slotMinutes,
        })
      : [];
  const [slots, setSlots] = useState(() => make(0));
  useEffect(() => {
    const openedAt = Date.now();
    const timer = window.setInterval(() => setSlots(make(Date.now() - openedAt)), 30_000);
    return () => window.clearInterval(timer);
    // make() only reads the props below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, info.ordering.leadMinutes, info.ordering.slotMinutes]);
  return slots;
}

export function CheckoutForm({
  dishes,
  status,
  info,
  placeOrder,
  initialPickup = "asap",
  initialMessage,
  credit = null,
  initialPayment = "counter",
  cart,
  setCart,
}: Props & { cart: Cart; setCart: (cart: Cart) => void }) {
  const router = useRouter();
  const noteId = useId();
  const [note, setNote] = useState("");
  const [pickup, setPickup] = useState<"asap" | "later">(initialPickup);
  const slots = useSlots(status, info);
  const [slot, setSlot] = useState<string>(() => (initialPickup === "later" ? slots[1] ?? slots[0] ?? "" : ""));
  const [message, setMessage] = useState<string | null>(initialMessage ?? null);
  const [sending, setSending] = useState(false);
  const [placedCode, setPlacedCode] = useState<string | null>(null);
  const [payment, setPayment] = useState<"counter" | "credit">(initialPayment);
  const sendingRef = useRef(false);

  const lines = useMemo(
    () =>
      dishes
        ? reconcile(cart, dishes, info.limits)
        : cart.lines.map((l) => ({ ...l, state: "ok" as const, currentPrice: l.price, maxQty: info.limits.maxQty })),
    [cart, dishes, info.limits],
  );
  const icons = useMemo(() => new Map((dishes ?? []).map((d) => [d.id, d])), [dishes]);

  if (placedCode) {
    return (
      <Notice tone="success" className="mt-6">
        Order placed. Opening your ticket…
      </Notice>
    );
  }

  if (cart.lines.length === 0) {
    return (
      <div data-testid="checkout-empty" className="mt-6 rounded-xl bg-paper px-5 py-8 text-center shadow-1 ring-1 ring-line">
        {message && (
          <Notice tone="error" className="mb-4 text-left">
            {message}
          </Notice>
        )}
        <EmptyOrderArt />
        <p className="text-lg">Your order is empty.</p>
        <ButtonLink href="/" variant="secondary" className="mt-4">
          Browse the menu
        </ButtonLink>
      </div>
    );
  }

  const blocking = lines.filter((l) => l.state !== "ok");
  const total = previewTotal(lines.filter((l) => l.state === "ok").map((l) => ({ price: l.currentPrice, qty: l.qty })));
  const chosenSlot = pickup === "later" && slots.includes(slot) ? slot : pickup === "later" ? slots[0] ?? "" : "";
  const closedMessage = orderingClosedMessage(status);
  const creditChoice = checkoutCreditChoice(credit, total);
  // a total that grows past the available credit falls back to the counter
  const paymentChosen = payment === "credit" && creditChoice.show && creditChoice.enough ? "credit" : "counter";
  const canPlace = !sending && blocking.length === 0 && !closedMessage && (pickup === "asap" || chosenSlot !== "");

  async function submit() {
    if (sendingRef.current || !canPlace) return;
    sendingRef.current = true;
    setSending(true);
    setMessage(null);
    const requestId = checkoutRequestId();
    let result: PlaceOrderResult;
    try {
      result = await placeOrder({
        lines: cart.lines.map((l) => ({ dishId: l.dishId, qty: l.qty, note: l.note })),
        pickupAt: pickup === "later" ? chosenSlot : null,
        note,
        requestId,
        payment: paymentChosen,
      });
    } catch {
      result = { ok: false, key: "NETWORK", message: "We couldn't reach the canteen. Check your connection, then tap Place order again." };
    }

    if (result.ok) {
      resetCheckoutRequestId();
      setPlacedCode(result.code);
      setCart(EMPTY_CART);
      router.push(`/orders/${result.code}`);
      return; // stay "sending" until the ticket opens
    }

    const failure = result.failure;
    const nameOf = (id: string) => cart.lines.find((l) => l.dishId === id)?.name;
    if (failure?.key === "DISH_UNAVAILABLE" && failure.dishId) {
      setCart(removeLine(cart, failure.dishId));
      router.refresh(); // fresh availability for the other lines
    } else if (failure?.key === "NOT_ENOUGH_SERVINGS" && failure.dishId) {
      const left = failure.servingsLeft ?? 0;
      setCart(left > 0 ? changeQty(cart, failure.dishId, left, left) : removeLine(cart, failure.dishId));
      router.refresh();
    } else if (
      failure?.key === "ORDERING_CLOSED" ||
      failure?.key === "ORDERING_PAUSED" ||
      failure?.key === "INVALID_PICKUP_TIME" ||
      failure?.key === "NOT_ENOUGH_CREDIT" ||
      failure?.key === "CREDIT_NOT_AVAILABLE"
    ) {
      router.refresh(); // the status line and the slots change
    }
    setMessage(failure ? orderErrorMessage(failure, nameOf) : result.message);
    sendingRef.current = false;
    setSending(false);
  }

  return (
    <form
      data-testid="checkout-form"
      className="mt-6 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {message && <Notice tone="error">{message}</Notice>}
      {closedMessage && <Notice tone="info">{closedMessage}</Notice>}
      {!dishes && (
        <Notice tone="info">We couldn&apos;t check today&apos;s menu just now. The canteen checks every dish when you place the order.</Notice>
      )}

      <section aria-labelledby="checkout-dishes" className="rounded-xl bg-paper px-4 shadow-1 ring-1 ring-line">
        <h2 id="checkout-dishes" className="sr-only">
          Your dishes
        </h2>
        <ul data-testid="checkout-lines" className="divide-y divide-line">
          {lines.map((line) => (
            <CartLineItem
              key={line.dishId}
              line={line}
              dish={icons.get(line.dishId) ?? null}
              onQty={(qty) => setCart(changeQty(cart, line.dishId, qty, Math.max(1, line.maxQty)))}
              onNote={(n) => setCart(changeNote(cart, line.dishId, n))}
              onRemove={() => setCart(removeLine(cart, line.dishId))}
            />
          ))}
        </ul>
      </section>
      {blocking.length > 0 && (
        <p role="status" className="flex gap-2 font-medium text-chili">
          <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          {blocking.some((l) => l.state === "too_many")
            ? "Fix the marked dishes to place the order."
            : "Remove the dishes that aren't available to place the order."}
        </p>
      )}

      <div className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
        <TextArea
          id={noteId}
          label="Note for the canteen (optional)"
          hint="For example: “I'll be a few minutes late.”"
          value={note}
          maxLength={ORDER_NOTE_MAX}
          rows={2}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <fieldset className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line" disabled={!!closedMessage}>
        <legend className="sr-only">Pickup time</legend>
        <p aria-hidden className="flex items-center gap-2 text-lg font-semibold">
          <Clock className="size-5 text-muted" />
          Pickup time
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Choice name="pickup" value="asap" checked={pickup === "asap"} onChange={() => setPickup("asap")} title={ASAP_LABEL} hint="We start as soon as the kitchen gets to it." />
          <Choice
            name="pickup"
            value="later"
            checked={pickup === "later"}
            onChange={() => setPickup("later")}
            title="Later today"
            hint={slots.length ? `From ${formatTime(slots[0])} to ${formatTime(slots[slots.length - 1])}` : "No pickup times left today"}
            disabled={slots.length === 0}
          />
        </div>
        {pickup === "later" && slots.length > 0 && (
          <div className="mt-3">
            <label htmlFor="pickup-slot" className="block text-sm font-semibold">
              Pick up at
            </label>
            <select
              id="pickup-slot"
              data-testid="pickup-slot"
              value={chosenSlot}
              onChange={(e) => setSlot(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base ring-1 ring-line-strong ring-inset sm:w-60"
            >
              {slots.map((s) => (
                <option key={s} value={s}>
                  {formatTime(s)}
                </option>
              ))}
            </select>
          </div>
        )}
      </fieldset>

      <fieldset className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
        <legend className="sr-only">Payment</legend>
        <p aria-hidden className="flex items-center gap-2 text-lg font-semibold">
          <Wallet className="size-5 text-muted" />
          Payment
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Choice
            name="payment"
            value="counter"
            checked={paymentChosen === "counter"}
            onChange={() => setPayment("counter")}
            title="Pay at the counter"
            hint="Cash, GCash or Maya when you pick up your order."
          />
          {creditChoice.show && credit && (
            <Choice
              name="payment"
              value="credit"
              checked={paymentChosen === "credit"}
              onChange={() => setPayment("credit")}
              title="Charge to my account"
              hint={
                creditChoice.enough
                  ? `${formatPeso(credit.available)} available on your account.`
                  : `${notEnoughCreditText(credit.available)}, less than the total.`
              }
              disabled={!creditChoice.enough}
              testId="pay-credit"
            />
          )}
        </div>
      </fieldset>

      <div className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-lg font-semibold">Total</span>
          <span data-testid="checkout-total" className="text-2xl font-semibold tabular-nums">
            {formatPeso(total)}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted">The canteen confirms prices and availability when you place the order.</p>
        <Button type="submit" size="lg" className="mt-4 w-full" disabled={!canPlace} aria-disabled={!canPlace} data-testid="place-order">
          {sending ? "Placing order…" : "Place order"}
        </Button>
      </div>
    </form>
  );
}

/** Why the order can't be placed right now (closed or paused), or null when it can. */
export function orderingClosedMessage(status: CanteenStatus | null): string | null {
  if (!status || status.state === "open") return null;
  if (status.state === "paused") {
    return status.message ? `Online ordering is paused: ${status.message}` : "Online ordering is paused. Try again in a little while.";
  }
  return status.opensAt
    ? `The canteen is closed. Online ordering opens ${describeOpening(status.opensAt, status.now)}.`
    : "The canteen is closed, so it isn't taking online orders right now.";
}

type ChoiceProps = {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  hint: string;
  disabled?: boolean;
  testId?: string;
};

/** A radio as a card: the whole card is the tap target (≥ 44 px). */
function Choice({ name, value, checked, onChange, title, hint, disabled = false, testId }: ChoiceProps) {
  return (
    <label
      data-testid={testId}
      className={cx(
        "flex min-h-14 cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 ring-1 ring-inset",
        checked ? "bg-paper ring-2 ring-ink" : "ring-line-strong hover:bg-canvas",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} className="mt-1 size-5 accent-ink" />
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
    </label>
  );
}
