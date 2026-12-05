import { describe, expect, it } from "vitest";
import { isNewer, liveOrderReducer, patchFromRow, timeKey } from "./live";
import { UNPAID, type MyOrder, type OrderPatch } from "./types";

const BASE: MyOrder = {
  id: "00000000-0000-4000-8000-000000000101",
  code: "C2G-7KQ2MD",
  orderDay: "2026-12-01",
  pickupNo: 47,
  status: "pending",
  pickupAt: null,
  paymentPreference: "counter",
  note: null,
  total: "110.00",
  placedAt: "2026-12-01T03:52:00.000000+00:00",
  acceptedAt: null,
  readyAt: null,
  completedAt: null,
  cancelledAt: null,
  cancelReason: null,
  cancelNote: null,
  updatedAt: "2026-12-01T03:52:00.000000+00:00",
  payment: UNPAID,
  lines: [{ id: "l1", dishId: "d1", name: "Chicken adobo with rice", unitPrice: "75.00", quantity: 1, lineTotal: "75.00", note: null }],
};

const PATCH: OrderPatch = { ...BASE };
delete (PATCH as Partial<MyOrder>).lines;
delete (PATCH as Partial<MyOrder>).payment;
const preparing = { ...PATCH, status: "processing" as const, acceptedAt: "2026-12-01T03:58:00+00:00", updatedAt: "2026-12-01T03:58:00.100000+00:00" };
const ready = { ...preparing, status: "ready" as const, readyAt: "2026-12-01T04:05:00+00:00", updatedAt: "2026-12-01T04:05:00.200000+00:00" };

describe("timeKey", () => {
  it("reads Postgres and ISO spellings to the microsecond", () => {
    const a = timeKey("2026-12-01 03:58:00.100001+00");
    const b = timeKey("2026-12-01T03:58:00.100001+00:00");
    const c = timeKey("2026-12-01T11:58:00.100001+08:00");
    expect(a).toBe(b);
    expect(b).toBe(c);
    expect(timeKey("2026-12-01T03:58:00.100002Z") - a).toBe(1);
    expect(timeKey("2026-12-01T03:58:00Z")).toBe(Date.parse("2026-12-01T03:58:00Z") * 1000);
    expect(timeKey("not a time")).toBeNaN();
  });
});

describe("liveOrderReducer (§8.4: events and polls render the same state)", () => {
  it("applies a newer Realtime event and keeps the lines", () => {
    const next = liveOrderReducer(BASE, { type: "event", order: preparing });
    expect(next.status).toBe("processing");
    expect(next.acceptedAt).toBe(preparing.acceptedAt);
    expect(next.lines).toBe(BASE.lines);
  });

  it("applies a newer poll result whole", () => {
    const polled: MyOrder = { ...ready, lines: BASE.lines.slice(), payment: UNPAID };
    expect(liveOrderReducer(BASE, { type: "poll", order: polled })).toBe(polled);
  });

  it("ignores out-of-order events: Ready first, then the older Preparing event", () => {
    let s = liveOrderReducer(BASE, { type: "event", order: ready });
    s = liveOrderReducer(s, { type: "event", order: preparing });
    expect(s.status).toBe("ready");
    expect(s.readyAt).toBe(ready.readyAt);
  });

  it("ignores a stale poll that arrives after a newer event", () => {
    let s = liveOrderReducer(BASE, { type: "event", order: ready });
    s = liveOrderReducer(s, { type: "poll", order: { ...preparing, lines: BASE.lines, payment: UNPAID } });
    expect(s.status).toBe("ready");
  });

  it("ignores the same update twice (event, then a poll with the same row)", () => {
    const s1 = liveOrderReducer(BASE, { type: "event", order: preparing });
    const s2 = liveOrderReducer(s1, { type: "poll", order: { ...preparing, lines: BASE.lines, payment: UNPAID } });
    expect(s2).toBe(s1);
  });

  it("takes the payment status from a poll of the same version (a payment touched updated_at; the event came first)", () => {
    const paidAt = { ...preparing, updatedAt: "2026-12-01T04:00:00.300000+00:00" };
    const s1 = liveOrderReducer(BASE, { type: "event", order: paidAt });
    expect(s1.payment).toBe(UNPAID); // events keep the payment shown
    const s2 = liveOrderReducer(s1, { type: "poll", order: { ...paidAt, lines: BASE.lines, payment: { status: "paid", method: "gcash" } } });
    expect(s2.payment).toEqual({ status: "paid", method: "gcash" });
    expect(s2.status).toBe("processing");
    // an OLDER poll never changes it back
    const s3 = liveOrderReducer(s2, { type: "poll", order: { ...preparing, lines: BASE.lines, payment: UNPAID } });
    expect(s3.payment).toEqual({ status: "paid", method: "gcash" });
  });

  it("on a tie in updated_at, only a step forward wins", () => {
    const tieBack = { ...preparing, status: "pending" as const };
    const s = liveOrderReducer(liveOrderReducer(BASE, { type: "event", order: preparing }), { type: "event", order: tieBack });
    expect(s.status).toBe("processing");
    expect(isNewer(preparing, { ...preparing, status: "ready" })).toBe(true);
  });

  it("ignores another order's events and empty polls", () => {
    expect(liveOrderReducer(BASE, { type: "event", order: { ...ready, id: "someone-else" } })).toBe(BASE);
    expect(liveOrderReducer(BASE, { type: "poll", order: null })).toBe(BASE);
  });

  it("a cancelled order stays cancelled when an older Preparing event arrives late", () => {
    const cancelled = { ...PATCH, status: "cancelled" as const, cancelledAt: "2026-12-01T03:55:00Z", cancelReason: "customer_request" as const, updatedAt: "2026-12-01T03:55:00Z" };
    const early = { ...preparing, updatedAt: "2026-12-01T03:54:00Z" };
    const s = liveOrderReducer(liveOrderReducer(BASE, { type: "event", order: cancelled }), { type: "event", order: early });
    expect(s.status).toBe("cancelled");
  });
});

describe("patchFromRow (a Realtime payload's new row)", () => {
  it("maps the snake_case columns", () => {
    const p = patchFromRow({
      id: BASE.id, code: BASE.code, order_day: "2026-12-01", pickup_no: 47, status: "ready", pickup_at: null,
      payment_preference: "counter", note: null, total: 110, placed_at: BASE.placedAt, accepted_at: preparing.acceptedAt,
      ready_at: ready.readyAt, completed_at: null, cancelled_at: null, cancel_reason: null, cancel_note: null,
      updated_at: ready.updatedAt, customer_id: "not copied", client_request_id: "not copied",
    });
    expect(p).toMatchObject({ status: "ready", total: "110.00", pickupNo: 47, readyAt: ready.readyAt });
    expect(p).not.toHaveProperty("customer_id");
  });

  it("returns null for something that isn't an order row", () => {
    expect(patchFromRow({ id: "x" })).toBeNull();
    expect(patchFromRow({ ...{ id: "x", code: "C", status: "eaten", updated_at: "t", placed_at: "t", total: "1.00" } })).toBeNull();
  });
});
