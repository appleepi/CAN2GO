/** The credit forms' validation and the /staff/payments day (§5.7). */
import { describe, expect, it } from "vitest";
import { adjustmentSchema, creditAccountSchema, creditPaymentSchema, parsePaymentsDay, voidSchema } from "./credit";

const ID = "00000000-0000-4000-8000-0000000000d1";

describe("credit validation", () => {
  it("credit payment: cash needs no reference (cash received optional); other methods need one", () => {
    expect(creditPaymentSchema.parse({ customerId: ID, amount: "200", method: "cash" })).toMatchObject({ amount: "200", cashReceived: null, reference: null });
    expect(creditPaymentSchema.parse({ customerId: ID, amount: "₱1,000.50", method: "cash", cashReceived: "1,100" })).toMatchObject({ amount: "1000.50", cashReceived: "1100" });
    expect(creditPaymentSchema.safeParse({ customerId: ID, amount: "200", method: "gcash" }).success).toBe(false);
    expect(creditPaymentSchema.parse({ customerId: ID, amount: "200", method: "gcash", reference: "GC-1" })).toMatchObject({ reference: "GC-1", cashReceived: null });
    expect(creditPaymentSchema.safeParse({ customerId: ID, amount: "0", method: "cash" }).success).toBe(false);
    expect(creditPaymentSchema.safeParse({ customerId: ID, amount: "200", method: "credit" }).success).toBe(false);
  });
  it("void needs a reason; account limits are pesos; adjustments are signed and never zero", () => {
    expect(voidSchema.safeParse({ paymentId: ID, reason: "  " }).success).toBe(false);
    expect(creditAccountSchema.parse({ customerId: ID, limit: "500", status: "active" }).limit).toBe("500");
    expect(creditAccountSchema.safeParse({ customerId: ID, limit: "-5", status: "active" }).success).toBe(false);
    expect(adjustmentSchema.parse({ customerId: ID, amount: "−10", note: "rounding" }).amount).toBe("-10");
    expect(adjustmentSchema.parse({ customerId: ID, amount: "+12.50", note: "missed" }).amount).toBe("+12.50");
    expect(adjustmentSchema.safeParse({ customerId: ID, amount: "0", note: "x" }).success).toBe(false);
    expect(adjustmentSchema.safeParse({ customerId: ID, amount: "-10", note: "" }).success).toBe(false);
  });
  it("the payments day: a real day up to today, else today", () => {
    expect(parsePaymentsDay("2026-11-29", "2026-11-30")).toBe("2026-11-29");
    expect(parsePaymentsDay(undefined, "2026-11-30")).toBe("2026-11-30");
    expect(parsePaymentsDay("2026-12-25", "2026-11-30")).toBe("2026-11-30");
    expect(parsePaymentsDay("yesterday", "2026-11-30")).toBe("2026-11-30");
    expect(parsePaymentsDay(["2026-11-01", "x"], "2026-11-30")).toBe("2026-11-01");
  });
});
