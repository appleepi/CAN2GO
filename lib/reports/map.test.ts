/** Report JSON from SQL -> plain data: renaming and formatting only. */
import { describe, expect, it } from "vitest";
import { FIXTURE_DASHBOARD, FIXTURE_REPORTS } from "@/lib/fixtures/reports";
import { amount, mapCredit, mapDashboard, mapOrders, mapReport, mapSales, minutes } from "./map";
import { hourLabel, minutesText, reportErrorMessage } from "./words";

describe("amounts and minutes", () => {
  it("formats what SQL computed, without adding anything", () => {
    expect(amount(110)).toBe("110.00");
    expect(amount("84.17")).toBe("84.17");
    expect(amount(-10)).toBe("-10.00");
    expect(amount(null)).toBe("0.00");
    expect(amount("x")).toBe("0.00");
    expect(minutes(13.8)).toBe("13.8");
    expect(minutes(20)).toBe("20.0");
    expect(minutes(null)).toBeNull();
  });
});

describe("mappers", () => {
  it("maps a sales report as report_sales returns it", () => {
    const r = mapSales({ from: "2026-12-01", to: "2026-12-01", days: [{ day: "2026-12-01", picked_up: 4, gross: 325, average: 81.25, cash: 110, credit: 80 }], totals: { picked_up: 4, gross: 325 } });
    expect(r.days[0]).toEqual({ day: "2026-12-01", pickedUp: 4, gross: "325.00", average: "81.25", cash: "110.00", gcash: "0.00", maya: "0.00", bank: "0.00", other: "0.00", credit: "80.00", unpaid: "0.00", cancelled: 0 });
    expect(r.totals.gross).toBe("325.00");
  });

  it("is lenient about missing keys (an empty or older database)", () => {
    const o = mapOrders(null);
    expect(o.byStatus.total).toBe(0);
    expect(o.placedToReady).toEqual({ orders: 0, average: null, p90: null });
    expect(o.byHour).toEqual([]);
    expect(mapCredit({ rows: [{ status: "weird" }] }).rows[0].status).toBeNull();
    expect(mapDashboard({}).soldOut).toEqual({ count: 0, names: [] });
    expect(mapReport("top-dishes", undefined)).toEqual({ type: "top-dishes", data: { from: "", to: "", dishes: [], totals: { dishes: 0, quantity: 0, sales: "0.00", orders: 0 } } });
  });

  it("maps the fixtures", () => {
    expect(FIXTURE_DASHBOARD).toMatchObject({ ordersToday: 49, inQueue: 4, salesToday: "3405.00", avgWaitMinutes: "11.2" });
    const credit = FIXTURE_REPORTS.credit;
    if (credit.type !== "credit") throw new Error("credit");
    expect(credit.data.rows[0]).toMatchObject({ customerName: "Jun Dela Cruz", limit: "300.00", balance: "205.00", available: "95.00", oldestUnpaidDays: 9 });
  });
});

describe("words", () => {
  it("names hours, minutes and errors", () => {
    expect([0, 7, 11, 12, 13, 23].map(hourLabel)).toEqual(["12 AM", "7 AM", "11 AM", "12 PM", "1 PM", "11 PM"]);
    expect(minutesText("13.8")).toBe("13.8 min");
    expect(minutesText(null)).toBe("No orders");
    expect(reportErrorMessage("RANGE_TOO_LONG")).toContain("366 days");
    expect(reportErrorMessage("STAFF_ONLY")).toContain("staff");
    expect(reportErrorMessage("SOMETHING_ELSE")).toBe("The report didn't load. Check your connection, then try again.");
  });
});
