import { describe, expect, it } from "vitest";
import { initialNotifications, MAX_TOASTS, notificationHref, notificationsReducer, toAppNotification, type AppNotification } from "./live";

const SINCE = "2026-12-01T03:30:00.000000+00:00";

function n(id: string, createdAt: string, extra: Partial<AppNotification> = {}): AppNotification {
  return { id, kind: "order_preparing", title: "Preparing #047", body: "The kitchen has started your order.", orderCode: "C2G-7KQ2MD", readAt: null, createdAt, ...extra };
}

describe("notificationsReducer (§5.6: the bell and the pop-ups)", () => {
  it("pops up only unread notifications newer than the page, each once, oldest first", () => {
    let s = initialNotifications(1, SINCE);
    const old = n("old", "2026-12-01T03:20:00Z");
    const ready = n("ready", "2026-12-01T03:31:00.5+00:00", { kind: "order_ready", title: "#047 is ready" });
    const preparing = n("prep", "2026-12-01T03:30:00.000001+00:00"); // one microsecond after the page
    s = notificationsReducer(s, { type: "poll", unread: 3, latest: [ready, preparing, old] });
    expect(s.unread).toBe(3);
    expect(s.toasts.map((t) => t.id)).toEqual(["prep", "ready"]);
    // the same list again (a later poll, or the poll after a Realtime event): nothing new
    const again = notificationsReducer(s, { type: "poll", unread: 3, latest: [ready, preparing, old] });
    expect(again.toasts.map((t) => t.id)).toEqual(["prep", "ready"]);
    // read elsewhere already: no pop-up
    const read = notificationsReducer(s, { type: "poll", unread: 3, latest: [n("read", "2026-12-01T03:40:00Z", { readAt: "2026-12-01T03:41:00Z" })] });
    expect(read.toasts).toHaveLength(2);
  });

  it("keeps at most a few pop-ups, dismisses one, and takes a new count from the server", () => {
    let s = initialNotifications(0, SINCE);
    const many = Array.from({ length: 5 }, (_, i) => n(`n${i}`, `2026-12-01T03:4${i}:00Z`));
    s = notificationsReducer(s, { type: "poll", unread: 5, latest: many });
    expect(s.toasts.map((t) => t.id)).toEqual(["n2", "n3", "n4"].slice(-MAX_TOASTS));
    s = notificationsReducer(s, { type: "dismiss", id: "n3" });
    expect(s.toasts.map((t) => t.id)).toEqual(["n2", "n4"]);
    s = notificationsReducer(s, { type: "count", unread: 0 });
    expect(s.unread).toBe(0);
    expect(notificationsReducer(s, { type: "count", unread: 0 })).toBe(s);
  });
});

describe("toAppNotification", () => {
  it("maps a PostgREST row with the embedded order, and a Realtime row without it", () => {
    const row = { id: "1", kind: "order_ready", title: "#047 is ready", body: "Show #047 at the pickup counter.", read_at: null, created_at: SINCE };
    expect(toAppNotification({ ...row, orders: { code: "C2G-7KQ2MD" } })?.orderCode).toBe("C2G-7KQ2MD");
    expect(toAppNotification({ ...row, orders: [{ code: "C2G-7KQ2MD" }] })?.orderCode).toBe("C2G-7KQ2MD");
    expect(toAppNotification(row)).toMatchObject({ id: "1", kind: "order_ready", orderCode: null, readAt: null });
    expect(toAppNotification({ id: "1" })).toBeNull();
    expect(notificationHref({ orderCode: "C2G-7KQ2MD" })).toBe("/orders/C2G-7KQ2MD");
    expect(notificationHref({ orderCode: null })).toBe("/notifications");
  });
});
