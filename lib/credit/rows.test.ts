/** credit_summary() and ledger rows -> plain shapes (numeric as numbers or strings). */
import { describe, expect, it } from "vitest";
import { toCreditSummary, toLedgerEntry, toLedgerTotal } from "./rows";

describe("credit rows", () => {
  it("keeps money as two-decimal strings whatever PostgREST sends", () => {
    expect(toCreditSummary({ customer_id: "c", has_account: true, credit_limit: 500, status: "active", balance: "210.00", reserved: 80, available: 210 })).toEqual({
      customerId: "c",
      hasAccount: true,
      limit: "500.00",
      status: "active",
      balance: "210.00",
      reserved: "80.00",
      available: "210.00",
    });
    expect(toLedgerTotal({ kind: "order_payment", method: "cash", entries: 2, total: 210 })).toEqual({ kind: "order_payment", method: "cash", entries: 2, total: "210.00" });
  });
  it("maps a ledger entry, voided fields and the void permission", () => {
    const e = toLedgerEntry({
      id: "p", kind: "credit_payment", method: "cash", reference_no: null, amount: 200, cash_received: 500, change_due: 300,
      recorded_at: "2026-11-30T03:50:00Z", recorded_by_name: "Kent Cruz", note: null, voided_at: "2026-11-30T03:55:00Z",
      void_reason: "Wrong customer", order_code: null, pickup_no: null, customer_id: "c", customer_name: "Ana Reyes",
      voided_by_name: "Kent Cruz", can_void: false,
    });
    expect(e).toMatchObject({ amount: "200.00", cashReceived: "500.00", changeDue: "300.00", voidReason: "Wrong customer", canVoid: false, customerName: "Ana Reyes" });
  });
});
