/**
 * Fixtures for the /dev/ui screens of the two admin tools (/staff/activity,
 * /staff/data). Shapes match what admin_activity_log() and
 * admin_demo_data_summary() return (lib/data/admin.ts maps them). Fictional.
 */
import type { ActivityEntry } from "@/lib/activity/labels";
import type { ActivityFilter } from "@/lib/activity/params";
import type { DemoCounts } from "@/lib/data/admin";

export const FIXTURE_ACTIVITY_FILTER: ActivityFilter = { action: "", from: "2026-11-24", to: "2026-11-30", page: 1 };

const OWNER = { actorId: "00000000-0000-4000-8000-0000000000a1", actorName: "Demo Owner" };
const KENT = { actorId: "00000000-0000-4000-8000-0000000000b2", actorName: "Kent Cruz" };
const LIZA = { actorId: "00000000-0000-4000-8000-0000000000b3", actorName: "Liza Uy" };
const ANA = { actorId: "00000000-0000-4000-8000-0000000000c4", actorName: "Ana Reyes" };

function entry(n: number, at: string, who: { actorId: string | null; actorName: string | null }, action: string, entity: string, subject: string | null, details: Record<string, unknown>): ActivityEntry {
  return { id: String(n), createdAt: at, ...who, action, entity, entityId: null, subject, details };
}

export const FIXTURE_ACTIVITY: ActivityEntry[] = [
  entry(212, "2026-11-30T08:41:00Z", OWNER, "report.run", "report", "sales", { from: "2026-11-23", to: "2026-11-29" }),
  entry(211, "2026-11-30T08:40:00Z", OWNER, "report.run", "report", "credit", { from: null, to: null }),
  entry(210, "2026-11-30T07:15:00Z", KENT, "payment.void", "payment", "C2G-7KQ4MX", { kind: "order_payment", method: "gcash", amount: 110 }),
  entry(209, "2026-11-30T05:02:00Z", KENT, "payment.record", "payment", "C2G-7KQ4MX", { kind: "order_payment", method: "cash", amount: 110 }),
  entry(208, "2026-11-30T05:02:00Z", KENT, "order.status", "order", "C2G-7KQ4MX", { from: "ready", to: "completed" }),
  entry(207, "2026-11-30T04:55:00Z", LIZA, "dish.set_availability", "menu_item", "Leche flan", { to: { is_available: false, servings_left: null } }),
  entry(206, "2026-11-30T04:31:00Z", LIZA, "order.status", "order", "C2G-P3WZ8D", { from: "processing", to: "cancelled", reason: "sold_out" }),
  entry(205, "2026-11-30T03:52:00Z", ANA, "order.place", "order", "C2G-7KQ4MX", { code: "C2G-7KQ4MX", pickup_no: 47, total: 110 }),
  entry(204, "2026-11-29T09:10:00Z", OWNER, "credit.account", "customer", "Franco Villanueva", {
    from: { limit: 300, status: "active" },
    to: { limit: 500, status: "active" },
  }),
  entry(203, "2026-11-29T09:05:00Z", OWNER, "user.set_role", "profile", "Liza Uy", { from: "customer", to: "staff" }),
  entry(202, "2026-11-28T00:12:00Z", OWNER, "dish.update", "menu_item", "Turon", { price: { from: 15, to: 20 } }),
  entry(201, "2026-11-27T23:00:00Z", { actorId: null, actorName: null }, "order.place", "order", "C2G-H2M9TA", {
    code: "C2G-H2M9TA",
    pickup_no: 1,
    total: 95,
  }),
];

export const FIXTURE_ACTIVITY_TOTAL = 212;

export const FIXTURE_DEMO_COUNTS: DemoCounts = { categories: 7, dishes: 32, customers: 12, creditAccounts: 3, orders: 100, payments: 92 };

export const FIXTURE_DEMO_COUNTS_EMPTY: DemoCounts = { categories: 0, dishes: 0, customers: 0, creditAccounts: 0, orders: 0, payments: 0 };
