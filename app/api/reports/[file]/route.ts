/**
 * GET /api/reports/<type>.csv?from=&to= : one report as CSV (FR-06, US-06,
 * §5.8, §6). STAFF AND ADMIN. proxy.ts answers 403 first (classifyRoute puts
 * /api/reports in the staff class); this handler checks again with the same
 * decideStaffAccess (§12 layer 2), and the report function checks is_staff()
 * in the database (layer 3). With no backend nobody is signed in, so it is
 * 403 (fail closed). UTF-8 with a BOM, formula-safe cells, amounts as plain
 * numbers (lib/reports/csv.ts). Never cached. The run is logged by SQL.
 */
import type { NextRequest } from "next/server";
import { loadCanteenStatus } from "@/lib/data/menu";
import { loadReport } from "@/lib/data/reports";
import { getStaffAccess } from "@/lib/data/viewer";
import { reportCsv } from "@/lib/reports/csv";
import { csvFileName, parseReportRange, RANGE_PROBLEM_TEXT } from "@/lib/reports/range";
import { REPORTS, isReportType } from "@/lib/reports/types";
import { manilaDay } from "@/lib/time";

const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

const text = (status: number, body: string) =>
  new Response(body, { status, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: NextRequest, ctx: RouteContext<"/api/reports/[file]">) {
  const access = await getStaffAccess(request.nextUrl.pathname);
  if (!access.ok) return text(403, "Forbidden");

  const { file } = await ctx.params;
  const name = file.toLowerCase();
  const type = name.endsWith(".csv") ? name.slice(0, -4) : null;
  if (!isReportType(type)) return text(404, "Not found");

  const status = await loadCanteenStatus();
  const today = manilaDay(status?.now ?? new Date());
  const meta = REPORTS[type];
  const parsed = parseReportRange(Object.fromEntries(request.nextUrl.searchParams), today);
  if (meta.ranged && parsed.problem) return text(400, RANGE_PROBLEM_TEXT[parsed.problem]);

  const result = await loadReport(type, parsed.range);
  if (!result.ok) {
    const code = result.reason === "forbidden" ? 403 : result.reason === "invalid" ? 400 : 503;
    return text(code, result.message);
  }

  const fileName = csvFileName(type, meta.ranged ? parsed.range : null, today);
  return new Response(reportCsv(result.report), {
    status: 200,
    headers: {
      ...NO_STORE,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName.replace(/[^A-Za-z0-9._-]/g, "")}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
