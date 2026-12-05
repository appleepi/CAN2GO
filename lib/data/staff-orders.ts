import "server-only";
import type { CanteenStatus } from "@/lib/menu/types";
import type { OrderStatus } from "@/lib/orders/status";
import type { StaffOrder, StaffOrderDetail } from "@/lib/orders/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { manilaDay } from "@/lib/time";
import { loadCanteenStatus } from "./menu";
import { toStaffOrder, toStaffOrderDetail, type StaffOrderDetailRow, type StaffOrderRow } from "./order-rows";
import type { Loaded } from "./types";

/**
 * Page data for the staff order screens (§5.5): the board, /staff/orders and
 * /staff/orders/[code]. Reads as the signed-in staff member, so the role check
 * in SQL and RLS apply. Never throws: no backend -> "not_configured", any
 * error -> "unavailable".
 */

export type BoardData = {
  /** the canteen day shown ("2026-12-01", Asia/Manila, from canteen_now()) */
  day: string;
  /** canteen_now(), for the cards' ages */
  now: string;
  status: CanteenStatus;
  orders: StaffOrder[];
};

export type OrderSearch = { day: string | null; status: OrderStatus | null; query: string };

/** The board: today's orders (all statuses) and the canteen status (for the pause switch). */
export async function loadBoard(): Promise<Loaded<BoardData>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const status = await loadCanteenStatus();
    if (!status) return { ok: false, reason: "unavailable" };
    const day = manilaDay(status.now);
    const { data, error } = await supabase.rpc("staff_orders", { p_day: day, p_limit: 500 });
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    return { ok: true, data: { day, now: status.now, status, orders: (data as StaffOrderRow[]).map(toStaffOrder) } };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** /staff/orders: search and history (newest first, up to 200). */
export async function searchOrders(search: OrderSearch): Promise<Loaded<StaffOrder[]>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.rpc("staff_orders", {
      p_day: search.day,
      p_status: search.status,
      p_query: search.query || null,
      p_limit: 200,
    });
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    return { ok: true, data: (data as StaffOrderRow[]).map(toStaffOrder) };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** /staff/orders/[code]; data is null when there is no such order. */
export async function loadOrderDetail(code: string): Promise<Loaded<StaffOrderDetail | null>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.rpc("staff_order_detail", { p_code: code });
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    const row = data[0] as StaffOrderDetailRow | undefined;
    return { ok: true, data: row ? toStaffOrderDetail(row) : null };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
