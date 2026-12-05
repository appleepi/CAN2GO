import "server-only";
import type { ActivityEntry } from "@/lib/activity/labels";
import { ACTIVITY_PAGE_SIZE, type ActivityFilter } from "@/lib/activity/params";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Loaded } from "./types";

/**
 * Page data for the two admin tools (plan §6): /staff/activity and
 * /staff/data. Both read as the signed-in admin; the SQL functions check
 * is_admin() again. Never throw: no backend -> "not_configured".
 */

export type ActivityPage = { entries: ActivityEntry[]; total: number };

type ActivityDbRow = {
  id: number | string;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  subject: string | null;
  details: Record<string, unknown> | null;
  total_count: number | string;
};

export function mapActivityRows(rows: ActivityDbRow[]): ActivityPage {
  return {
    total: rows.length > 0 ? Number(rows[0].total_count) : 0,
    entries: rows.map((r) => ({
      id: String(r.id),
      createdAt: r.created_at,
      actorId: r.actor_id,
      actorName: r.actor_name,
      action: r.action,
      entity: r.entity,
      entityId: r.entity_id,
      subject: r.subject,
      details: r.details ?? {},
    })),
  };
}

/** One page of the activity log for the filter (newest first). */
export async function loadActivity(filter: ActivityFilter): Promise<Loaded<ActivityPage>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.rpc("admin_activity_log", {
      p_action: filter.action || null,
      p_from: filter.from,
      p_to: filter.to,
      p_limit: ACTIVITY_PAGE_SIZE,
      p_offset: (filter.page - 1) * ACTIVITY_PAGE_SIZE,
    });
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    return { ok: true, data: mapActivityRows(data as ActivityDbRow[]) };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

export type DemoCounts = {
  categories: number;
  dishes: number;
  customers: number;
  creditAccounts: number;
  orders: number;
  payments: number;
};

export function mapDemoCounts(raw: Record<string, unknown> | null | undefined): DemoCounts {
  const n = (k: string) => Number(raw?.[k] ?? 0) || 0;
  return {
    categories: n("categories"),
    dishes: n("dishes"),
    customers: n("customers"),
    creditAccounts: n("credit_accounts"),
    orders: n("orders"),
    payments: n("payments"),
  };
}

/** How many demo rows are in the database now (/staff/data). */
export async function loadDemoCounts(): Promise<Loaded<DemoCounts>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.rpc("admin_demo_data_summary");
    if (error || !data || typeof data !== "object") return { ok: false, reason: "unavailable" };
    return { ok: true, data: mapDemoCounts(data as Record<string, unknown>) };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
