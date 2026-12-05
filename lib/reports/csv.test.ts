/** CSV export (plan §5.8, §12): BOM, RFC 4180 quoting and the formula-injection guard. */
import { describe, expect, it } from "vitest";
import { FIXTURE_REPORTS } from "@/lib/fixtures/reports";
import { BOM, amt, csvCell, csvDateTime, reportCsv, reportCsvSections, toCsv } from "./csv";
import { REPORT_TYPES } from "./types";

describe("csvCell", () => {
  it("guards text that a spreadsheet would run as a formula", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell("+639170000001")).toBe("'+639170000001");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tcmd")).toBe("'\tcmd");
    expect(csvCell("\rcmd")).toBe(`"'\rcmd"`);
  });

  it("quotes commas, quotes and line breaks (RFC 4180)", () => {
    expect(csvCell("Dela Cruz, Jun")).toBe(`"Dela Cruz, Jun"`);
    expect(csvCell('Sago"t')).toBe(`"Sago""t"`);
    expect(csvCell("two\nlines")).toBe(`"two\nlines"`);
    expect(csvCell("Sago't gulaman")).toBe("Sago't gulaman");
  });

  it("writes amounts as plain numbers (negative ones too) and guards anything else passed as an amount", () => {
    expect(csvCell(amt("1234.50"))).toBe("1234.50");
    expect(csvCell(amt("-10.00"))).toBe("-10.00");
    expect(csvCell({ amount: "-1+1" })).toBe("'-1+1");
    expect(csvCell(amt(null))).toBe("");
    expect(csvCell(17)).toBe("17");
    expect(csvCell(Number.NaN)).toBe("");
    expect(csvCell(null)).toBe("");
  });
});

describe("toCsv", () => {
  it("starts with a BOM, ends rows with CRLF and separates sections with a blank line", () => {
    const csv = toCsv([
      { title: "One", header: ["A", "B"], rows: [["x", 1]] },
      { header: ["C"], rows: [] },
    ]);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv.slice(1)).toBe("One\r\nA,B\r\nx,1\r\n\r\nC\r\n");
  });

  it("writes times in Manila", () => {
    expect(csvDateTime("2026-12-02T04:12:00Z")).toBe("2026-12-02 12:12");
    expect(csvDateTime(null)).toBeNull();
  });
});

describe("reportCsv: every report, from the fixtures", () => {
  it.each(REPORT_TYPES)("%s has a header row and a row per table row", (type) => {
    const sections = reportCsvSections(FIXTURE_REPORTS[type]);
    expect(sections.length).toBeGreaterThan(0);
    for (const s of sections) for (const r of s.rows) expect(r.length, s.title).toBe(s.header.length);
    expect(reportCsv(FIXTURE_REPORTS[type]).startsWith(BOM)).toBe(true);
  });

  it("sales: one line per day plus the total, amounts as numbers", () => {
    const lines = reportCsv(FIXTURE_REPORTS.sales).slice(1).split("\r\n");
    expect(lines[1]).toBe("Date,Orders picked up,Gross sales,Average order,Cash,GCash,Maya,Bank transfer,Other,Charged to accounts,Unpaid,Orders cancelled");
    expect(lines[2]).toBe("2026-11-30,38,3215.00,84.61,1870.00,645.00,380.00,120.00,0.00,200.00,0.00,2");
    expect(lines[8]).toBe("Total,217,18265.00,84.17,10530.00,3790.00,2170.00,325.00,145.00,1245.00,60.00,9");
  });

  it("payments: a customer name that looks like a formula is guarded", () => {
    const report = structuredClone(FIXTURE_REPORTS.payments);
    if (report.type !== "payments") throw new Error("payments");
    report.data.voided[0].customerName = "=cmd|' /C calc'!A0";
    report.data.voided[0].voidReason = "+1 (wrong)";
    const csv = reportCsv(report);
    expect(csv).toContain(`'=cmd|' /C calc'!A0`);
    expect(csv).toContain("'+1 (wrong)");
    expect(csv).not.toMatch(/,=cmd/);
  });
});
