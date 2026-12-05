import { describe, expect, it } from "vitest";
import { isStaleError, orderErrorMessage, parseOrderError, staffErrorMessage } from "./errors";

const FLAN = "00000000-0000-4000-8000-000000002028";
const names = (id: string) => (id === FLAN ? "Leche flan" : undefined);
const msg = (message: string, code = "P0001") => orderErrorMessage(parseOrderError({ message, code }), names);

describe("order errors (§5.3 messages from place_order's stable keys)", () => {
  it("names the dish that just sold out", () => {
    expect(parseOrderError({ message: `DISH_UNAVAILABLE:${FLAN.toUpperCase()}` })).toMatchObject({ key: "DISH_UNAVAILABLE", dishId: FLAN });
    expect(msg(`DISH_UNAVAILABLE:${FLAN}`)).toBe("Leche flan just sold out. We took it out of your order.");
    expect(msg("DISH_UNAVAILABLE:00000000-0000-4000-8000-000000009999")).toBe("One of the dishes just sold out. We took it out of your order.");
  });

  it("says how many servings are left", () => {
    expect(parseOrderError({ message: `NOT_ENOUGH_SERVINGS:${FLAN}:2` })).toMatchObject({ dishId: FLAN, servingsLeft: 2 });
    expect(msg(`NOT_ENOUGH_SERVINGS:${FLAN}:2`)).toBe("Only 2 Leche flan left. We changed your order to 2.");
  });

  it("uses the limits from the key", () => {
    expect(msg("TOO_MANY_ACTIVE_ORDERS:3")).toBe("You already have 3 orders in progress. Pick one up first.");
    expect(msg("TOO_MANY_LINES:15", "22023")).toBe("An order can have up to 15 different dishes. Remove one to place the order.");
    expect(msg("INVALID_QUANTITY:10", "22023")).toBe("You can order 1 to 10 of each dish.");
  });

  it.each([
    ["ORDERING_CLOSED", "The canteen is closed, so it isn't taking online orders right now."],
    ["ORDERING_PAUSED", "Online ordering is paused right now. Try again in a little while."],
    ["INVALID_PICKUP_TIME", "That pickup time isn't available any more. Pick another time."],
    ["EMPTY_ORDER", "Your order is empty. Add a dish first."],
    ["ORDER_NOT_CANCELLABLE", "The kitchen has already started this order, so it can't be cancelled here. Please ask at the counter."],
  ])("%s", (key, text) => {
    expect(msg(key)).toBe(text);
  });

  it("never shows a raw database error", () => {
    expect(msg('duplicate key value violates unique constraint "orders_request_uq"', "23505")).toBe("Something went wrong. Please try again.");
    expect(orderErrorMessage(parseOrderError(null))).toBe("Something went wrong. Please try again.");
  });
});

describe("staff errors (Phase 4: the board, the order page, payments)", () => {
  it("words a stale status for the board and for the order page (§5.5)", () => {
    const stale = { code: "P0001", message: "STALE_STATUS:processing" };
    expect(staffErrorMessage(stale)).toBe("This order was updated. The board has been refreshed.");
    expect(staffErrorMessage(stale, "page")).toBe("This order was updated. The page has been refreshed.");
    expect(isStaleError(stale)).toBe(true);
    expect(isStaleError({ message: "ALREADY_SETTLED" })).toBe(true);
    expect(isStaleError({ message: "REFERENCE_REQUIRED" })).toBe(false);
  });

  it("maps the payment and cancel keys, with the total from SQL", () => {
    expect(staffErrorMessage({ code: "22023", message: "AMOUNT_NOT_TOTAL:110.00" })).toBe("The amount must be the order total, ₱110.00.");
    expect(staffErrorMessage({ message: "AMOUNT_NOT_TOTAL:junk" })).toBe("The amount must be the order total.");
    expect(staffErrorMessage({ message: "NOT_SETTLED" })).toBe("Record the payment first: an order is handed over only when it is paid.");
    expect(staffErrorMessage({ message: "ORDER_SETTLED" })).toMatch(/paid, so it can't be cancelled/);
    expect(staffErrorMessage({ code: "42501", message: "STAFF_ONLY" })).toBe("Sign in with a staff account to do that.");
    expect(staffErrorMessage({ code: "XX000", message: "raw database text" })).toBe("Something went wrong. Please try again.");
  });

  it("tells a customer why a paid order can't be cancelled online", () => {
    expect(orderErrorMessage({ key: "ORDER_SETTLED" })).toBe("This order is already paid, so it can't be cancelled here. Please ask at the counter.");
  });
});

describe("credit errors (Phase 5)", () => {
  it("§8.3 row 9: NOT_ENOUGH_CREDIT:<available> -> 'Only ₱120.00 available on your account'", () => {
    const failure = parseOrderError({ message: "NOT_ENOUGH_CREDIT:120.00" });
    expect(failure).toMatchObject({ key: "NOT_ENOUGH_CREDIT", available: "120.00" });
    expect(orderErrorMessage(failure)).toBe("Only ₱120.00 available on your account. Choose Pay at the counter, or remove something.");
    expect(orderErrorMessage({ key: "CREDIT_NOT_AVAILABLE" })).toBe("Your account can't be charged right now. Choose Pay at the counter.");
  });
  it("staff messages name the amount", () => {
    expect(staffErrorMessage({ message: "NOT_ENOUGH_CREDIT:20.00" })).toBe("Only ₱20.00 is available on this customer's account.");
    expect(staffErrorMessage({ message: "CREDIT_PAYMENT_TOO_LARGE:210.00" })).toBe("That's more than the balance of ₱210.00.");
    expect(staffErrorMessage({ message: "CREDIT_BALANCE_NOT_ZERO:50.00" })).toBe("This customer still owes ₱50.00. The balance must be ₱0.00 first.");
    expect(staffErrorMessage({ message: "ACCOUNT_SUSPENDED" })).toBe("This customer's credit account is suspended, so it can't be charged.");
    expect(staffErrorMessage({ code: "42501", message: "VOID_NOT_YOURS" })).toBe("You can void only entries you recorded. Ask the owner (admin).");
    expect(staffErrorMessage({ message: "VOID_TOO_LATE" })).toBe("Staff can void their own entries on the same day only. Ask the owner (admin).");
  });
  it("an already-voided entry refreshes the page", () => {
    expect(isStaleError({ message: "ALREADY_VOIDED" })).toBe(true);
  });
});
