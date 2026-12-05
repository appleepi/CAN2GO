/**
 * What the credit screens send to their Server Actions (§5.1, §5.7), checked
 * with zod before the SQL functions check everything again (the balance, the
 * available credit, who may void what).
 */
import { z } from "@/lib/zod";
import { ORDER_PAYMENT_METHODS } from "@/lib/orders/payment";
import { PAYMENT_NOTE_MAX, pesos, REFERENCE_MAX } from "./board";

export const VOID_REASON_MAX = 200;

const customerId = z.uuid("Choose a customer.");

/** Record credit payment (/staff/payments): money toward the balance. */
export const creditPaymentSchema = z
  .object({
    customerId,
    amount: pesos.refine((v) => Number(v) > 0, "Enter an amount above ₱0.00."),
    method: z.enum(ORDER_PAYMENT_METHODS, "Choose how the customer paid."),
    reference: z.string().trim().max(REFERENCE_MAX, "Keep the reference number to 60 characters.").default(""),
    cashReceived: z.string().trim().default(""),
    note: z.string().trim().max(PAYMENT_NOTE_MAX, "Keep the note to 200 characters.").default(""),
  })
  .superRefine((p, ctx) => {
    const cash = p.cashReceived.replace(/[₱,\s]/g, "");
    if (p.method === "cash") {
      if (cash && !/^\d{1,5}(\.\d{1,2})?$/.test(cash)) {
        ctx.addIssue({ code: "custom", path: ["cashReceived"], message: "Enter the cash received in pesos, like 200 or 150.50." });
      }
    } else if (!p.reference) {
      ctx.addIssue({ code: "custom", path: ["reference"], message: "Enter the reference number from the customer's receipt." });
    }
  })
  .transform((p) => ({
    ...p,
    cashReceived: p.method === "cash" ? p.cashReceived.replace(/[₱,\s]/g, "") || null : null,
    reference: p.method === "cash" ? null : p.reference,
    note: p.note || null,
  }));

export type CreditPaymentInput = z.input<typeof creditPaymentSchema>;

/** Void an entry with a reason (§5.7). */
export const voidSchema = z.object({
  paymentId: z.uuid(),
  reason: z.string().trim().min(1, "Write why the entry is voided.").max(VOID_REASON_MAX, "Keep the reason to 200 characters."),
});

/** Admin: the account's limit and status. */
export const creditAccountSchema = z.object({
  customerId,
  limit: pesos,
  status: z.enum(["active", "suspended"], "Choose Active or Suspended."),
});

/** Admin: an adjustment, plus or minus, with a note. */
export const adjustmentSchema = z.object({
  customerId,
  amount: z
    .string()
    .trim()
    .transform((v) => v.replace(/[₱,\s]/g, "").replace(/^−/, "-"))
    .refine((v) => /^[-+]?\d{1,5}(\.\d{1,2})?$/.test(v) && Number(v) !== 0, "Enter an amount like -10 or 25.50 (not zero)."),
  note: z.string().trim().min(1, "Write a short note saying why.").max(PAYMENT_NOTE_MAX, "Keep the note to 200 characters."),
});

/** Admin: a deletion request (§5.1). */
export const anonymizeSchema = z.object({ customerId });

/** The customer search in the credit-payment form. */
export const customerQuerySchema = z.string().trim().min(2, "Type at least 2 letters of the name.").max(60);

/** /staff/payments?day=YYYY-MM-DD: a real day no later than today; anything else is today. */
export function parsePaymentsDay(value: string | string[] | undefined, today: string): string {
  const raw = (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) return today;
  return raw > today ? today : raw;
}
