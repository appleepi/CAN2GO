import "server-only";
import type { CustomerOrderRow, MyOrder } from "@/lib/orders/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { money, toMyOrder, type MyOrderRow } from "./order-rows";
import type { Loaded } from "./types";

/**
 * Page data for the customer's own orders (§5.4) and the staff customer page
 * (§5.1). Reads as the signed-in user, so RLS applies; my_orders() returns
 * only the caller's own orders, even for staff. Never throws: no backend ->
 * "not_configured", any error -> "unavailable".
 */

type Query = { code?: string; activeOnly?: boolean };

async function myOrders(query: Query = {}): Promise<Loaded<MyOrder[]>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.rpc("my_orders", {
      p_code: query.code ?? null,
      p_active_only: query.activeOnly ?? false,
    });
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    return { ok: true, data: (data as MyOrderRow[]).map(toMyOrder) };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** /orders: the customer's recent orders (newest first, up to 100). */
export function loadMyOrders(): Promise<Loaded<MyOrder[]>> {
  return myOrders();
}

/** The menu's pinned ticket: the customer's orders in progress. */
export function loadMyActiveOrders(): Promise<Loaded<MyOrder[]>> {
  return myOrders({ activeOnly: true });
}

/** /orders/[code]: one of the customer's own orders; data is null when it isn't theirs or doesn't exist. */
export async function loadMyOrder(code: string): Promise<Loaded<MyOrder | null>> {
  const loaded = await myOrders({ code });
  return loaded.ok ? { ok: true, data: loaded.data[0] ?? null } : loaded;
}

/** /staff/customers/[id]: the customer's orders (staff and admin; RLS lets staff read every order). */
export async function loadCustomerOrders(customerId: string): Promise<Loaded<CustomerOrderRow[]>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase
      .from("orders")
      .select("code, order_day, pickup_no, status, total, placed_at")
      .eq("customer_id", customerId)
      .order("placed_at", { ascending: false })
      .limit(50);
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    return {
      ok: true,
      data: data.map((r) => ({
        code: r.code,
        orderDay: r.order_day,
        pickupNo: r.pickup_no,
        status: r.status,
        total: money(r.total),
        placedAt: r.placed_at,
      })),
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
