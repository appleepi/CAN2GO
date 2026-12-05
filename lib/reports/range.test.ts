/** The report range in the URL (plan §5.8): Manila canteen days, default this week. */
import { describe, expect, it } from "vitest";
import {
  addDays,
  csvFileName,
  csvHref,
  defaultRange,
  formatDay,
  formatShortDay,
  matchingPreset,
  mondayOf,
  parseDay,
  parseReportRange,
  rangeLabel,
  reportHref,
  reportPresets,
} from "./range";

describe("days", () => {
  it("reads real calendar days only", () => {
    expect(parseDay("2026-12-01")).toBe("2026-12-01");
    expect(parseDay("2028-02-29")).toBe("2028-02-29");
    for (const bad of ["2026-02-30", "2026-13-01", "2026-12-1", "1 Dec 2026", "", undefined, "2026-12-01T00:00"]) expect(parseDay(bad), String(bad)).toBeNull();
  });

  it("adds days across months and years", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("weeks start on Monday", () => {
    expect(mondayOf("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(mondayOf("2026-12-05")).toBe("2026-11-30"); // Saturday
    expect(mondayOf("2026-12-06")).toBe("2026-11-30"); // Sunday belongs to the week before
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
  });

  it("formats days without moving them across a time zone", () => {
    expect(formatDay("2026-12-01")).toBe("Tue, 1 Dec 2026");
    expect(formatShortDay("2026-11-30")).toBe("Mon, 30 Nov");
  });
});

describe("parseReportRange", () => {
  const today = "2026-12-03"; // Thursday

  it("defaults to this week (Monday to today)", () => {
    expect(defaultRange(today)).toEqual({ from: "2026-11-30", to: "2026-12-03" });
    expect(parseReportRange({}, today)).toEqual({ range: { from: "2026-11-30", to: "2026-12-03" }, problem: null });
    expect(parseReportRange({ from: "nonsense", to: "2026-12-01" }, today).range).toEqual({ from: "2026-11-30", to: "2026-12-03" });
  });

  it("keeps a valid range; the first value of a repeated parameter wins", () => {
    expect(parseReportRange({ from: "2026-11-01", to: "2026-11-30" }, today)).toEqual({ range: { from: "2026-11-01", to: "2026-11-30" }, problem: null });
    expect(parseReportRange({ from: ["2026-11-02", "2026-01-01"], to: "2026-11-02" }, today).range).toEqual({ from: "2026-11-02", to: "2026-11-02" });
  });

  it("reports a reversed range and one over 366 days, like the SQL check", () => {
    expect(parseReportRange({ from: "2026-12-05", to: "2026-12-01" }, today).problem).toBe("INVALID_RANGE");
    expect(parseReportRange({ from: "2026-01-01", to: "2027-01-01" }, today).problem).toBeNull(); // 366 days
    expect(parseReportRange({ from: "2026-01-01", to: "2027-01-02" }, today).problem).toBe("RANGE_TOO_LONG");
  });
});

describe("presets, labels and links", () => {
  it("offers today, this week, last week and this month", () => {
    expect(reportPresets("2026-12-03").map((p) => [p.key, p.range.from, p.range.to])).toEqual([
      ["today", "2026-12-03", "2026-12-03"],
      ["this-week", "2026-11-30", "2026-12-03"],
      ["last-week", "2026-11-23", "2026-11-29"],
      ["this-month", "2026-12-01", "2026-12-03"],
    ]);
    expect(matchingPreset({ from: "2026-11-23", to: "2026-11-29" }, "2026-12-03")?.key).toBe("last-week");
    expect(matchingPreset({ from: "2026-11-24", to: "2026-11-29" }, "2026-12-03")).toBeNull();
  });

  it("words the range", () => {
    expect(rangeLabel({ from: "2026-12-01", to: "2026-12-01" })).toBe("Tue, 1 Dec 2026");
    expect(rangeLabel({ from: "2026-11-30", to: "2026-12-05" })).toBe("Mon, 30 Nov 2026 to Sat, 5 Dec 2026");
  });

  it("builds the page and CSV links and the file name", () => {
    const range = { from: "2026-11-30", to: "2026-12-05" };
    expect(reportHref("sales", range)).toBe("/staff/reports/sales?from=2026-11-30&to=2026-12-05");
    expect(csvHref("payments", range)).toBe("/api/reports/payments.csv?from=2026-11-30&to=2026-12-05");
    expect(csvHref("credit", range)).toBe("/api/reports/credit.csv");
    expect(csvFileName("sales", range, "2026-12-05")).toBe("can2go-sales-2026-11-30-to-2026-12-05.csv");
    expect(csvFileName("credit", null, "2026-12-05")).toBe("can2go-credit-2026-12-05.csv");
  });
});
