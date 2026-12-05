import { describe, expect, it } from "vitest";
import { FIXTURE_BOARD_NOW, FIXTURE_BOARD_ORDERS, fixtureBoardOrder } from "@/lib/fixtures/board";
import { ageLabel, arrivedIds, boardReducer, boardTitle, columnOf, groupBoard, pickupKey, primaryAction, shortName } from "./board";
import type { OrderPatch, StaffOrder } from "./types";

function patchOf(o: StaffOrder, changes: Partial<OrderPatch>): OrderPatch {
  const { lines: _lines, payment: _payment, customerId: _c, customerName: _n, ...patch } = o;
  void _lines;
  void _payment;
  void _c;
  void _n;
  return { ...patch, ...changes };
}

describe("board columns (§5.5)", () => {
  it("puts Placed in New, Preparing, Ready, and picked up / cancelled in Done today", () => {
    expect(["pending", "processing", "ready", "completed", "cancelled"].map((s) => columnOf(s as StaffOrder["status"]))).toEqual([
      "new",
      "preparing",
      "ready",
      "done",
      "done",
    ]);
    const g = groupBoard(FIXTURE_BOARD_ORDERS);
    expect(Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((o) => o.pickupNo)]))).toEqual({
      new: [48, 49],
      preparing: [46, 47],
      ready: [45],
      done: [44, 43, 42, 41], // newest first
    });
  });

  it("sorts by pickup time, ASAP counting as the time it was placed", () => {
    const asapLate = { ...fixtureBoardOrder(48), id: "a", pickupNo: 60, pickupAt: null, placedAt: "2026-11-30T04:10:00Z" };
    const laterEarly = { ...fixtureBoardOrder(48), id: "b", pickupNo: 61, pickupAt: "2026-11-30T04:05:00Z", placedAt: "2026-11-30T03:00:00Z" };
    const asapEarly = { ...fixtureBoardOrder(48), id: "c", pickupNo: 62, pickupAt: null, placedAt: "2026-11-30T04:00:00Z" };
    expect(groupBoard([asapLate, laterEarly, asapEarly]).new.map((o) => o.id)).toEqual(["c", "b", "a"]);
    expect(pickupKey(laterEarly)).toBe(Date.parse("2026-11-30T04:05:00Z"));
  });

  it("has one primary button per live status, none when finished", () => {
    expect(primaryAction("pending")).toEqual({ label: "Start preparing", next: "processing" });
    expect(primaryAction("processing")).toEqual({ label: "Mark ready", next: "ready" });
    expect(primaryAction("ready")).toEqual({ label: "Hand over", next: "completed" });
    expect(primaryAction("completed")).toBeNull();
    expect(primaryAction("cancelled")).toBeNull();
  });
});

describe("card words", () => {
  it("shows the first name and last initial only", () => {
    expect(shortName("Ana Reyes")).toBe("Ana R.");
    expect(shortName("  Maria  Clara   Santos ")).toBe("Maria S.");
    expect(shortName("Jun Dela Cruz")).toBe("Jun D.");
    expect(shortName("Leo de los Santos")).toBe("Leo S.");
    expect(shortName("Cher")).toBe("Cher");
    expect(shortName("")).toBe("Customer");
  });

  it("words the age: Just now, 8 min, 1 h 5 min", () => {
    const now = Date.parse(FIXTURE_BOARD_NOW);
    expect(ageLabel(new Date(now - 30_000).toISOString(), now)).toBe("Just now");
    expect(ageLabel(new Date(now - 8 * 60_000 - 59_000).toISOString(), now)).toBe("8 min");
    expect(ageLabel(new Date(now - 65 * 60_000).toISOString(), now)).toBe("1 h 5 min");
    expect(ageLabel(new Date(now - 120 * 60_000).toISOString(), now)).toBe("2 h");
    expect(ageLabel(new Date(now + 60_000).toISOString(), now)).toBe("Just now"); // clock skew
  });

  it("puts the number of new orders in the tab title", () => {
    expect(boardTitle(2)).toBe("(2) New orders | CAN2GO staff");
    expect(boardTitle(0)).toBe("Order board | CAN2GO staff");
  });
});

describe("boardReducer (§8.4: events and polls render the same board)", () => {
  const placed = fixtureBoardOrder(48); // updatedAt = placed 4 min ago
  const later = (minutes: number) => new Date(Date.parse(placed.updatedAt) + minutes * 60_000).toISOString();

  it("moves a card at once on a newer event, keeping its lines, customer and payment", () => {
    const next = boardReducer(FIXTURE_BOARD_ORDERS, { type: "event", order: patchOf(placed, { status: "processing", acceptedAt: later(1), updatedAt: later(1) }) });
    const moved = next.find((o) => o.id === placed.id)!;
    expect(moved.status).toBe("processing");
    expect(moved.lines).toBe(placed.lines);
    expect(moved.customerName).toBe("Ana Reyes");
    expect(moved.payment).toBe(placed.payment);
    expect(groupBoard(next).preparing.map((o) => o.pickupNo)).toContain(48);
  });

  it("ignores stale events and events for orders it doesn't have (the next poll brings those, with lines)", () => {
    const stale = boardReducer(FIXTURE_BOARD_ORDERS, { type: "event", order: patchOf(placed, { status: "processing", updatedAt: later(-10) }) });
    expect(stale).toBe(FIXTURE_BOARD_ORDERS);
    const unknown = boardReducer(FIXTURE_BOARD_ORDERS, { type: "event", order: patchOf(placed, { id: "someone-new", updatedAt: later(1) }) });
    expect(unknown).toBe(FIXTURE_BOARD_ORDERS);
  });

  it("lets a poll decide the list (new orders appear, gone ones go) but keeps a card an event already moved further", () => {
    const moved = boardReducer(FIXTURE_BOARD_ORDERS, { type: "event", order: patchOf(placed, { status: "processing", updatedAt: later(2) }) });
    const arrived: StaffOrder = { ...placed, id: "new-one", pickupNo: 50, code: "C2G-NNNNNN" };
    // a poll that started before the event: #048 still Placed there
    const polled = [...FIXTURE_BOARD_ORDERS.filter((o) => o.pickupNo !== 41), arrived];
    const next = boardReducer(moved, { type: "poll", orders: polled });
    expect(next.map((o) => o.pickupNo).sort()).toEqual([42, 43, 44, 45, 46, 47, 48, 49, 50]);
    expect(next.find((o) => o.id === placed.id)?.status).toBe("processing");
    // a newer poll wins, with its payment
    const paid = { ...placed, status: "processing" as const, updatedAt: later(3), payment: { status: "paid" as const, method: "gcash" as const } };
    const after = boardReducer(next, { type: "poll", orders: [paid] });
    expect(after).toEqual([paid]);
  });

  it("finds the orders that just arrived (Placed ones not shown before)", () => {
    const arrived: StaffOrder = { ...placed, id: "new-one" };
    expect(arrivedIds(FIXTURE_BOARD_ORDERS, [...FIXTURE_BOARD_ORDERS, arrived])).toEqual(["new-one"]);
    expect(arrivedIds(FIXTURE_BOARD_ORDERS, FIXTURE_BOARD_ORDERS)).toEqual([]);
    expect(arrivedIds([], [{ ...arrived, status: "ready" }])).toEqual([]);
  });
});
