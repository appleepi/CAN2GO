/**
 * The report date range in the URL (?from=&to=), in canteen days
 * (Asia/Manila), both ends included (plan §5.8). The default is THIS WEEK:
 * Monday to today. "Today" comes from the server (canteen_now()).
 *
 * The page checks the range first so it can say what's wrong; the SQL
 * functions check it again (INVALID_RANGE, RANGE_TOO_LONG).
 */
import type { ReportRange, ReportType } from "./types";

/** At most a leap year per report (the SQL rule). */
export const MAX_RANGE_DAYS = 366;

export type RangeProblem = "INVALID_RANGE" | "RANGE_TOO_LONG";

type RawParams = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-11-30" if it is a real calendar day, else null. */
export function parseDay(value: string | undefined): string | null {
  if (!value || !ISO_DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

/** Calendar arithmetic on "YYYY-MM-DD" (no time zones involved). */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Days from `from` to `to` (0 = the same day). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The Monday of the week `day` is in (weeks start on Monday). */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

export type PresetKey = "today" | "this-week" | "last-week" | "this-month";
export type Preset = { key: PresetKey; label: string; range: ReportRange };

export function reportPresets(today: string): Preset[] {
  const monday = mondayOf(today);
  return [
    { key: "today", label: "Today", range: { from: today, to: today } },
    { key: "this-week", label: "This week", range: { from: monday, to: today } },
    { key: "last-week", label: "Last week", range: { from: addDays(monday, -7), to: addDays(monday, -1) } },
    { key: "this-month", label: "This month", range: { from: `${today.slice(0, 8)}01`, to: today } },
  ];
}

/** This week: Monday to today. */
export const defaultRange = (today: string): ReportRange => ({ from: mondayOf(today), to: today });

export type ParsedRange = { range: ReportRange; problem: RangeProblem | null };

/**
 * The range from the URL. Missing or unreadable dates give this week; a
 * reversed or too long range is kept (so the form shows it) with the problem.
 */
export function parseReportRange(params: RawParams, today: string): ParsedRange {
  const from = parseDay(one(params.from));
  const to = parseDay(one(params.to));
  if (!from || !to) return { range: defaultRange(today), problem: null };
  if (from > to) return { range: { from, to }, problem: "INVALID_RANGE" };
  if (daysBetween(from, to) >= MAX_RANGE_DAYS) return { range: { from, to }, problem: "RANGE_TOO_LONG" };
  return { range: { from, to }, problem: null };
}

export const RANGE_PROBLEM_TEXT: Record<RangeProblem, string> = {
  INVALID_RANGE: "The start date is after the end date. Pick the dates again.",
  RANGE_TOO_LONG: "That's more than a year. Pick a range of up to 366 days.",
};

/** The preset that matches the range exactly, if any. */
export function matchingPreset(range: ReportRange, today: string): Preset | null {
  return reportPresets(today).find((p) => p.range.from === range.from && p.range.to === range.to) ?? null;
}

const DAY_LABEL = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** "Mon, 30 Nov 2026" for a canteen day. */
export function formatDay(day: string): string {
  const parts = Object.fromEntries(DAY_LABEL.formatToParts(new Date(`${day}T00:00:00Z`)).map((p) => [p.type, p.value]));
  return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}`;
}

/** "Mon, 30 Nov 2026" or "Mon, 30 Nov 2026 to Sat, 5 Dec 2026". */
export function rangeLabel(range: ReportRange): string {
  return range.from === range.to ? formatDay(range.from) : `${formatDay(range.from)} to ${formatDay(range.to)}`;
}

export const reportPath = (type: ReportType) => `/staff/reports/${type}`;

/** /staff/reports/<type>?from=&to= */
export function reportHref(type: ReportType, range?: ReportRange | null): string {
  return range ? `${reportPath(type)}?${new URLSearchParams({ from: range.from, to: range.to })}` : reportPath(type);
}

/** /api/reports/<type>.csv?from=&to= (the credit report has no range). */
export function csvHref(type: ReportType, range?: ReportRange | null): string {
  return range && type !== "credit"
    ? `/api/reports/${type}.csv?${new URLSearchParams({ from: range.from, to: range.to })}`
    : `/api/reports/${type}.csv`;
}

/** can2go-sales-2026-11-30-to-2026-12-05.csv, can2go-credit-2026-12-04.csv */
export function csvFileName(type: ReportType, range: ReportRange | null, today: string): string {
  return range ? `can2go-${type}-${range.from}-to-${range.to}.csv` : `can2go-${type}-${today}.csv`;
}

const SHORT_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

/** "Mon, 30 Nov" for a canteen day (tables). */
export function formatShortDay(day: string): string {
  const parts = Object.fromEntries(SHORT_DAY.formatToParts(new Date(`${day}T00:00:00Z`)).map((p) => [p.type, p.value]));
  return `${parts.weekday}, ${parts.day} ${parts.month}`;
}
