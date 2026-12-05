/**
 * The frame of every report page (FR-06, §5.8, §7 flow 7): the five reports
 * as tabs, the title and range, Print and Download CSV, the date range (quick
 * ranges and a GET form, so the range lives in the URL), and a heading that
 * only prints (canteen, report, range, when printed). A4 portrait.
 */
import { Download } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PrintButton } from "@/components/staff/receipt/print-button";
import { buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { cx } from "@/lib/cx";
import { matchingPreset, rangeLabel, reportPath, reportPresets } from "@/lib/reports/range";
import { REPORTS, REPORT_TYPES, type ReportMeta, type ReportRange, type ReportType } from "@/lib/reports/types";
import { formatDate, formatTime } from "@/lib/time";

/** A4 portrait with 12 mm margins: about 186 mm (700 px) of paper width. */
export const REPORT_PAGE_RULE = "@page { size: A4 portrait; margin: 12mm; }";

const fieldClass = "mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base text-ink ring-1 ring-line-strong ring-inset";

type Props = {
  meta: ReportMeta;
  /** null for the credit report (balances now) */
  range: ReportRange | null;
  today: string;
  /** canteen_now(), for "Printed …" and "Balances as of …" */
  now: string;
  canteenName: string;
  /** a report's page: /staff/reports/<type> (the gallery passes its own) */
  pathFor?: (type: ReportType) => string;
  /** /api/reports/<type>.csv?…; null hides the download (e.g. no backend, a bad range) */
  csvHref: string | null;
  /** a problem with the range from the URL, shown above the form */
  problem?: string | null;
  children: ReactNode;
};

export function ReportFrame({ meta, range, today, now, canteenName, pathFor = reportPath, csvHref, problem, children }: Props) {
  const label = range ? rangeLabel(range) : `Balances as of ${formatTime(now)}, ${formatDate(now)}`;
  const active = range ? matchingPreset(range, today) : null;
  const here = pathFor(meta.type);
  const hrefFor = (r: ReportRange) => `${here}?${new URLSearchParams({ from: r.from, to: r.to })}`;

  return (
    <article className="mx-auto max-w-6xl px-4 py-8 print:max-w-none print:p-0" data-testid="report-view" data-report={meta.type}>
      <style>{REPORT_PAGE_RULE}</style>

      {/* the printed page's heading */}
      <header className="mb-4 hidden items-end justify-between gap-4 border-b border-ink pb-2 print:flex">
        <div>
          <p className="font-display text-[14pt] leading-tight font-extrabold">{canteenName}</p>
          <p className="text-[8pt] text-muted">CAN2GO staff report</p>
        </div>
        <div className="text-right">
          <p className="font-display text-[14pt] leading-tight font-extrabold">{meta.title}</p>
          <p className="text-[8pt]">
            {label}. Printed {formatDate(now)}, {formatTime(now)}.
          </p>
        </div>
      </header>

      <div className="print:hidden">
        <nav aria-label="Reports" className="mb-5 flex w-fit max-w-full flex-wrap gap-1 rounded-2xl bg-well p-1 inset-shadow-well">
          {REPORT_TYPES.map((t) => {
            const r = REPORTS[t];
            const current = t === meta.type;
            return (
              <Link
                key={t}
                href={r.ranged && range ? `${pathFor(t)}?${new URLSearchParams({ from: range.from, to: range.to })}` : pathFor(t)}
                prefetch={false}
                aria-current={current ? "page" : undefined}
                aria-label={r.title}
                className={cx(
                  "inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold",
                  current ? "bg-ink text-white shadow-2" : "text-ink hover:bg-paper hover:shadow-1",
                )}
              >
                <span className="sm:hidden">{r.short}</span>
                <span className="hidden sm:inline">{r.title}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-extrabold">{meta.title}</h1>
            <p className="mt-1 font-semibold" data-testid="report-range">
              {label}
            </p>
            <p className="mt-1 max-w-prose text-muted">{meta.intro}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <PrintButton variant="secondary" />
            {csvHref && (
              <a href={csvHref} download className={buttonClass("secondary")} data-testid="csv-link">
                <Download aria-hidden className="size-5" />
                Download CSV
              </a>
            )}
          </div>
        </div>

        {range && (
          <div className="mt-5 rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line">
            <nav aria-label="Quick ranges" className="flex flex-wrap gap-2">
              {reportPresets(today).map((p) => (
                <Link
                  key={p.key}
                  href={hrefFor(p.range)}
                  prefetch={false}
                  aria-current={active?.key === p.key ? "true" : undefined}
                  className={cx(
                    "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 ring-inset",
                    active?.key === p.key ? "bg-ink text-white shadow-2 ring-ink" : "bg-paper text-ink shadow-1 ring-line-strong hover:bg-canvas",
                  )}
                  data-testid={`preset-${p.key}`}
                >
                  {p.label}
                </Link>
              ))}
            </nav>
            <form action={here} className="mt-3 grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap" aria-label="Date range">
              <div className="min-w-0 sm:w-44">
                <label htmlFor="report-from" className="block text-sm font-semibold">
                  From
                </label>
                <input id="report-from" name="from" type="date" defaultValue={range.from} required className={fieldClass} />
              </div>
              <div className="min-w-0 sm:w-44">
                <label htmlFor="report-to" className="block text-sm font-semibold">
                  To
                </label>
                <input id="report-to" name="to" type="date" defaultValue={range.to} required className={fieldClass} />
              </div>
              <button type="submit" className={buttonClass("primary", "md", "col-span-2 sm:px-8")}>
                Show
              </button>
            </form>
            <p className="mt-2 text-sm text-muted">Canteen days (Philippine time), both days included, up to a year at a time.</p>
          </div>
        )}
        {problem && (
          <Notice tone="error" className="mt-4">
            {problem}
          </Notice>
        )}
      </div>

      <div className="mt-6 print:mt-0">{children}</div>
    </article>
  );
}

