import "server-only";
import { toAppNotification, type AppNotification } from "@/lib/notifications/live";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Loaded } from "./types";

/**
 * The signed-in customer's notifications (§5.6). RLS returns only their own
 * rows. Never throws.
 */

export const NOTIFICATION_COLUMNS = "id, kind, title, body, read_at, created_at, orders(code)";

/** The bell's count: unread notifications, or null when it can't be read (the bell then shows no number). */
export async function loadUnreadCount(): Promise<number | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  try {
    const { count, error } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    return error ? null : (count ?? 0);
  } catch {
    return null;
  }
}

/** /notifications: the newest 50. */
export async function loadMyNotifications(): Promise<Loaded<AppNotification[]>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase
      .from("notifications")
      .select(NOTIFICATION_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    return { ok: true, data: data.map((r) => toAppNotification(r as Record<string, unknown>)).filter((n): n is AppNotification => n !== null) };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
