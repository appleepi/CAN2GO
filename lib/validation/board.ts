/**
 * What the board and the staff order page send to their Server Actions
 * (§5.5, §5.7), checked with zod before the SQL functions check everything
 * again. The amount is the total the screen shows; record_order_payment()
 * refuses it unless it equals the total computed in SQL.
 */
import { z } from "@/lib/zod";
import { ORDER_PAYMENT_METHODS } from "@/lib/orders/payment";
import { CANCEL_REASON_LABEL, ORDER_STATUSES } from "@/lib/orders/status";

export const CANCEL_NOTE_MAX = 200;
export const REFERENCE_MAX = 60;
export const PAYMENT_NOTE_MAX = 200;

/** Pesos as typed: 200, 150.50, ₱1,000 (up to 99,999.99). */
export const pesos = z
  .string()
  .trim()
  .transform((v) => v.replace(/[₱,\s]/g, ""))
  .refine((v) => /^\d{1,5}(\.\d{1,2})?$/.test(v), "Enter an amount in pesos, like 200 or 150.50.");

export const paymentSchema = z
  .object({
    /** a money method, or "credit" = Charge to account (Phase 5) */
    method: z.enum([...ORDER_PAYMENT_METHODS, "credit"], "Choose how the customer paid."),
    amount: pesos,
    reference: z.string().trim().max(REFERENCE_MAX, "Keep the reference number to 60 characters.").default(""),
    cashReceived: z.string().trim().default(""),
    note: z.string().trim().max(PAYMENT_NOTE_MAX, "Keep the note to 200 characters.").default(""),
  })
  .superRefine((p, ctx) => {
    if (p.method === "cash") {
      const cash = p.cashReceived.replace(/[₱,\s]/g, "");
      if (!cash) ctx.addIssue({ code: "custom", path: ["cashReceived"], message: "Enter the amount the customer handed over." });
      else if (!/^\d{1,5}(\.\d{1,2})?$/.test(cash)) ctx.addIssue({ code: "custom", path: ["cashReceived"], message: "Enter the cash received in pesos, like 200 or 150.50." });
    } else if (p.method !== "credit" && !p.reference) {
      ctx.addIssue({ code: "custom", path: ["reference"], message: "Enter the reference number from the customer's receipt." });
    }
  })
  .transform((p) => ({
    ...p,
    cashReceived: p.method === "cash" ? p.cashReceived.replace(/[₱,\s]/g, "") : null,
    reference: p.method === "cash" || p.method === "credit" ? null : p.reference,
    note: p.note || null,
  }));

export type PaymentInput = z.input<typeof paymentSchema>;

const status = z.enum(ORDER_STATUSES);

export const setStatusSchema = z.object({
  orderId: z.uuid(),
  expected: status,
  next: z.enum(["processing", "ready"]),
});

export const cancelSchema = z
  .object({
    orderId: z.uuid(),
    expected: z.enum(["pending", "processing", "ready"]),
    reason: z.enum(Object.keys(CANCEL_REASON_LABEL) as [keyof typeof CANCEL_REASON_LABEL], "Choose why the order is cancelled."),
    note: z.string().trim().max(CANCEL_NOTE_MAX, "Keep the note to 200 characters.").default(""),
  })
  .refine((c) => c.reason !== "other" || c.note.length > 0, { path: ["note"], message: "Write a short note for Other." });

export const handOverSchema = z.object({
  orderId: z.uuid(),
  expected: status,
  /** null when the order is already paid */
  payment: paymentSchema.nullable(),
});

export const recordPaymentSchema = z.object({
  orderId: z.uuid(),
  payment: paymentSchema,
});

/** /staff/orders?q=&day=&status= -> a search. day: "YYYY-MM-DD"; "all" or empty = every day; missing = today. */
export function parseOrderSearch(
  params: Record<string, string | string[] | undefined>,
  today: string,
): { query: string; day: string | null; dayParam: string; status: (typeof ORDER_STATUSES)[number] | null } {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const query = one(params.q).trim().slice(0, 60);
  // no day at all -> today; an empty day (the date field cleared) or "all" -> every day
  const rawDay = params.day === undefined ? today : one(params.day).trim();
  const day = rawDay === "" || rawDay === "all" ? null : /^\d{4}-\d{2}-\d{2}$/.test(rawDay) && !Number.isNaN(Date.parse(rawDay)) ? rawDay : today;
  const rawStatus = one(params.status);
  const status = (ORDER_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as (typeof ORDER_STATUSES)[number]) : null;
  return { query, day, dayParam: day ?? "all", status };
}
