/**
 * Component tests for Phase 6 (FR-06, US-06; §5.8), rendered to HTML with
 * react-dom/server from the /dev/ui fixtures: each report shows the SQL
 * totals (never its own sums), tables plus phone cards, the print heading,
 * the CSV link, and the dashboard tiles at the top of the board.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DashboardTiles } from "@/components/staff/board/dashboard-tiles";
import { FIXTURE_DASHBOARD, FIXTURE_EMPTY_REPORTS, FIXTURE_REPORT_NOW, FIXTURE_REPORT_RANGE, FIXTURE_REPORT_TODAY, FIXTURE_REPORTS } from "@/lib/fixtures/reports";
import { REPORTS, REPORT_TYPES } from "@/lib/reports/types";
import { ReportFrame } from "./report-frame";
import { ReportBody } from "./report-views";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; prefetch?: boolean }) => {
    delete rest.prefetch; // not an <a> attribute
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

function page(type: (typeof REPORT_TYPES)[number], empty = false) {
  const meta = REPORTS[type];
  return renderToStaticMarkup(
    <ReportFrame
      meta={meta}
      range={meta.ranged ? FIXTURE_REPORT_RANGE : null}
      today={FIXTURE_REPORT_TODAY}
      now={FIXTURE_REPORT_NOW}
      canteenName="BBC Cafeteria – CSU Main"
      csvHref={`/api/reports/${type}.csv`}
    >
      <ReportBody report={(empty ? FIXTURE_EMPTY_REPORTS : FIXTURE_REPORTS)[type]} />
    </ReportFrame>,
  );
}

describe("the report frame", () => {
  it("has the five reports as tabs (the current one marked), the range, Print and Download CSV", () => {
    const html = page("sales");
    for (const t of REPORT_TYPES) expect(html).toContain(REPORTS[t].title);
    expect(html).toMatch(/aria-current="page" aria-label="Sales by day"/);
    expect(text(html)).toContain("Mon, 30 Nov 2026 to Sat, 5 Dec 2026");
    expect(html).toContain('href="/api/reports/sales.csv"');
    expect(html).toContain("Print");
    // "This week" is the preset that matches; the tabs keep the range
    expect(html).toMatch(/aria-current="true"[^>]*data-testid="preset-this-week"/);
    expect(html).toContain('href="/staff/reports/payments?from=2026-11-30&amp;to=2026-12-05"');
    // A4 portrait and a heading that only prints
    expect(html).toContain("@page { size: A4 portrait; margin: 12mm; }");
    expect(html).toMatch(/hidden[^"]*print:flex/);
  });

  it("the credit report has no range form: balances are now", () => {
    const html = page("credit");
    expect(html).not.toContain('name="from"');
    expect(text(html)).toContain("Balances as of 4:30");
  });
});

describe("the reports show SQL's totals", () => {
  it("sales: gross, orders, average, settlements, a table with a total row and phone cards", () => {
    const t = text(page("sales"));
    for (const s of ["₱18,265.00", "217", "₱84.17", "₱10,530.00", "₱1,245.00", "Charged to accounts", "Unpaid", "₱60.00"]) expect(t).toContain(s);
    const html = page("sales");
    expect(html).toContain('data-testid="sales-table"');
    expect(html).toContain('data-testid="sales-table-cards"');
    expect(html).toContain("<tfoot");
  });

  it("top dishes: the top 10 as bars and every dish in the table", () => {
    const html = page("top-dishes");
    expect((html.match(/<li[^>]*grid-cols-\[minmax/g) ?? []).length).toBe(10);
    expect(text(html)).toContain("Calamansi juice"); // the 20th dish, only in the full list
    expect(text(html)).toContain("20 dishes");
  });

  it("orders: wait times in minutes, statuses as chips with a word, reasons and hours", () => {
    const html = page("orders");
    const t = text(html);
    for (const s of ["11.4 min", "19.0 min", "4.2 min", "9.0 min", "9 in 10 within", "Not picked up", "11 AM"]) expect(t).toContain(s);
    expect((html.match(/data-testid="status-chip"/g) ?? []).length).toBe(5);
  });

  it("payments: collected, cash expected in the drawer, charges apart, voided entries struck through", () => {
    const html = page("payments");
    const t = text(html);
    for (const s of ["₱18,010.00", "₱11,130.00", "Cash expected in the drawer", "No money moved: not collected.", "Wrong reference number", "Recorded on the wrong order"]) expect(t).toContain(s);
    expect(html).toMatch(/line-through[^>]*>₱60\.00/);
  });

  it("credit: balances with the oldest unpaid charge and a link to the customer", () => {
    const html = page("credit");
    const t = text(html);
    for (const s of ["₱440.00", "Jun Dela Cruz", "Suspended", "Thu, 26 Nov (9 days)", "Fri, 4 Dec (1 day)"]) expect(t).toContain(s);
    expect(html).toContain('href="/staff/customers/3f0c1a7e-0000-4000-8000-000000000010"');
  });

  it.each(REPORT_TYPES)("%s: an empty range says so instead of an empty table", (type) => {
    const html = page(type, true);
    expect(html).toContain('data-testid="report-empty"');
    expect(html).not.toContain("NaN");
  });
});

describe("dashboard tiles (top of /staff)", () => {
  it("shows today's figures in Big Shoulders; phones see two until More figures", () => {
    const html = renderToStaticMarkup(<DashboardTiles data={FIXTURE_DASHBOARD} />);
    const t = text(html);
    for (const s of ["Today so far", "49", "2 new, 2 preparing", "₱3,405.00", "₱3,230.00", "GCash", "₱440.00", "11.2 min", "Beef caldereta with rice, Leche flan"]) expect(t).toContain(s);
    expect(html).toContain("font-display");
    expect((html.match(/hidden md:block/g) ?? []).length).toBe(8);
    expect(html).toContain('aria-expanded="false"');
    const open = renderToStaticMarkup(<DashboardTiles data={FIXTURE_DASHBOARD} initialOpen />);
    expect(open).not.toContain("hidden md:block");
    expect(open).toContain("Fewer figures");
  });
});
