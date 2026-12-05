import "server-only";
import { errorKey } from "@/lib/errors";
import { mapDashboard, mapReport } from "@/lib/reports/map";
import { REPORTS, type Dashboard, type ReportData, type ReportRange, type ReportType } from "@/lib/reports/types";
import { reportErrorMessage } from "@/lib/reports/words";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Loaded } from "./types";

/**
 * Page data for the reports and the dashboard (FR-06, §5.8). Reads as the
 * signed-in staff member: the SQL functions check is_staff() and the range,
 * and each report run writes its activity_log row. Never throws.
 */

export type ReportLoaded =
  | { ok: true; report: ReportData }
  | { ok: false; reason: "not_configured" | "forbidden" | "invalid" | "unavailable"; message: string };

/** One report for the range (the credit report ignores it: balances are "now"). */
export async function loadReport(type: ReportType, range: ReportRange): Promise<ReportLoaded> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured", message: "Reports need the canteen's online system, which isn't set up yet." };
  try {
    const meta = REPORTS[type];
    const { data, error } = await supabase.rpc(meta.rpc, meta.ranged ? { p_from: range.from, p_to: range.to } : {});
    if (error) {
      const key = errorKey(error) ?? undefined;
      const reason = key === "STAFF_ONLY" ? "forbidden" : key === "INVALID_RANGE" || key === "RANGE_TOO_LONG" ? "invalid" : "unavailable";
      return { ok: false, reason, message: reportErrorMessage(key) };
    }
    return { ok: true, report: mapReport(type, data) };
  } catch {
    return { ok: false, reason: "unavailable", message: reportErrorMessage(undefined) };
  }
}

/** The tiles at the top of /staff. */
export async function loadDashboard(): Promise<Loaded<Dashboard>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.rpc("staff_dashboard");
    if (error || !data) return { ok: false, reason: "unavailable" };
    return { ok: true, data: mapDashboard(data) };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
