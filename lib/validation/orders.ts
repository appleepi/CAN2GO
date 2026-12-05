/**
 * What the checkout sends to placeOrderAction (§5.3), checked with zod before
 * place_order() checks everything again in SQL. Only the dish, quantity and
 * note of each line go to the server; prices never do (§8.1).
 */
import { z } from "@/lib/zod";

export const ORDER_NOTE_MAX = 200;
export const LINE_NOTE_MAX = 100;

/** C2G-7KQ2MD (any case; codes are stored upper-case). */
export const ORDER_CODE_RE = /^C2G-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;

export function orderCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return ORDER_CODE_RE.test(code) ? code : null;
}

export const placeOrderSchema = z.object({
  lines: z
    .array(
      z.object({
        dishId: z.uuid(),
        qty: z.number().int().min(1).max(50),
        note: z.string().trim().max(LINE_NOTE_MAX, "Keep each dish note to 100 characters."),
      }),
    )
    .min(1, "Your order is empty. Add a dish first.")
    .max(50),
  /** null = as soon as possible; otherwise one of the offered slots (an ISO instant) */
  pickupAt: z.iso.datetime({ offset: true }).nullable(),
  note: z.string().trim().max(ORDER_NOTE_MAX, "Keep the order note to 200 characters."),
  requestId: z.uuid(),
  /** Pay at the counter, or Charge to my account (place_order checks the account, §8.1 step 7) */
  payment: z.enum(["counter", "credit"]).default("counter"),
});

export type PlaceOrderInput = z.input<typeof placeOrderSchema>;
