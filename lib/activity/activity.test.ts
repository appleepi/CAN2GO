/** /staff/activity words and URL filter (plan §6, §9; backlog: report.run rows). */
import { describe, expect, it } from "vitest";
import { ACTION_GROUPS, ACTION_LABEL, actionLabel, actorText, describeEntry } from "./labels";
import { activityHref, pageCount, parseActivityParams } from "./params";

describe("action labels", () => {
  it("has a readable label for every action the migrations and make-admin write", () => {
    const written = [
      "order.place", "order.status", "payment.record", "payment.void", "credit.account", "dish.set_availability",
      "dish.create", "dish.update", "category.create", "category.update", "ordering.pause", "ordering.resume",
      "settings.update", "user.set_role", "user.deactivate", "user.reactivate", "user.make_admin_script",
      "customer.note_saved", "customer.note_cleared", "customer.anonymize", "report.run", "demo.clear",
    ];
    for (const action of written) expect(ACTION_LABEL[action], action).toBeTruthy();
    expect(Object.keys(ACTION_LABEL).sort()).toEqual([...written].sort());
    // no action is in two groups
    expect(ACTION_GROUPS.flatMap((g) => Object.keys(g.actions))).toHaveLength(written.length);
  });

  it("shows an unknown key as it is rather than hiding the row", () => {
    expect(actionLabel("report.run")).toBe("Report run");
    expect(actionLabel("something.new")).toBe("something.new");
  });

  it("names the actor, or says it was the system", () => {
    expect(actorText({ actorId: "u1", actorName: "Kent Cruz" })).toBe("Kent Cruz");
    expect(actorText({ actorId: "u1", actorName: null })).toBe("Removed account");
    expect(actorText({ actorId: null, actorName: null })).toBe("System (seed or SQL editor)");
  });
});

describe("describeEntry", () => {
  it("report.run: the report's title and range, or 'balances now' for credit", () => {
    expect(describeEntry({ action: "report.run", subject: "sales", details: { from: "2026-11-23", to: "2026-11-29" } })).toBe(
      "Sales by day, Mon, 23 Nov 2026 to Sun, 29 Nov 2026",
    );
    expect(describeEntry({ action: "report.run", subject: "top-dishes", details: { from: "2026-11-27", to: "2026-11-27" } })).toBe(
      "Top dishes, Fri, 27 Nov 2026",
    );
    expect(describeEntry({ action: "report.run", subject: "credit", details: { from: null, to: null } })).toBe(
      "Credit balances (balances now)",
    );
  });

  it("orders: code, total, pickup number; status changes with the words customers see", () => {
    expect(describeEntry({ action: "order.place", subject: "C2G-ABC234", details: { code: "C2G-ABC234", pickup_no: 47, total: 110 } })).toBe(
      "C2G-ABC234 · ₱110.00 · pickup #047",
    );
    expect(describeEntry({ action: "order.status", subject: "C2G-ABC234", details: { from: "pending", to: "processing" } })).toBe(
      "C2G-ABC234 · Placed → Preparing",
    );
    expect(
      describeEntry({ action: "order.status", subject: "C2G-ABC234", details: { from: "ready", to: "cancelled", reason: "not_picked_up" } }),
    ).toBe("C2G-ABC234 · Ready → Cancelled · reason: Not picked up");
  });

  it("payments and voids: kind, method, amount", () => {
    expect(describeEntry({ action: "payment.record", subject: "C2G-ABC234", details: { kind: "order_payment", method: "gcash", amount: 110 } })).toBe(
      "C2G-ABC234 · Order payment · GCash · ₱110.00",
    );
    expect(describeEntry({ action: "payment.void", subject: "C2G-ABC234", details: { kind: "credit_charge", method: "credit", amount: 95 } })).toBe(
      "C2G-ABC234 · Charged to account · ₱95.00",
    );
  });

  it("menu, people, settings and demo data", () => {
    expect(
      describeEntry({ action: "dish.set_availability", subject: "Leche flan", details: { to: { is_available: false, servings_left: null } } }),
    ).toBe("Leche flan · sold out");
    expect(describeEntry({ action: "dish.update", subject: "Turon", details: { price: { from: 15, to: 20 }, is_active: false } })).toBe(
      "Turon · price ₱15.00 → ₱20.00 · hidden",
    );
    expect(describeEntry({ action: "user.set_role", subject: "Kent Cruz", details: { from: "customer", to: "staff" } })).toBe(
      "Kent Cruz · Customer → Staff",
    );
    expect(
      describeEntry({ action: "credit.account", subject: "Franco Villanueva", details: { from: null, to: { limit: 500, status: "active" } } }),
    ).toBe("Franco Villanueva · opened: limit ₱500.00, active");
    expect(describeEntry({ action: "settings.update", subject: null, details: { changed: ["open_time", "max_active_orders"] } })).toBe(
      "changed: open time, max active orders",
    );
    expect(
      describeEntry({
        action: "demo.clear",
        subject: null,
        details: { deleted: { orders: 88, payments: 80, dishes: 31 }, kept: { dishes: 1, categories: 0, customers: 0 } },
      }),
    ).toBe("deleted 88 orders, 80 ledger entries, 31 dishes · kept 1 dish (used by real orders)");
  });
});

describe("parseActivityParams", () => {
  const today = "2026-11-27";

  it("defaults to every action over the last 7 days, page 1", () => {
    expect(parseActivityParams({}, today)).toEqual({ filter: { action: "", from: "2026-11-21", to: today, page: 1 }, problem: null });
  });

  it("keeps a known action and a valid range; drops unknown actions and bad pages", () => {
    expect(parseActivityParams({ action: "report.run", from: "2026-11-01", to: "2026-11-30", page: "3" }, today)).toEqual({
      filter: { action: "report.run", from: "2026-11-01", to: "2026-11-30", page: 3 },
      problem: null,
    });
    expect(parseActivityParams({ action: "drop table", page: "-2" }, today).filter).toMatchObject({ action: "", page: 1 });
    expect(parseActivityParams({ page: "abc" }, today).filter.page).toBe(1);
  });

  it("reports a reversed or too long range", () => {
    expect(parseActivityParams({ from: "2026-11-30", to: "2026-11-01" }, today).problem).toBe("INVALID_RANGE");
    expect(parseActivityParams({ from: "2025-01-01", to: "2026-11-01" }, today).problem).toBe("RANGE_TOO_LONG");
  });

  it("builds links and page counts", () => {
    expect(activityHref({ action: "report.run", from: "2026-11-21", to: "2026-11-27", page: 2 })).toBe(
      "/staff/activity?action=report.run&from=2026-11-21&to=2026-11-27&page=2",
    );
    expect(activityHref({ action: "", from: "2026-11-21", to: "2026-11-27", page: 1 })).toBe("/staff/activity?from=2026-11-21&to=2026-11-27");
    expect(pageCount(0)).toBe(1);
    expect(pageCount(50)).toBe(1);
    expect(pageCount(51)).toBe(2);
  });
});
