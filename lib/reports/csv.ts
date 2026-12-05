/**
 * CSV for the reports (plan §5.8, §12), written for Excel and Google Sheets:
 *   - UTF-8 with a byte-order mark, so Excel reads "₱" and "ñ" correctly;
 *   - RFC 4180 quoting: a cell with a comma, quote or line break is wrapped
 *     in double quotes and inner quotes are doubled; rows end with CRLF;
 *   - FORMULA-INJECTION GUARD (OWASP "CSV injection"): a TEXT cell that
 *     starts with = + - @, a tab or a carriage return gets a leading ' so the
 *     spreadsheet shows it as text instead of running it (customer names,
 *     references and void reasons are typed by people);
 *   - amounts are plain numbers ("1234.50", no ₱ and no thousands separator)
 *     so they can be added up; only a real decimal number skips the guard, so
 *     a negative adjustment stays a number.
 * Pure functions; the route handler app/api/reports/[file]/route.ts sends it.
 */
import { KIND_LABEL } from "@/lib/credit/words";
import { METHOD_LABEL } from "@/lib/orders/payment";
import { CANCEL_REASON_LABEL, formatPickupNo } from "@/lib/orders/status";
import { manilaDay } from "@/lib/time";
import { hourLabel } from "./words";
import type { ReportData } from "./types";

export const BOM = "﻿";

/** An amount from SQL ("1234.50"): written as a plain number. */
export type CsvAmount = { amount: string };
export type CsvCell = string | number | CsvAmount | null | undefined;
export type CsvSection = { title?: string; header: string[]; rows: CsvCell[][] };

const AMOUNT = /^-?\d+(\.\d+)?$/;
const FORMULA_START = /^[=+\-@\t\r]/;

export const amt = (amount: string | null | undefined): CsvAmount | null => (amount == null ? null : { amount });

/** One cell, escaped. */
export function csvCell(value: CsvCell): string {
  if (value == null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "object") {
    if (AMOUNT.test(value.amount)) return value.amount;
    return csvCell(value.amount); // not a number after all: treat it as text
  }
  let text = value;
  if (FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const line = (cells: CsvCell[]) => cells.map(csvCell).join(",");

/** The whole file: sections separated by a blank line, each with its title on a row of its own. */
export function toCsv(sections: CsvSection[]): string {
  const lines: string[] = [];
  sections.forEach((s, i) => {
    if (i > 0) lines.push("");
    if (s.title) lines.push(line([s.title]));
    lines.push(line(s.header));
    for (const r of s.rows) lines.push(line(r));
  });
  return `${BOM}${lines.join("\r\n")}\r\n`;
}

const TIME_24 = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hour12: false });

/** "2026-12-01 13:05" in Manila time, for spreadsheets. */
export function csvDateTime(iso: string | null): string | null {
  return iso ? `${manilaDay(iso)} ${TIME_24.format(new Date(iso))}` : null;
}

const METHOD_CSV = { ...METHOD_LABEL, credit: "Charged to account" };

/** The CSV sections of a report: the same columns as the tables on the page. */
export function reportCsvSections(report: ReportData): CsvSection[] {
  switch (report.type) {
    case "sales": {
      const d = report.data;
      return [
        {
          title: "Sales by day (picked-up orders only)",
          header: ["Date", "Orders picked up", "Gross sales", "Average order", "Cash", "GCash", "Maya", "Bank transfer", "Other", "Charged to accounts", "Unpaid", "Orders cancelled"],
          rows: [
            ...d.days.map((r) => [r.day, r.pickedUp, amt(r.gross), amt(r.average), amt(r.cash), amt(r.gcash), amt(r.maya), amt(r.bank), amt(r.other), amt(r.credit), amt(r.unpaid), r.cancelled]),
            (() => {
              const t = d.totals;
              return ["Total", t.pickedUp, amt(t.gross), amt(t.average), amt(t.cash), amt(t.gcash), amt(t.maya), amt(t.bank), amt(t.other), amt(t.credit), amt(t.unpaid), t.cancelled];
            })(),
          ],
        },
      ];
    }
    case "top-dishes": {
      const d = report.data;
      return [
        {
          title: "Top dishes (picked-up orders)",
          header: ["Rank", "Dish", "Category", "Quantity", "Orders", "Sales"],
          rows: [
            ...d.dishes.map((r) => [r.rank, r.name, r.category, r.quantity, r.orders, amt(r.sales)]),
            ["Total", `${d.totals.dishes} dishes`, "", d.totals.quantity, d.totals.orders, amt(d.totals.sales)],
          ],
        },
      ];
    }
    case "orders": {
      const d = report.data;
      const s = d.byStatus;
      return [
        {
          title: "Orders by status",
          header: ["Status", "Orders"],
          rows: [
            ["Placed", s.pending],
            ["Preparing", s.processing],
            ["Ready for pickup", s.ready],
            ["Picked up", s.completed],
            ["Cancelled", s.cancelled],
            ["Total", s.total],
          ],
        },
        {
          title: "Wait times in minutes (90th percentile: 9 in 10 orders took this long or less)",
          header: ["Measure", "Orders", "Average", "90th percentile"],
          rows: [
            ["Placed to ready (as soon as possible orders)", d.placedToReady.orders, amt(d.placedToReady.average), amt(d.placedToReady.p90)],
            ["Ready to picked up", d.readyToPickedUp.orders, amt(d.readyToPickedUp.average), amt(d.readyToPickedUp.p90)],
          ],
        },
        { title: "Cancellations by reason", header: ["Reason", "Orders"], rows: d.cancellations.map((c) => [CANCEL_REASON_LABEL[c.reason] ?? c.reason, c.orders]) },
        { title: "Orders per hour (when placed)", header: ["Hour", "Orders"], rows: d.byHour.map((h) => [hourLabel(h.hour), h.orders]) },
      ];
    }
    case "payments": {
      const d = report.data;
      const t = d.totals;
      return [
        {
          title: "Totals (voided entries left out)",
          header: ["Collected", "Order payments", "Credit payments", "Charged to accounts", "Adjustments", "Cash expected in the drawer", "Entries", "Voided entries"],
          rows: [[amt(t.collected), amt(t.orderPayments), amt(t.creditPayments), amt(t.charged), amt(t.adjustments), amt(t.cashExpected), t.entries, t.voided]],
        },
        { title: "Collections by method (order payments + credit payments)", header: ["Method", "Entries", "Amount"], rows: d.collectedByMethod.map((m) => [METHOD_CSV[m.method] ?? m.method, m.entries, amt(m.amount)]) },
        { title: "Cash expected in the drawer, by day", header: ["Date", "Cash entries", "Cash"], rows: d.cashByDay.map((c) => [c.day, c.entries, amt(c.cash)]) },
        {
          title: "Entries by day, kind and method",
          header: ["Date", "Kind", "Method", "Entries", "Amount"],
          rows: d.rows.map((r) => [r.day, KIND_LABEL[r.kind] ?? r.kind, METHOD_CSV[r.method] ?? r.method, r.entries, amt(r.amount)]),
        },
        {
          title: "Voided entries (listed, not counted in any total)",
          header: ["Recorded", "Order", "Customer", "Kind", "Method", "Reference", "Amount", "Recorded by", "Voided", "Voided by", "Reason"],
          rows: d.voided.map((v) => [
            csvDateTime(v.recordedAt),
            v.pickupNo !== null ? `#${formatPickupNo(v.pickupNo)} ${v.orderCode ?? ""}`.trim() : null,
            v.customerName,
            KIND_LABEL[v.kind] ?? v.kind,
            METHOD_CSV[v.method] ?? v.method,
            v.referenceNo,
            amt(v.amount),
            v.recordedByName,
            csvDateTime(v.voidedAt),
            v.voidedByName,
            v.voidReason,
          ]),
        },
      ];
    }
    case "credit": {
      const d = report.data;
      return [
        {
          title: `Credit balances as of ${csvDateTime(d.asOf) ?? ""}`,
          header: ["Customer", "Account", "Limit", "Balance", "Reserved", "Available", "Last payment", "Oldest unpaid charge", "Days unpaid"],
          rows: [
            ...d.rows.map((r) => [
              r.customerName,
              r.status === "active" ? "Active" : r.status === "suspended" ? "Suspended" : "No account",
              amt(r.limit),
              amt(r.balance),
              amt(r.reserved),
              amt(r.available),
              csvDateTime(r.lastPaymentAt),
              csvDateTime(r.oldestUnpaidAt),
              r.oldestUnpaidDays,
            ]),
            ["Total", `${d.totals.customers} customers`, amt(d.totals.limit), amt(d.totals.outstanding), "", amt(d.totals.available), "", "", ""],
          ],
        },
      ];
    }
  }
}

export const reportCsv = (report: ReportData) => toCsv(reportCsvSections(report));
