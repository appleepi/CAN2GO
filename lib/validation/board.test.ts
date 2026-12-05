import { describe, expect, it } from "vitest";
import { cancelSchema, handOverSchema, parseOrderSearch, paymentSchema } from "./board";

const ID = "00000000-0000-4000-8000-000000004045";

describe("paymentSchema (§5.7; SQL checks again)", () => {
  it("needs the cash received for cash and drops a reference", () => {
    expect(paymentSchema.safeParse({ method: "cash", amount: "110.00", cashReceived: "" }).error?.issues[0]).toMatchObject({
      path: ["cashReceived"],
      message: "Enter the amount the customer handed over.",
    });
    expect(paymentSchema.safeParse({ method: "cash", amount: "110.00", cashReceived: "two hundred" }).success).toBe(false);
    expect(paymentSchema.parse({ method: "cash", amount: "110.00", cashReceived: "₱200", reference: "x" })).toEqual({
      method: "cash",
      amount: "110.00",
      cashReceived: "200",
      reference: null,
      note: null,
    });
  });

  it("needs a reference for GCash, Maya, bank and other, and drops the cash received", () => {
    for (const method of ["gcash", "maya", "bank", "other"]) {
      expect(paymentSchema.safeParse({ method, amount: "110.00", reference: "  " }).error?.issues[0].path).toEqual(["reference"]);
      expect(paymentSchema.parse({ method, amount: "110", reference: " GC-1 ", cashReceived: "500" })).toMatchObject({ reference: "GC-1", cashReceived: null });
    }
    // Phase 5: "credit" = Charge to account (no reference, no cash); "adjustment" is never an order payment
    expect(paymentSchema.parse({ method: "credit", amount: "110", reference: "X", cashReceived: "200" })).toMatchObject({ method: "credit", reference: null, cashReceived: null });
    expect(paymentSchema.safeParse({ method: "adjustment", amount: "110" }).success).toBe(false);
    expect(paymentSchema.safeParse({ method: "gcash", amount: "110", reference: "x".repeat(61) }).success).toBe(false);
  });

  it("hand over sends a payment or null", () => {
    expect(handOverSchema.parse({ orderId: ID, expected: "ready", payment: null }).payment).toBeNull();
    expect(handOverSchema.safeParse({ orderId: "nope", expected: "ready", payment: null }).success).toBe(false);
  });
});

describe("cancelSchema (§5.5)", () => {
  it("needs a reason, and a note for Other", () => {
    expect(cancelSchema.safeParse({ orderId: ID, expected: "pending", reason: "sold_out" }).success).toBe(true);
    expect(cancelSchema.safeParse({ orderId: ID, expected: "pending", reason: "other", note: "  " }).error?.issues[0]).toMatchObject({
      path: ["note"],
      message: "Write a short note for Other.",
    });
    expect(cancelSchema.safeParse({ orderId: ID, expected: "completed", reason: "sold_out" }).success).toBe(false);
    expect(cancelSchema.safeParse({ orderId: ID, expected: "pending" }).success).toBe(false);
  });
});

describe("parseOrderSearch (/staff/orders)", () => {
  const today = "2026-12-01";
  it("defaults to today, any status; an empty day or 'all' means every day", () => {
    expect(parseOrderSearch({}, today)).toEqual({ query: "", day: today, dayParam: today, status: null });
    expect(parseOrderSearch({ day: "" }, today)).toMatchObject({ day: null, dayParam: "all" });
    expect(parseOrderSearch({ day: "all", q: "  #047 ", status: "ready" }, today)).toEqual({ query: "#047", day: null, dayParam: "all", status: "ready" });
    expect(parseOrderSearch({ day: "2026-11-30", status: "nope" }, today)).toMatchObject({ day: "2026-11-30", status: null });
    expect(parseOrderSearch({ day: "garbage" }, today).day).toBe(today);
  });
});
