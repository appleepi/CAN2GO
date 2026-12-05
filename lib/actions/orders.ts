"use server";
/**
 * Ordering Server Actions (§5.3, §5.4, §8.1). They check the input with zod
 * and call the SQL functions as the signed-in user. Everything that matters
 * (the customer, prices, total, availability, limits, the pickup number) is
 * decided by place_order() / cancel_my_order() in SQL. The browser sends only
 * dish IDs, quantities, notes, the pickup time and the request ID.
 */
import { refresh } from "next/cache";
import { getViewer } from "@/lib/data/viewer";
import { SYSTEM_NOT_SET_UP } from "@/lib/errors";
import { orderErrorMessage, parseOrderError, type OrderFailure } from "@/lib/orders/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { orderCode, placeOrderSchema } from "@/lib/validation/orders";

export type PlaceOrderResult =
  | { ok: true; code: string }
  | {
      ok: false;
      /** the stable key from SQL (e.g. "DISH_UNAVAILABLE"), "SIGNED_OUT", "INVALID_INPUT" or "NOT_SET_UP" */
      key: string;
      /** the checkout words it with the dish's name from the cart */
      failure?: Pick<OrderFailure, "key" | "dishId" | "servingsLeft" | "max" | "available">;
      message: string;
    };

export async function placeOrderAction(input: unknown): Promise<PlaceOrderResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, key: "SIGNED_OUT", message: "Your session has ended. Sign in again to place the order." };

  const parsed = placeOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, key: "INVALID_INPUT", message: parsed.error.issues[0]?.message ?? "Check your order and try again." };
  }
  const { lines, pickupAt, note, requestId, payment } = parsed.data;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, key: "NOT_SET_UP", message: SYSTEM_NOT_SET_UP };

  try {
    const { data, error } = await supabase.rpc("place_order", {
      p_lines: lines.map((l) => ({ dish_id: l.dishId, quantity: l.qty, note: l.note || null })),
      p_pickup_at: pickupAt,
      p_payment_preference: payment,
      p_note: note || null,
      p_client_request_id: requestId,
    });
    // place_order returns one orders row (PostgREST sends it as an object)
    const order = (Array.isArray(data) ? data[0] : data) as { code?: unknown } | null;
    if (error || !order || typeof order.code !== "string") {
      const failure = parseOrderError(error);
      const { key, dishId, servingsLeft, max, available } = failure;
      return { ok: false, key: key ?? "UNKNOWN", failure: { key, dishId, servingsLeft, max, available }, message: orderErrorMessage(failure) };
    }
    return { ok: true, code: order.code };
  } catch {
    return { ok: false, key: "NETWORK", message: "We couldn't reach the canteen. Check your connection, then tap Place order again." };
  }
}

export type CancelOrderResult = { ok: true } | { ok: false; message: string };

/** Cancel order on /orders/[code] (own order, only while Placed). */
export async function cancelMyOrderAction(code: unknown): Promise<CancelOrderResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: "Your session has ended. Sign in again." };
  const clean = orderCode(code);
  if (!clean) return { ok: false, message: orderErrorMessage({ key: "ORDER_NOT_FOUND" }) };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, message: SYSTEM_NOT_SET_UP };
  try {
    const { error } = await supabase.rpc("cancel_my_order", { p_code: clean });
    if (error) return { ok: false, message: orderErrorMessage(parseOrderError(error)) };
  } catch {
    return { ok: false, message: "We couldn't reach the canteen. Check your connection and try again." };
  }
  refresh();
  return { ok: true };
}
