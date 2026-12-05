/**
 * /staff/activity?action=&from=&to=&page= : the filter lives in the URL (a GET
 * form), so a filtered page can be bookmarked or reloaded. Days are canteen
 * days (Asia/Manila), both ends included. The default is the last 7 days.
 */
import { isKnownAction } from "./labels";
import { addDays, daysBetween, MAX_RANGE_DAYS, parseDay } from "@/lib/reports/range";

export const ACTIVITY_PAGE_SIZE = 50;

type RawParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export type ActivityFilter = {
  /** "" = every action */
  action: string;
  from: string;
  to: string;
  /** 1-based */
  page: number;
};

export type ActivityParsed = { filter: ActivityFilter; problem: "INVALID_RANGE" | "RANGE_TOO_LONG" | null };

export const defaultActivityRange = (today: string) => ({ from: addDays(today, -6), to: today });

export function parseActivityParams(params: RawParams, today: string): ActivityParsed {
  const rawAction = one(params.action) ?? "";
  const action = isKnownAction(rawAction) ? rawAction : "";
  const pageNo = Number.parseInt(one(params.page) ?? "1", 10);
  const page = Number.isFinite(pageNo) && pageNo >= 1 && pageNo <= 10_000 ? pageNo : 1;

  const from = parseDay(one(params.from));
  const to = parseDay(one(params.to));
  if (!from || !to) return { filter: { action, page, ...defaultActivityRange(today) }, problem: null };
  if (from > to) return { filter: { action, page, from, to }, problem: "INVALID_RANGE" };
  if (daysBetween(from, to) >= MAX_RANGE_DAYS) return { filter: { action, page, from, to }, problem: "RANGE_TOO_LONG" };
  return { filter: { action, page, from, to }, problem: null };
}

/** The URL for a filter (page 1 is left out). */
export function activityHref(filter: ActivityFilter): string {
  const q = new URLSearchParams();
  if (filter.action) q.set("action", filter.action);
  q.set("from", filter.from);
  q.set("to", filter.to);
  if (filter.page > 1) q.set("page", String(filter.page));
  return `/staff/activity?${q}`;
}

export function pageCount(total: number, pageSize = ACTIVITY_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
