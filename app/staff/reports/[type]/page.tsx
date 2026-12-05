/**
 * /staff/reports/[type]?from=&to= (FR-06, US-06, §5.8, §6, §7 flow 7): one
 * report with its range in the URL (default: this week, Monday to today in
 * Manila), totals, the tables, Print (A4 portrait) and Download CSV
 * (/api/reports/<type>.csv). STAFF AND ADMIN (proxy 403 + requireStaff + the
 * is_staff() check in SQL). Each run is logged by the SQL function.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackendNote } from "@/components/shell/backend-note";
import { ReportFrame } from "@/components/staff/reports/report-frame";
import { ReportBody } from "@/components/staff/reports/report-views";
import { StaffFrame } from "@/components/staff/staff-frame";
import { Notice } from "@/components/ui/notice";
import { loadCanteenInfo, loadCanteenStatus } from "@/lib/data/menu";
import { loadReport } from "@/lib/data/reports";
import { requireStaff } from "@/lib/data/viewer";
import { csvHref, parseReportRange, RANGE_PROBLEM_TEXT } from "@/lib/reports/range";
import { REPORTS, isReportType } from "@/lib/reports/types";
import { manilaDay } from "@/lib/time";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportPage({ params, searchParams }: PageProps<"/staff/reports/[type]">) {
  const viewer = await requireStaff("/staff/reports/[type]");
  const { type } = await params;
  if (!isReportType(type)) notFound();
  const meta = REPORTS[type];

  const [status, info, query] = await Promise.all([loadCanteenStatus(), loadCanteenInfo(), searchParams]);
  const now = status?.now ?? new Date().toISOString();
  const today = manilaDay(now);
  const { range, problem } = parseReportRange(query, today);
  const rangeProblem = meta.ranged && problem ? RANGE_PROBLEM_TEXT[problem] : null;
  const result = rangeProblem ? null : await loadReport(type, range);

  return (
    <StaffFrame viewer={viewer} current="reports">
      <ReportFrame
        meta={meta}
        range={meta.ranged ? range : null}
        today={today}
        now={now}
        canteenName={info?.canteenName ?? BRAND.business}
        csvHref={result?.ok ? csvHref(type, meta.ranged ? range : null) : null}
        problem={rangeProblem}
      >
        {result?.ok && <ReportBody report={result.report} />}
        {result && !result.ok && (
          <>
            <Notice tone="error">{result.message}</Notice>
            {result.reason === "not_configured" && <BackendNote />}
          </>
        )}
      </ReportFrame>
    </StaffFrame>
  );
}
