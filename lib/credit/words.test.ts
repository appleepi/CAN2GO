/** Credit words and the checkout's credit choice (§5.3, §5.7, §8.3 rows 9 and 14). */
import { describe, expect, it } from "vitest";
import type { CreditSummary } from "./types";
import { balanceEffect, checkoutCreditChoice, creditStatusText, entryTitle, groupTotals, notEnoughCreditText } from "./words";

const ACTIVE: CreditSummary = { customerId: "c", hasAccount: true, limit: "500.00", status: "active", balance: "300.00", reserved: "80.00", available: "120.00" };

describe("checkoutCreditChoice (§5.3: shown only for an active account; disabled when the total is higher)", () => {
  it("shows the choice and enables it when the available credit covers the total", () => {
    expect(checkoutCreditChoice(ACTIVE, "110.00")).toEqual({ show: true, enough: true });
    expect(checkoutCreditChoice(ACTIVE, "120.00")).toEqual({ show: true, enough: true });
  });
  it("§8.3 row 9: a ₱130 order with ₱120 available is shown but disabled", () => {
    expect(checkoutCreditChoice(ACTIVE, "130.00")).toEqual({ show: true, enough: false });
  });
  it("§8.3 row 14: hidden for a suspended account, no account, or a ₱0 limit (no credit, §5.9)", () => {
    expect(checkoutCreditChoice({ ...ACTIVE, status: "suspended", available: "0.00" }, "10.00").show).toBe(false);
    expect(checkoutCreditChoice(null, "10.00").show).toBe(false);
    expect(checkoutCreditChoice({ ...ACTIVE, hasAccount: false, status: null, limit: "0.00" }, "10.00").show).toBe(false);
    expect(checkoutCreditChoice({ ...ACTIVE, limit: "0.00", available: "0.00" }, "10.00").show).toBe(false);
  });
});

describe("credit words", () => {
  it("words the refusal as §8.3 row 9 does", () => {
    expect(notEnoughCreditText("120.00")).toBe("Only ₱120.00 available on your account");
  });
  it("names the status", () => {
    expect(creditStatusText(ACTIVE)).toBe("Active");
    expect(creditStatusText({ hasAccount: true, status: "suspended" })).toBe("Suspended");
    expect(creditStatusText({ hasAccount: false, status: null })).toBe("No credit account");
  });
  it("shows how each entry moves the balance", () => {
    expect(balanceEffect({ kind: "credit_charge", amount: "110.00" })).toBe("+₱110.00");
    expect(balanceEffect({ kind: "credit_payment", amount: "200.00" })).toBe("−₱200.00");
    expect(balanceEffect({ kind: "credit_adjustment", amount: "-10.00" })).toBe("−₱10.00");
    expect(balanceEffect({ kind: "credit_adjustment", amount: "12.50" })).toBe("+₱12.50");
  });
  it("titles entries", () => {
    expect(entryTitle({ kind: "credit_charge", method: "credit", pickupNo: 47 })).toBe("Charged to account, order #047");
    expect(entryTitle({ kind: "credit_payment", method: "gcash", pickupNo: null })).toBe("Credit payment, GCash");
    expect(entryTitle({ kind: "credit_adjustment", method: "adjustment", pickupNo: null })).toBe("Adjustment");
    expect(entryTitle({ kind: "order_payment", method: "cash", pickupNo: 5 })).toBe("Order payment, Cash, order #005");
  });
  it("groups SQL's totals by kind, methods in counter order, without adding anything up", () => {
    const groups = groupTotals([
      { kind: "order_payment", method: "gcash", entries: 1, total: "105.00" },
      { kind: "credit_charge", method: "credit", entries: 2, total: "165.00" },
      { kind: "order_payment", method: "cash", entries: 2, total: "210.00" },
    ]);
    expect(groups).toEqual([
      { title: "Order payments", rows: [{ label: "Cash", entries: 2, total: "210.00" }, { label: "GCash", entries: 1, total: "105.00" }] },
      { title: "Charged to accounts", rows: [{ label: "On accounts", entries: 2, total: "165.00" }] },
    ]);
  });
});
