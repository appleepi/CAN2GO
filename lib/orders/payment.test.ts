import { describe, expect, it } from "vitest";
import { changePreview, customerPaymentText, fromCentavos, needsReference, staffPaymentChip, toCentavos } from "./payment";

describe("payment words (§5.4, §5.5, §8.3)", () => {
  it("tells the customer how the order was paid", () => {
    expect(customerPaymentText({ status: "unpaid", method: null }, "processing")).toBe("Unpaid. Pay at the counter when you pick up.");
    expect(customerPaymentText({ status: "unpaid", method: null }, "cancelled")).toBe("Not paid (cancelled).");
    expect(customerPaymentText({ status: "paid", method: "cash" }, "completed")).toBe("Paid in cash.");
    expect(customerPaymentText({ status: "paid", method: "gcash" }, "ready")).toBe("Paid by GCash.");
    expect(customerPaymentText({ status: "paid", method: "bank" }, "ready")).toBe("Paid by bank transfer.");
    expect(customerPaymentText({ status: "charged", method: "credit" }, "completed")).toBe("Charged to your account.");
  });

  it("gives staff the chip: Unpaid, Paid (method), Charge to account, Charged", () => {
    expect(staffPaymentChip({ status: "unpaid", method: null }, "counter")).toEqual({ tone: "unpaid", label: "Unpaid" });
    expect(staffPaymentChip({ status: "paid", method: "cash" }, "counter")).toEqual({ tone: "paid", label: "Paid (cash)" });
    expect(staffPaymentChip({ status: "paid", method: "maya" }, "counter")).toEqual({ tone: "paid", label: "Paid (Maya)" });
    expect(staffPaymentChip({ status: "unpaid", method: null }, "credit")).toEqual({ tone: "credit", label: "Charge to account" });
    expect(staffPaymentChip({ status: "charged", method: "credit" }, "credit")).toEqual({ tone: "credit", label: "Charged" });
  });

  it("needs a reference for every method but cash", () => {
    expect((["cash", "gcash", "maya", "bank", "other"] as const).map(needsReference)).toEqual([false, true, true, true, true]);
  });
});

describe("the cash helper's preview (§5.7; SQL computes the change that is kept)", () => {
  it("reads pesos as typed", () => {
    expect(["200", "200.5", "₱1,000.00", " 15 ", "0.05"].map(toCentavos)).toEqual([20000, 20050, 100000, 1500, 5]);
    expect(["", "abc", "1.234", "-5", "100000", "1e3"].map(toCentavos)).toEqual([null, null, null, null, null, null]);
    expect([9000, 5, 0, -1050].map(fromCentavos)).toEqual(["90.00", "0.05", "0.00", "-10.50"]);
  });

  it("shows the change, or how much is missing (§8.3 row 3: ₱200 for ₱110 -> ₱90.00)", () => {
    expect(changePreview("110.00", "200")).toEqual({ kind: "change", amount: "90.00" });
    expect(changePreview("110.00", "110")).toEqual({ kind: "change", amount: "0.00" });
    expect(changePreview("110.00", "100")).toEqual({ kind: "short", amount: "10.00" });
    expect(changePreview("0.30", "0.10")).toEqual({ kind: "short", amount: "0.20" }); // no floating-point drift
    expect(changePreview("110.00", "")).toBeNull();
  });
});

describe("customerPaymentText with Charge to my account (Phase 5)", () => {
  it("says the order goes on the account at pickup, then that it was charged", () => {
    expect(customerPaymentText({ status: "unpaid", method: null }, "processing", "credit")).toBe("Charge to my account. It goes on your account when you pick up.");
    expect(customerPaymentText({ status: "charged", method: "credit" }, "completed", "credit")).toBe("Charged to your account.");
    expect(customerPaymentText({ status: "unpaid", method: null }, "cancelled", "credit")).toBe("Not paid (cancelled).");
  });
});
