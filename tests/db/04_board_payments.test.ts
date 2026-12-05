/**
 * Phase 4 database tests: the staff status functions, order payments, the
 * append-only ledger, the hand-over, the staff reads and Mark all as read.
 * FR-04, US-04, FR-03 + BR-6, FR-05 (order payments), BR-2, BR-3; plan §5.5,
 * §5.6, §5.7, §8.2, §8.3 rows 1-5, §9.
 *
 * Every test runs in one transaction that is rolled back, with the menu seed
 * loaded inside it. "Now" is pinned: Tuesday 1 Dec 2026, 11:30 AM in Manila.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  actAs,
  actAsServiceRole,
  actAsSuperuser,
  connect,
  createUser,
  sqlError,
  withRollback,
  type SignupMeta,
} from "./helpers";

// Today's demo data only: the Phase 6 history below its marker is tested in 06_reports.test.ts
const SEED_SQL = readFileSync(path.join(__dirname, "../../supabase/seed.sql"), "utf8").split("-- ==== DEMO HISTORY (Phase 6) ====")[0];
const DEMO_ORDERS_MARKER = "-- ==== DEMO CUSTOMERS AND ORDERS (Phase 3) ====";
const MENU_SEED_SQL = SEED_SQL.split(DEMO_ORDERS_MARKER)[0];
const NOW = "2026-12-01 11:30:00+08";
const TODAY = "2026-12-01";

const STATUSES = ["pending", "processing", "ready", "completed", "cancelled"] as const;
type Status = (typeof STATUSES)[number];

let client: pg.Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.end();
});

// Helpers ---------------------------------------------------------------------------------------

function signup(name: string): SignupMeta {
  return { full_name: name, customer_type: "student", privacy_consent: true, privacy_notice_version: "v1" };
}

type Cast = { admin: string; staff: string; inactive: string; a: string; b: string };

/** An admin, a staff member, a deactivated staff member and two customers (A and B). */
async function cast(c: pg.Client): Promise<Cast> {
  return {
    admin: await createUser(c, { email: "owner@example.com", meta: signup("Demo Owner"), role: "admin" }),
    staff: await createUser(c, { email: "crew@example.com", meta: signup("Kent Cruz"), role: "staff" }),
    inactive: await createUser(c, { email: "gone@example.com", meta: signup("Old Crew"), role: "staff", isActive: false }),
    a: await createUser(c, { email: "ana@example.com", meta: signup("Ana Reyes") }),
    b: await createUser(c, { email: "ben@example.com", meta: signup("Ben Tan") }),
  };
}

async function pinNow(c: pg.Client, at: string) {
  await c.query("select set_config('app.now_override', $1, true)", [at]);
}

/** Dish name -> id for the current transaction's seed (read as the superuser in setup). */
let dishIds = new Map<string, string>();

async function setup(c: pg.Client): Promise<Cast> {
  await c.query(MENU_SEED_SQL);
  await pinNow(c, NOW);
  const { rows } = await c.query<{ id: string; name: string }>("select id, name from public.menu_items");
  dishIds = new Map(rows.map((r) => [r.name, r.id]));
  return cast(c);
}

function dish(name: string): string {
  const id = dishIds.get(name);
  if (!id) throw new Error(`no dish ${name}`);
  return id;
}

async function servings(c: pg.Client, name: string): Promise<number | null> {
  const { rows } = await c.query<{ s: number | null }>("select servings_left as s from public.menu_items where name = $1", [name]);
  return rows[0].s;
}

async function customerId(c: pg.Client, userId: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>("select id from public.customers where user_id = $1", [userId]);
  return rows[0].id;
}

async function count(c: pg.Client, sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await c.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params);
  return rows[0].n;
}

type Order = { id: string; code: string; pickup_no: number; status: Status; total: string };

/** place_order as whoever the transaction is acting as. Lines: [dish name, quantity]. */
async function place(c: pg.Client, items: [string, number][]): Promise<Order> {
  const lines = [];
  for (const [name, quantity] of items) lines.push({ dish_id: dish(name), quantity });
  const { rows } = await c.query<Order>(
    "select * from public.place_order($1::jsonb, null, 'counter', null, $2::uuid)",
    [JSON.stringify(lines), randomUUID()],
  );
  return rows[0];
}

/**
 * An order for `userId`'s customer, written directly as the superuser in any
 * status (as the seed does), one Turon. With `settled`, plus one cash payment.
 */
async function makeOrder(c: pg.Client, userId: string, status: Status, settled = false): Promise<Order> {
  await actAsSuperuser(c);
  const { rows } = await c.query<Order>(
    `with n as (
       insert into public.daily_counters as d (day, last_pickup_no) values ($2, 1)
       on conflict (day) do update set last_pickup_no = d.last_pickup_no + 1
       returning last_pickup_no
     )
     insert into public.orders (code, order_day, pickup_no, customer_id, status, total, client_request_id,
                                placed_at, accepted_at, ready_at, completed_at, cancelled_at, cancel_reason)
     select public.new_order_code(), $2, n.last_pickup_no, $1, $3::public.order_status, 15.00, gen_random_uuid(),
            now(),
            case when $3::text in ('processing', 'ready', 'completed') then now() end,
            case when $3::text in ('ready', 'completed') then now() end,
            case when $3::text = 'completed' then now() end,
            case when $3::text = 'cancelled' then now() end,
            case when $3::text = 'cancelled' then 'sold_out'::public.cancel_reason end
     from n
     returning id, code, pickup_no, status, total`,
    [await customerId(c, userId), TODAY, status],
  );
  const order = rows[0];
  await c.query(
    `insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity)
     select $1, id, name, price, 1 from public.menu_items where name = 'Turon'`,
    [order.id],
  );
  if (settled) await settle(c, order.id);
  return order;
}

/** One cash payment equal to the total, written directly as the superuser. */
async function settle(c: pg.Client, orderId: string) {
  await c.query(
    `insert into public.payments (order_id, customer_id, kind, method, amount, cash_received)
     select o.id, o.customer_id, 'order_payment', 'cash', o.total, o.total from public.orders o where o.id = $1`,
    [orderId],
  );
}

async function statusOf(c: pg.Client, orderId: string): Promise<Status> {
  const { rows } = await c.query("select status from public.orders where id = $1", [orderId]);
  return rows[0].status;
}

const SET_STATUS = "select * from public.staff_set_order_status($1, $2::public.order_status, $3::public.order_status)";
const CANCEL = "select * from public.staff_cancel_order($1, $2::public.order_status, $3::public.cancel_reason, $4)";
const PAY = "select * from public.record_order_payment($1, $2::public.payment_method, $3, $4, $5, $6)";
const HAND_OVER =
  "select public.staff_hand_over($1, $2::public.order_status, $3::public.payment_method, $4, $5, $6, $7) as result";

// Structure ---------------------------------------------------------------------------------------

describe("payments table: RLS on, select only for the API roles, the §8.1 index (§9, NFR-02)", () => {
  it("has RLS enabled and grants authenticated select only, anon nothing", async () => {
    const rls = await client.query("select relrowsecurity from pg_class where oid = 'public.payments'::regclass");
    expect(rls.rows[0].relrowsecurity).toBe(true);
    const { rows } = await client.query(
      `select r.role, p.priv, has_table_privilege(r.role, 'public.payments', p.priv) as ok
         from (values ('anon'), ('authenticated')) r(role),
              (values ('select'), ('insert'), ('update'), ('delete'), ('truncate')) p(priv)`,
    );
    for (const row of rows) {
      expect(row.ok, `${row.role} ${row.priv}`).toBe(row.role === "authenticated" && row.priv === "select");
    }
  });

  it("has the one-settlement partial unique index", async () => {
    const { rows } = await client.query("select indexdef from pg_indexes where indexname = 'one_settlement_per_order'");
    expect(rows[0].indexdef).toContain("UNIQUE");
    expect(rows[0].indexdef).toContain("(order_id)");
    expect(rows[0].indexdef).toMatch(/voided_at IS NULL/);
  });

  it("lets only signed-in users call the Phase 4 RPCs, and nobody call the internal functions", async () => {
    const { rows } = await client.query(
      `select f, r.role, has_function_privilege(r.role, f, 'execute') as ok
         from (values ('public.staff_set_order_status(uuid, public.order_status, public.order_status)'),
                      ('public.staff_cancel_order(uuid, public.order_status, public.cancel_reason, text)'),
                      ('public.record_order_payment(uuid, public.payment_method, numeric, text, numeric, text)'),
                      ('public.staff_hand_over(uuid, public.order_status, public.payment_method, numeric, text, numeric, text)'),
                      ('public.order_payment_status(uuid)'), ('public.my_orders(text, boolean)'),
                      ('public.staff_orders(date, public.order_status, text, integer)'),
                      ('public.staff_order_detail(text)'), ('public.mark_all_notifications_read()')) fn(f),
              (values ('anon'), ('authenticated')) r(role)`,
    );
    for (const row of rows) expect(row.ok, `${row.role} ${row.f}`).toBe(row.role === "authenticated");
    const internal = await client.query(
      `select f, r.role, has_function_privilege(r.role, f, 'execute') as ok
         from (values ('public.order_is_settled(uuid)'), ('public.return_order_servings(uuid)'), ('public.payments_guard()')) fn(f),
              (values ('anon'), ('authenticated'), ('public')) r(role)`,
    );
    for (const row of internal.rows) expect(row.ok, `${row.role} ${row.f}`).toBe(false);
  });
});

// The status machine through the staff functions (§8.2) -------------------------------------------------

describe("status machine: every from -> to for every role (§8.2, table-driven)", () => {
  const ALLOWED_FOR_STAFF = new Set([
    "pending>processing",
    "pending>cancelled",
    "processing>ready",
    "processing>cancelled",
    "ready>completed",
    "ready>cancelled",
  ]);
  type Role = "anon" | "owner" | "other customer" | "inactive staff" | "staff" | "admin";
  const ROLES: Role[] = ["anon", "owner", "other customer", "inactive staff", "staff", "admin"];

  function expectedOk(role: Role, from: Status, to: Status): boolean {
    if (role === "staff" || role === "admin") return ALLOWED_FOR_STAFF.has(`${from}>${to}`);
    if (role === "owner") return from === "pending" && to === "cancelled";
    return false;
  }

  it("allows exactly the §8.2 transitions (completed needs a settled order) and refuses the rest", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const userOf: Record<Role, string | null> = {
        anon: null,
        owner: who.a,
        "other customer": who.b,
        "inactive staff": who.inactive,
        staff: who.staff,
        admin: who.admin,
      };
      const mismatches: string[] = [];
      let cases = 0;
      for (const role of ROLES) {
        for (const from of STATUSES) {
          for (const to of STATUSES) {
            // an order of customer A in `from`; settled when the target is "completed", so
            // the only thing that can refuse it is the transition itself
            const order = await makeOrder(c, who.a, from, to === "completed");
            await actAs(c, userOf[role]);
            const customerPath = role === "owner" || role === "other customer";
            const error =
              to === "cancelled"
                ? customerPath
                  ? await sqlError(c, "select public.cancel_my_order($1)", [order.code])
                  : await sqlError(c, CANCEL, [order.id, from, "sold_out", null])
                : await sqlError(c, SET_STATUS, [order.id, from, to]);
            await actAsSuperuser(c);
            const after = await statusOf(c, order.id);
            const ok = error === null;
            cases += 1;
            if (ok !== expectedOk(role, from, to) || after !== (ok ? to : from)) {
              mismatches.push(`${role} ${from} -> ${to}: ${ok ? "succeeded" : `refused (${error?.message})`}, now ${after}`);
            }
            // refusals use the stable keys
            if (!ok && role === "anon") expect(error?.code).toBe("42501");
            if (!ok && (role === "inactive staff" || (customerPath && to !== "cancelled"))) expect(error?.message).toBe("STAFF_ONLY");
          }
        }
      }
      expect(cases).toBe(6 * 5 * 5);
      expect(mismatches).toEqual([]);
    });
  });

  it("refuses a stale expected status (someone else moved the order) and changes nothing", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.a);
      const o = await place(c, [["Turon", 1]]);
      await actAs(c, who.staff);
      await c.query(SET_STATUS, [o.id, "pending", "processing"]); // the first tap wins
      await actAs(c, who.admin); // the second staff member still sees "Placed"
      expect(await sqlError(c, SET_STATUS, [o.id, "pending", "processing"])).toEqual({ code: "P0001", message: "STALE_STATUS:processing" });
      expect((await sqlError(c, CANCEL, [o.id, "pending", "sold_out", null]))?.message).toBe("STALE_STATUS:processing");
      expect((await sqlError(c, HAND_OVER, [o.id, "ready", null, null, null, null, null]))?.message).toBe("STALE_STATUS:processing");
      await actAsSuperuser(c);
      expect(await statusOf(c, o.id)).toBe("processing");
      expect(await count(c, "select 1 from public.notifications where order_id = $1", [o.id])).toBe(2); // placed, preparing
    });
  });

  it("refuses skipping a step, moving backwards, cancel through the status function and a missing order", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const o = await makeOrder(c, who.a, "pending");
      await actAs(c, who.staff);
      for (const [expected, next] of [["pending", "ready"], ["pending", "completed"], ["processing", "pending"], ["pending", "cancelled"], [null, "processing"]]) {
        expect((await sqlError(c, SET_STATUS, [o.id, expected, next]))?.message, `${expected} -> ${next}`).toBe("INVALID_STATUS_CHANGE");
      }
      expect(await sqlError(c, SET_STATUS, [randomUUID(), "pending", "processing"])).toEqual({ code: "P0002", message: "ORDER_NOT_FOUND" });
      expect((await sqlError(c, CANCEL, [randomUUID(), "pending", "sold_out", null]))?.message).toBe("ORDER_NOT_FOUND");
    });
  });

  it("stores who and when for each step (§8.2: they feed the wait-time report)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.a);
      const o = await place(c, [["Turon", 1]]);
      await actAsSuperuser(c);
      await pinNow(c, "2026-12-01 11:34:00+08");
      await actAs(c, who.staff);
      await c.query(SET_STATUS, [o.id, "pending", "processing"]);
      await actAsSuperuser(c);
      await pinNow(c, "2026-12-01 11:41:00+08");
      await actAs(c, who.admin);
      await c.query(SET_STATUS, [o.id, "processing", "ready"]);
      await actAsSuperuser(c);
      await pinNow(c, "2026-12-01 11:45:00+08");
      await actAs(c, who.staff);
      await c.query(HAND_OVER, [o.id, "ready", "cash", "15.00", null, "20.00", null]);
      await actAsSuperuser(c);
      const { rows } = await c.query("select * from public.orders where id = $1", [o.id]);
      expect(rows[0]).toMatchObject({ status: "completed", accepted_by: who.staff, completed_by: who.staff });
      expect([rows[0].accepted_at, rows[0].ready_at, rows[0].completed_at].map((d: Date) => d.toISOString())).toEqual([
        "2026-12-01T03:34:00.000Z",
        "2026-12-01T03:41:00.000Z",
        "2026-12-01T03:45:00.000Z",
      ]);
      const log = await c.query(
        "select actor_id, details->>'to' as to from public.activity_log where entity_id = $1 and action = 'order.status' order by id",
        [o.id],
      );
      expect(log.rows).toEqual([
        { actor_id: who.staff, to: "processing" },
        { actor_id: who.admin, to: "ready" },
        { actor_id: who.staff, to: "completed" },
      ]);
    });
  });
});

// Notifications through the staff functions (§5.6) ---------------------------------------------------------

describe("notifications: exactly one per status change, §5.6 texts, the order's customer only (FR-03, BR-6)", () => {
  it("Placed, Preparing, Ready, Picked up and Cancelled, written once each, for A and nobody else", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.b);
      await place(c, [["Turon", 1]]); // B is #001
      await actAs(c, who.a);
      const o = await place(c, [["Chicken adobo with rice", 1], ["Extra rice", 1], ["Iced tea", 1]]); // #002
      const o2 = await place(c, [["Turon", 2], ["Bottled water", 1]]); // #003
      await actAs(c, who.staff);
      const notesOf = async (orderId: string) => {
        await actAsSuperuser(c);
        // one transaction, so created_at is the same for all: order them by the life cycle
        const r = await c.query(
          `select user_id, kind, title, body from public.notifications where order_id = $1
            order by array_position(array['order_placed', 'order_preparing', 'order_ready', 'order_picked_up', 'order_cancelled'], kind)`,
          [orderId],
        );
        await actAs(c, who.staff);
        return r.rows;
      };
      await c.query(SET_STATUS, [o.id, "pending", "processing"]);
      await c.query(SET_STATUS, [o.id, "processing", "ready"]);
      await c.query(PAY, [o.id, "cash", "110.00", null, "200.00", null]); // a payment is not a status change
      await c.query(HAND_OVER, [o.id, "ready", null, null, null, null, null]);
      expect(await notesOf(o.id)).toEqual([
        { user_id: who.a, kind: "order_placed", title: "Order #002 placed", body: "We'll tell you when it's ready." },
        { user_id: who.a, kind: "order_preparing", title: "Preparing #002", body: "The kitchen has started your order." },
        { user_id: who.a, kind: "order_ready", title: "#002 is ready", body: "Show #002 at the pickup counter." },
        { user_id: who.a, kind: "order_picked_up", title: "Picked up", body: "Thanks for ordering with CAN2GO." },
      ]);

      await c.query(SET_STATUS, [o2.id, "pending", "processing"]);
      await c.query(SET_STATUS, [o2.id, "processing", "ready"]);
      await c.query(CANCEL, [o2.id, "ready", "not_picked_up", null]);
      expect((await notesOf(o2.id)).slice(-1)).toEqual([
        { user_id: who.a, kind: "order_cancelled", title: "#003 was cancelled", body: "Reason: Not picked up." },
      ]);

      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.notifications where user_id = $1", [who.a])).toBe(4 + 4);
      expect(await count(c, "select 1 from public.notifications where user_id = $1", [who.b])).toBe(1);
      expect(await count(c, "select 1 from public.notifications where user_id in ($1, $2, $3)", [who.staff, who.admin, who.inactive])).toBe(0);
      // exactly one per change: no kind twice for the same order
      expect(await count(c, "select order_id, kind from public.notifications group by 1, 2 having count(*) > 1")).toBe(0);
    });
  });

  it("words each cancel reason; Other needs a note and shows it", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const reasons: [string, string | null, string][] = [
        ["customer_request", null, "Reason: Customer asked."],
        ["sold_out", null, "Reason: Sold out."],
        ["not_picked_up", null, "Reason: Not picked up."],
        ["canteen_closing", null, "Reason: Canteen closing."],
        ["other", "  The stove broke ", "Reason: The stove broke."],
      ];
      for (const [reason, note, body] of reasons) {
        const o = await makeOrder(c, who.a, "processing");
        await actAs(c, who.staff);
        const { rows } = await c.query(CANCEL, [o.id, "processing", reason, note]);
        expect(rows[0]).toMatchObject({ status: "cancelled", cancel_reason: reason, cancelled_by: who.staff });
        await actAsSuperuser(c);
        const n = await c.query("select body from public.notifications where order_id = $1 and kind = 'order_cancelled'", [o.id]);
        expect(n.rows).toEqual([{ body }]);
      }
      const o = await makeOrder(c, who.a, "pending");
      await actAs(c, who.staff);
      expect(await sqlError(c, CANCEL, [o.id, "pending", "other", "   "])).toEqual({ code: "22023", message: "CANCEL_NOTE_REQUIRED" });
      expect((await sqlError(c, CANCEL, [o.id, "pending", null, null]))?.message).toBe("CANCEL_REASON_REQUIRED");
      expect((await sqlError(c, CANCEL, [o.id, "pending", "other", "x".repeat(201)]))?.message).toBe("CANCEL_NOTE_TOO_LONG");
    });
  });
});

// Cancelling: servings and settled orders (§5.5, §8.2) -----------------------------------------------------

describe("staff cancel: servings back only from Placed; any cancel refused while settled", () => {
  it("puts counted servings back when cancelling a Placed order, not a Preparing one", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.a);
      const o1 = await place(c, [["Leche flan", 3]]);
      const o2 = await place(c, [["Leche flan", 2]]);
      await actAsSuperuser(c);
      expect(await servings(c, "Leche flan")).toBe(3);
      await actAs(c, who.staff);
      await c.query(CANCEL, [o1.id, "pending", "sold_out", null]);
      await actAsSuperuser(c);
      expect(await servings(c, "Leche flan")).toBe(6);
      await actAs(c, who.staff);
      await c.query(SET_STATUS, [o2.id, "pending", "processing"]);
      await c.query(CANCEL, [o2.id, "processing", "canteen_closing", null]);
      await actAsSuperuser(c);
      expect(await servings(c, "Leche flan")).toBe(6); // the kitchen already used them
    });
  });

  it("refuses staff cancels and the customer's own cancel while the order has a settlement (ORDER_SETTLED)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.a);
      const placed = await place(c, [["Leche flan", 1]]);
      await actAs(c, who.staff);
      await c.query(PAY, [placed.id, "gcash", "30.00", "GC-123", null, null]); // paid in advance at the counter
      expect(await sqlError(c, CANCEL, [placed.id, "pending", "customer_request", null])).toEqual({ code: "P0001", message: "ORDER_SETTLED" });
      await actAs(c, who.a);
      expect(await sqlError(c, "select public.cancel_my_order($1)", [placed.code])).toEqual({ code: "P0001", message: "ORDER_SETTLED" });
      for (const status of ["processing", "ready"] as const) {
        const o = await makeOrder(c, who.a, status, true);
        await actAs(c, who.admin);
        expect((await sqlError(c, CANCEL, [o.id, status, "not_picked_up", null]))?.message).toBe("ORDER_SETTLED");
      }
      await actAsSuperuser(c);
      expect(await statusOf(c, placed.id)).toBe("pending");
      expect(await servings(c, "Leche flan")).toBe(7);
    });
  });
});

// Order payments (§5.7, §8.3 rows 1-5) ------------------------------------------------------------------------

describe("order payments: the §8.3 worked examples, rows 1-5 (row 6 needs a void: Phase 5)", () => {
  type Row = {
    row: number;
    items: [string, number][];
    total: string;
    pay?: { method: string; amount: string; reference?: string | null; cash?: string | null };
    expect: { error?: string; change?: string | null; status?: string; method?: string };
  };
  const FLOW_1: [string, number][] = [["Chicken adobo with rice", 1], ["Extra rice", 1], ["Iced tea", 1]];
  const ROWS: Row[] = [
    { row: 1, items: FLOW_1, total: "110.00", expect: { status: "unpaid" } },
    { row: 2, items: [["Turon", 2], ["Bottled water", 1]], total: "50.00", expect: { status: "unpaid" } },
    { row: 3, items: FLOW_1, total: "110.00", pay: { method: "cash", amount: "110.00", cash: "200.00" }, expect: { change: "90.00", status: "paid", method: "cash" } },
    { row: 4, items: FLOW_1, total: "110.00", pay: { method: "gcash", amount: "110.00", reference: null }, expect: { error: "REFERENCE_REQUIRED", status: "unpaid" } },
    { row: 5, items: FLOW_1, total: "110.00", pay: { method: "cash", amount: "100.00", cash: "100.00" }, expect: { error: "AMOUNT_NOT_TOTAL:110.00", status: "unpaid" } },
  ];

  for (const r of ROWS) {
    it(`row ${r.row}: total ${r.total}${r.pay ? `, ${r.pay.method} ${r.pay.amount}` : ""} -> ${r.expect.error ?? r.expect.status}`, async () => {
      await withRollback(client, async (c) => {
        const who = await setup(c);
        await actAs(c, who.a);
        const o = await place(c, r.items);
        expect(o.total).toBe(r.total);
        await actAs(c, who.staff);
        if (r.pay) {
          const params = [o.id, r.pay.method, r.pay.amount, r.pay.reference ?? null, r.pay.cash ?? null, null];
          if (r.expect.error) {
            expect((await sqlError(c, PAY, params))?.message).toBe(r.expect.error);
          } else {
            const { rows } = await c.query(PAY, params);
            expect(rows[0]).toMatchObject({ kind: "order_payment", method: r.pay.method, amount: r.total, change_due: r.expect.change ?? null });
          }
        }
        const ps = await c.query("select * from public.order_payment_status($1)", [o.id]);
        expect(ps.rows[0]).toEqual({ status: r.expect.status, method: r.expect.method ?? null });
      });
    });
  }

  it("records cash with the cash received and SQL change; GCash/Maya/bank/other need a reference; logs it", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const methods = ["gcash", "maya", "bank", "other"];
      for (const method of methods) {
        const o = await makeOrder(c, who.a, "ready");
        await actAs(c, who.staff);
        expect((await sqlError(c, PAY, [o.id, method, "15.00", "  ", null, null]))?.message).toBe("REFERENCE_REQUIRED");
        const { rows } = await c.query(PAY, [o.id, method, "15.00", "  REF-9  ", "50.00", "  paid at the window "]);
        // the reference is trimmed; cash received is only for cash
        expect(rows[0]).toMatchObject({ method, reference_no: "REF-9", cash_received: null, change_due: null, note: "paid at the window", recorded_by: who.staff });
        expect(rows[0].recorded_at.toISOString()).toBe("2026-12-01T03:30:00.000Z");
      }
      const o = await makeOrder(c, who.a, "pending"); // paid in advance: any status before pickup
      await actAs(c, who.staff);
      expect((await sqlError(c, PAY, [o.id, "cash", "15.00", null, null, null]))?.message).toBe("CASH_RECEIVED_REQUIRED");
      expect((await sqlError(c, PAY, [o.id, "cash", "15.00", null, "10.00", null]))?.message).toBe("CASH_RECEIVED_TOO_LOW");
      expect((await sqlError(c, PAY, [o.id, "cash", "15.00", null, "20.005", null]))?.message).toBe("INVALID_CASH_RECEIVED");
      expect((await sqlError(c, PAY, [o.id, "credit", "15.00", null, null, null]))?.message).toBe("INVALID_PAYMENT_METHOD");
      expect((await sqlError(c, PAY, [o.id, "adjustment", "15.00", null, null, null]))?.message).toBe("INVALID_PAYMENT_METHOD");
      expect((await sqlError(c, PAY, [o.id, "gcash", "15.00", "x".repeat(61), null, null]))?.message).toBe("REFERENCE_TOO_LONG");
      expect((await sqlError(c, PAY, [o.id, "cash", "15.001", null, "20", null]))?.message).toBe("AMOUNT_NOT_TOTAL:15.00");
      const { rows } = await c.query(PAY, [o.id, "cash", "15", "ignored for cash", "20", null]);
      expect(rows[0]).toMatchObject({ amount: "15.00", cash_received: "20.00", change_due: "5.00", reference_no: null });
      await actAsSuperuser(c);
      const log = await c.query("select actor_id, details from public.activity_log where action = 'payment.record' and entity_id = $1", [rows[0].id]);
      expect(log.rows).toEqual([{ actor_id: who.staff, details: { order_id: o.id, code: o.code, kind: "order_payment", method: "cash", amount: 15 } }]);
    });
  });

  it("refuses a second settlement (ALREADY_SETTLED; the unique index is the final guard) and a cancelled order", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const o = await makeOrder(c, who.a, "ready");
      await actAs(c, who.staff);
      await c.query(PAY, [o.id, "cash", "15.00", null, "15.00", null]);
      await actAs(c, who.admin);
      expect(await sqlError(c, PAY, [o.id, "gcash", "15.00", "GC-1", null, null])).toEqual({ code: "P0001", message: "ALREADY_SETTLED" });
      await actAsSuperuser(c);
      expect(
        (await sqlError(
          c,
          `insert into public.payments (order_id, customer_id, kind, method, reference_no, amount)
           select id, customer_id, 'order_payment', 'gcash', 'GC-2', total from public.orders where id = $1`,
          [o.id],
        ))?.code,
      ).toBe("23505");
      const cancelled = await makeOrder(c, who.a, "cancelled");
      await actAs(c, who.staff);
      expect((await sqlError(c, PAY, [cancelled.id, "cash", "15.00", null, "15.00", null]))?.message).toBe("ORDER_CANCELLED");
      expect((await sqlError(c, PAY, [randomUUID(), "cash", "15.00", null, "15.00", null]))?.message).toBe("ORDER_NOT_FOUND");
      // Phase 5: a picked-up order that isn't settled (its payment was voided) can be collected again (D-69)
      const old = await makeOrder(c, who.a, "completed");
      await actAs(c, who.staff);
      expect((await c.query(PAY, [old.id, "cash", "15.00", null, "15.00", null])).rows[0]).toMatchObject({ kind: "order_payment" });
      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.payments where order_id = $1", [o.id])).toBe(1);
    });
  });

  it("is for active staff and admins only: customers, deactivated staff and anonymous callers are refused", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const o = await makeOrder(c, who.a, "ready");
      for (const user of [who.a, who.b, who.inactive]) {
        await actAs(c, user);
        expect(await sqlError(c, PAY, [o.id, "cash", "15.00", null, "15.00", null])).toEqual({ code: "42501", message: "STAFF_ONLY" });
        expect((await sqlError(c, HAND_OVER, [o.id, "ready", "cash", "15.00", null, "15.00", null]))?.message).toBe("STAFF_ONLY");
      }
      await actAs(c, null);
      expect((await sqlError(c, PAY, [o.id, "cash", "15.00", null, "15.00", null]))?.code).toBe("42501");
      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.payments")).toBe(0);
    });
  });

  it("updates the order row (so boards subscribed to orders hear about it) without a notification", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const o = await makeOrder(c, who.a, "ready");
      // inside one transaction now() doesn't move, so look at the row version (ctid) instead of updated_at
      const before = (await c.query("select ctid::text, status from public.orders where id = $1", [o.id])).rows[0];
      const notes = await count(c, "select 1 from public.notifications where order_id = $1", [o.id]);
      await actAs(c, who.staff);
      await c.query(PAY, [o.id, "maya", "15.00", "MY-1", null, null]);
      await actAsSuperuser(c);
      const after = (await c.query("select ctid::text, status from public.orders where id = $1", [o.id])).rows[0];
      expect(after.ctid).not.toBe(before.ctid);
      expect(after.status).toBe("ready");
      expect(await count(c, "select 1 from public.notifications where order_id = $1", [o.id])).toBe(notes);
    });
  });
});

// Hand over (§5.5, §5.7: requires a settled order; one transaction) ----------------------------------------------

describe("hand over: refused until settled, atomic with its payment", () => {
  it("refuses to complete an unsettled order (NOT_SETTLED), by either path", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const o = await makeOrder(c, who.a, "ready");
      await actAs(c, who.staff);
      expect(await sqlError(c, SET_STATUS, [o.id, "ready", "completed"])).toEqual({ code: "P0001", message: "NOT_SETTLED" });
      expect((await sqlError(c, HAND_OVER, [o.id, "ready", null, null, null, null, null]))?.message).toBe("NOT_SETTLED");
      await actAsSuperuser(c);
      expect(await statusOf(c, o.id)).toBe("ready");
    });
  });

  it("records the payment and completes in one call (§7 flow 2: cash ₱200 for ₱110, change ₱90.00)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.a);
      const o = await place(c, [["Chicken adobo with rice", 1], ["Extra rice", 1], ["Iced tea", 1]]);
      await actAs(c, who.staff);
      await c.query(SET_STATUS, [o.id, "pending", "processing"]);
      await c.query(SET_STATUS, [o.id, "processing", "ready"]);
      const { rows } = await c.query(HAND_OVER, [o.id, "ready", "cash", "110.00", null, "200.00", null]);
      expect(rows[0].result).toEqual({ order_id: o.id, code: o.code, status: "completed", change_due: 90 });
      const ps = await c.query("select * from public.order_payment_status($1)", [o.id]);
      expect(ps.rows[0]).toEqual({ status: "paid", method: "cash" });
      // an order paid earlier: hand over without payment fields
      const paid = await makeOrder(c, who.a, "ready", true);
      await actAs(c, who.staff);
      const r2 = await c.query(HAND_OVER, [paid.id, "ready", null, null, null, null, null]);
      expect(r2.rows[0].result).toMatchObject({ status: "completed", change_due: null });
    });
  });

  it("leaves no payment behind when completing is refused (stale status, not Ready, already settled)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const processing = await makeOrder(c, who.a, "processing");
      await actAs(c, who.staff);
      // the board thought it was Ready (stale): the payment would go through, the completion can't
      expect((await sqlError(c, HAND_OVER, [processing.id, "ready", "cash", "15.00", null, "20.00", null]))?.message).toBe("STALE_STATUS:processing");
      // not Ready at all
      expect((await sqlError(c, HAND_OVER, [processing.id, "processing", "gcash", "15.00", "GC-7", null, null]))?.message).toBe("INVALID_STATUS_CHANGE");
      // a bad payment stops it before anything is saved
      const ready = await makeOrder(c, who.a, "ready");
      await actAs(c, who.staff);
      expect((await sqlError(c, HAND_OVER, [ready.id, "ready", "gcash", "15.00", null, null, null]))?.message).toBe("REFERENCE_REQUIRED");
      expect((await sqlError(c, HAND_OVER, [ready.id, "ready", "cash", "14.00", null, "20.00", null]))?.message).toBe("AMOUNT_NOT_TOTAL:15.00");
      // paid meanwhile by someone else: refused, nothing doubled
      const paid = await makeOrder(c, who.a, "ready", true);
      await actAs(c, who.staff);
      expect((await sqlError(c, HAND_OVER, [paid.id, "ready", "cash", "15.00", null, "15.00", null]))?.message).toBe("ALREADY_SETTLED");
      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.payments where order_id in ($1, $2)", [processing.id, ready.id])).toBe(0);
      expect(await count(c, "select 1 from public.payments where order_id = $1", [paid.id])).toBe(1);
      expect([await statusOf(c, processing.id), await statusOf(c, ready.id), await statusOf(c, paid.id)]).toEqual(["processing", "ready", "ready"]);
      expect(await count(c, "select 1 from public.activity_log where action = 'payment.record'")).toBe(0);
    });
  });
});

// Append-only (§5.7, §9 rule 4) ---------------------------------------------------------------------------------------

describe("payments are append-only: no update or delete by anyone (trigger + RLS)", () => {
  async function paidOrder(c: pg.Client) {
    const who = await setup(c);
    const o = await makeOrder(c, who.a, "ready");
    await actAs(c, who.staff);
    const { rows } = await c.query(PAY, [o.id, "cash", "15.00", null, "20.00", null]);
    await actAsSuperuser(c);
    return { who, order: o, paymentId: rows[0].id as string };
  }

  it("refuses UPDATE and DELETE for the superuser, the secret key, staff, admins, customers and anonymous", async () => {
    await withRollback(client, async (c) => {
      const { who, paymentId } = await paidOrder(c);
      const attempts = [
        "update public.payments set amount = 1 where id = $1",
        "update public.payments set voided_at = now(), void_reason = 'oops' where id = $1",
        "update public.payments set note = 'edited' where id = $1",
        "delete from public.payments where id = $1",
      ];
      for (const sql of attempts) {
        await actAsSuperuser(c);
        expect(await sqlError(c, sql, [paymentId]), `superuser: ${sql}`).toEqual({ code: "42501", message: "PAYMENTS_APPEND_ONLY" });
        await actAsServiceRole(c);
        expect(await sqlError(c, sql, [paymentId]), `service_role: ${sql}`).toEqual({ code: "42501", message: "PAYMENTS_APPEND_ONLY" });
        for (const user of [who.staff, who.admin, who.a, who.b, null]) {
          await actAs(c, user);
          // no UPDATE / DELETE privilege at all
          expect((await sqlError(c, sql, [paymentId]))?.code, `${user}: ${sql}`).toBe("42501");
        }
      }
      await actAsSuperuser(c);
      const { rows } = await c.query("select amount, note, voided_at from public.payments where id = $1", [paymentId]);
      expect(rows).toEqual([{ amount: "15.00", note: null, voided_at: null }]);
    });
  });

  it("still refuses API roles when a grant and a policy are widened on purpose (the trigger)", async () => {
    await withRollback(client, async (c) => {
      const { who, order, paymentId } = await paidOrder(c);
      await c.query("grant insert, update, delete on public.payments to authenticated");
      await c.query("create policy payments_widened on public.payments for all to authenticated using (true) with check (true)");
      for (const user of [who.staff, who.admin, who.a]) {
        await actAs(c, user);
        expect(await sqlError(c, "update public.payments set amount = 1 where id = $1", [paymentId])).toEqual({ code: "42501", message: "PROTECTED_COLUMN" });
        expect(await sqlError(c, "delete from public.payments where id = $1", [paymentId])).toEqual({ code: "42501", message: "PROTECTED_COLUMN" });
        // and even with the void flag set
        await c.query("select set_config('can2go.voiding_payment', $1, true)", [paymentId]);
        expect((await sqlError(c, "update public.payments set voided_at = now(), void_reason = 'x' where id = $1", [paymentId]))?.message).toBe("PROTECTED_COLUMN");
        await c.query("select set_config('can2go.voiding_payment', '', true)");
        expect(
          await sqlError(
            c,
            `insert into public.payments (order_id, customer_id, kind, method, amount, cash_received)
             values ($1, $2, 'order_payment', 'cash', 15, 15)`,
            [order.id, await customerIdAs(c, who.a)],
          ),
        ).toEqual({ code: "42501", message: "PROTECTED_COLUMN" });
      }
    });
  });

  it("customers can't insert payments (no privilege)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const o = await makeOrder(c, who.a, "ready");
      const cust = await customerId(c, who.a);
      await actAs(c, who.a);
      expect(
        (await sqlError(c, "insert into public.payments (order_id, customer_id, kind, method, amount, cash_received) values ($1, $2, 'order_payment', 'cash', 15, 15)", [o.id, cust]))?.code,
      ).toBe("42501");
      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.payments")).toBe(0);
    });
  });

  it("the void hook (for Phase 5's void_payment): only the flagged row, only the void fields, only once", async () => {
    await withRollback(client, async (c) => {
      const { order, paymentId } = await paidOrder(c);
      const VOID = "update public.payments set voided_at = now(), voided_by = gen_random_uuid(), void_reason = 'Wrong method' where id = $1";
      // the flag names another row
      await c.query("select set_config('can2go.voiding_payment', $1, true)", [randomUUID()]);
      expect((await sqlError(c, VOID, [paymentId]))?.message).toBe("PAYMENTS_APPEND_ONLY");
      await c.query("select set_config('can2go.voiding_payment', $1, true)", [paymentId]);
      // something other than the void fields
      expect((await sqlError(c, "update public.payments set voided_at = now(), void_reason = 'x', amount = 1 where id = $1", [paymentId]))?.message).toBe(
        "PAYMENTS_APPEND_ONLY",
      );
      // no reason
      expect((await sqlError(c, "update public.payments set voided_at = now() where id = $1", [paymentId]))?.code).toBe("42501");
      expect(await sqlError(c, VOID, [paymentId])).toBeNull();
      expect((await sqlError(c, VOID, [paymentId]))?.message).toBe("PAYMENTS_APPEND_ONLY"); // only once
      expect((await sqlError(c, "delete from public.payments where id = $1", [paymentId]))?.message).toBe("PAYMENTS_APPEND_ONLY");
      // a voided entry no longer settles the order, and stays in the ledger
      const ps = await c.query("select * from public.order_payment_status($1)", [order.id]);
      expect(ps.rows[0]).toEqual({ status: "unpaid", method: null });
      expect(await count(c, "select 1 from public.payments where id = $1 and voided_at is not null", [paymentId])).toBe(1);
    });
  });

  it("pins each kind to its methods and the other rules with CHECKs (D-12)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const o = await makeOrder(c, who.a, "ready");
      const cust = await customerId(c, who.a);
      const insert = (cols: Record<string, unknown>) => {
        const row = { order_id: o.id, customer_id: cust, kind: "order_payment", method: "cash", amount: "15.00", ...cols };
        const keys = Object.keys(row);
        return sqlError(
          c,
          `insert into public.payments (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`,
          Object.values(row),
        );
      };
      const refused = [
        { method: "credit" },
        { method: "adjustment" },
        { kind: "credit_charge", method: "cash" },
        { kind: "credit_payment", order_id: null, method: "credit" },
        { kind: "credit_adjustment", order_id: null, method: "cash", note: "x" },
        { amount: "0" },
        { amount: "-5" },
        { method: "gcash" }, // no reference
        { method: "gcash", reference_no: "GC-1", cash_received: "20.00" },
        { cash_received: "10.00" },
        { order_id: null },
        { kind: "credit_payment" }, // credit payments aren't about one order
        { kind: "credit_adjustment", order_id: null, method: "adjustment", amount: "-10" }, // no note
        { kind: "credit_adjustment", order_id: null, method: "adjustment", amount: "0", note: "x" },
        { voided_at: new Date().toISOString() }, // a void needs a reason
      ];
      for (const cols of refused) expect((await insert(cols))?.code, JSON.stringify(cols)).toBe("23514");
      // the allowed shapes (credit kinds are written by Phase 5's functions)
      expect(await insert({ kind: "credit_adjustment", order_id: null, method: "adjustment", amount: "-10", note: "rounding" })).toBeNull();
      expect(await insert({ kind: "credit_payment", order_id: null, method: "gcash", reference_no: "GC-9", amount: "200" })).toBeNull();
      expect(await insert({ cash_received: "20.00" })).toBeNull();
    });
  });
});

async function customerIdAs(c: pg.Client, userId: string): Promise<string> {
  // inside an acting-as transaction: read it as the superuser, then go back
  await actAsSuperuser(c);
  const id = await customerId(c, userId);
  await actAs(c, userId);
  return id;
}

// RLS on payments and the payment status ------------------------------------------------------------------------------

describe("RLS: who reads payments and payment status (§9 rule 1)", () => {
  it("customer A reads only A's entries, B only B's; staff and admins read all; anonymous nothing", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const oa = await makeOrder(c, who.a, "ready");
      const ob = await makeOrder(c, who.b, "ready");
      await actAs(c, who.staff);
      await c.query(PAY, [oa.id, "cash", "15.00", null, "20.00", null]);
      await c.query(PAY, [ob.id, "gcash", "15.00", "GC-B", null, null]);
      const ids = async () => (await c.query("select order_id from public.payments order by order_id")).rows.map((r) => r.order_id);
      await actAs(c, who.a);
      expect(await ids()).toEqual([oa.id]);
      expect((await c.query("select * from public.order_payment_status($1)", [ob.id])).rows[0]).toEqual({ status: "unpaid", method: null });
      const mine = await c.query("select code, payment_status, payment_method from public.my_orders()");
      expect(mine.rows).toEqual([{ code: oa.code, payment_status: "paid", payment_method: "cash" }]);
      await actAs(c, who.b);
      expect(await ids()).toEqual([ob.id]);
      await actAs(c, who.inactive);
      expect(await ids()).toEqual([]);
      for (const user of [who.staff, who.admin]) {
        await actAs(c, user);
        expect((await ids()).sort()).toEqual([oa.id, ob.id].sort());
      }
      await actAs(c, null);
      expect((await sqlError(c, "select * from public.payments"))?.code).toBe("42501");
      expect((await sqlError(c, "select * from public.order_payment_status($1)", [oa.id]))?.code).toBe("42501");
    });
  });
});

// Staff reads: the board and the search ---------------------------------------------------------------------------------

describe("staff_orders and staff_order_detail (§5.5 board, search and details)", () => {
  async function scenario(c: pg.Client) {
    const who = await setup(c);
    await actAs(c, who.a);
    const a1 = await place(c, [["Chicken adobo with rice", 1], ["Iced tea", 1]]); // #001
    await pinNow(c, "2026-12-01 11:31:00+08");
    await actAs(c, who.b);
    const b1 = await place(c, [["Turon", 2]]); // #002
    await actAs(c, who.staff);
    await c.query(SET_STATUS, [b1.id, "pending", "processing"]);
    await c.query(PAY, [b1.id, "gcash", "30.00", "GC-77", null, null]);
    await actAsSuperuser(c);
    const yesterday = await c.query<Order>(
      `insert into public.orders (code, order_day, pickup_no, customer_id, status, total, client_request_id, placed_at, cancelled_at, cancel_reason)
       values ('C2G-YYYYYY', '2026-11-30', 7, $1, 'cancelled', 15, gen_random_uuid(), '2026-11-30 10:00+08', '2026-11-30 10:05+08', 'sold_out')
       returning id, code, pickup_no, status, total`,
      [await customerId(c, who.a)],
    );
    return { who, a1, b1, old: yesterday.rows[0] };
  }

  it("lists today's orders for the board with the customer, lines and payment status", async () => {
    await withRollback(client, async (c) => {
      const { who, a1, b1 } = await scenario(c);
      await actAs(c, who.staff);
      const { rows } = await c.query("select * from public.staff_orders($1::date)", [TODAY]);
      expect(rows.map((r) => r.code)).toEqual([b1.code, a1.code]); // newest first
      expect(rows[0]).toMatchObject({ pickup_no: 2, status: "processing", customer_name: "Ben Tan", payment_status: "paid", payment_method: "gcash", total: "30.00" });
      expect(rows[1]).toMatchObject({ customer_name: "Ana Reyes", payment_status: "unpaid", payment_method: null });
      expect(rows[1].lines.map((l: { name: string; quantity: number }) => [l.name, l.quantity])).toEqual([
        ["Chicken adobo with rice", 1],
        ["Iced tea", 1],
      ]);
    });
  });

  it("searches by pickup number, code and customer name, and filters by day and status", async () => {
    await withRollback(client, async (c) => {
      const { who, a1, b1, old } = await scenario(c);
      await actAs(c, who.admin);
      const codes = async (day: string | null, status: string | null, q: string | null) =>
        (await c.query("select code from public.staff_orders($1::date, $2::public.order_status, $3)", [day, status, q])).rows.map((r) => r.code);
      expect(await codes(null, null, null)).toEqual([b1.code, a1.code, old.code]);
      expect(await codes(TODAY, null, "#001")).toEqual([a1.code]);
      expect(await codes(TODAY, null, "2")).toEqual([b1.code]);
      expect(await codes(null, null, a1.code.toLowerCase())).toEqual([a1.code]);
      expect(await codes(null, null, "ana")).toEqual([a1.code, old.code]);
      expect(await codes(null, null, "100%")).toEqual([]); // wildcards are literal
      expect(await codes(null, "cancelled", null)).toEqual([old.code]);
      expect(await codes("2026-11-30", null, null)).toEqual([old.code]);
    });
  });

  it("gives one order's details: who did each step and every ledger entry", async () => {
    await withRollback(client, async (c) => {
      const { who, b1, a1 } = await scenario(c);
      await actAs(c, who.staff);
      const { rows } = await c.query("select * from public.staff_order_detail($1)", [b1.code.toLowerCase()]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ code: b1.code, customer_name: "Ben Tan", accepted_by_name: "Kent Cruz", payment_status: "paid" });
      expect(rows[0].payments).toEqual([
        expect.objectContaining({ kind: "order_payment", method: "gcash", reference_no: "GC-77", amount: 30, recorded_by_name: "Kent Cruz", voided_at: null }),
      ]);
      await actAs(c, who.a);
      await c.query("select public.cancel_my_order($1)", [a1.code]);
      await actAs(c, who.staff);
      const cancelled = await c.query("select cancelled_by_customer, cancelled_by_name from public.staff_order_detail($1)", [a1.code]);
      expect(cancelled.rows[0]).toEqual({ cancelled_by_customer: true, cancelled_by_name: "Ana Reyes" });
      expect(await count(c, "select 1 from public.staff_order_detail('C2G-NOPE22')")).toBe(0);
    });
  });

  it("refuses customers, deactivated staff and anonymous callers", async () => {
    await withRollback(client, async (c) => {
      const { who, a1 } = await scenario(c);
      for (const user of [who.a, who.inactive]) {
        await actAs(c, user);
        expect(await sqlError(c, "select * from public.staff_orders()")).toEqual({ code: "42501", message: "STAFF_ONLY" });
        expect((await sqlError(c, "select * from public.staff_order_detail($1)", [a1.code]))?.message).toBe("STAFF_ONLY");
      }
      await actAs(c, null);
      expect((await sqlError(c, "select * from public.staff_orders()"))?.code).toBe("42501");
    });
  });
});

// Mark all as read (/notifications) ---------------------------------------------------------------------------------------

describe("mark_all_notifications_read: only the caller's unread, only read_at", () => {
  it("marks A's notifications and leaves B's alone", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.a);
      const o = await place(c, [["Turon", 1]]);
      await actAs(c, who.b);
      await place(c, [["Turon", 1]]);
      await actAs(c, who.staff);
      await c.query(SET_STATUS, [o.id, "pending", "processing"]);
      await actAs(c, who.a);
      const before = (await c.query("select id, title, body from public.notifications order by id")).rows;
      expect((await c.query("select public.mark_all_notifications_read() as n")).rows[0].n).toBe(2);
      expect((await c.query("select public.mark_all_notifications_read() as n")).rows[0].n).toBe(0);
      expect((await c.query("select id, title, body from public.notifications order by id")).rows).toEqual(before);
      expect(await count(c, "select 1 from public.notifications where read_at is null")).toBe(0);
      await actAs(c, who.b);
      expect(await count(c, "select 1 from public.notifications where read_at is null")).toBe(1);
      await actAs(c, null);
      expect((await sqlError(c, "select public.mark_all_notifications_read()"))?.code).toBe("42501");
    });
  });
});

// The seed (§9 "Seed data") ---------------------------------------------------------------------------------------------

describe("seed: today's picked-up orders have matching payments, safe to run twice", () => {
  it("settles every picked-up order with one payment equal to its total (cash with change, GCash and Maya with a reference)", async () => {
    await withRollback(client, async (c) => {
      await pinNow(c, NOW);
      await c.query(SEED_SQL);
      await c.query(SEED_SQL);
      const { rows } = await c.query(
        `select o.pickup_no, o.status, ps.status as paid, p.method, p.amount = o.total as equal, p.cash_received, p.change_due,
                p.reference_no is not null as has_ref, p.is_demo
           from public.orders o
           left join lateral public.order_payment_status(o.id) ps on true
           left join public.payments p on p.order_id = o.id
          where o.status = 'completed' or p.id is not null
          order by o.pickup_no, p.recorded_at`,
      );
      // Phase 5 added the credit charges (#002, #004) and a voided GCash entry on #001 (D-71)
      expect(rows).toEqual([
        { pickup_no: 1, status: "completed", paid: "paid", method: "gcash", equal: true, cash_received: null, change_due: null, has_ref: true, is_demo: true },
        { pickup_no: 1, status: "completed", paid: "paid", method: "cash", equal: true, cash_received: "200.00", change_due: "90.00", has_ref: false, is_demo: true },
        { pickup_no: 2, status: "completed", paid: "charged", method: "credit", equal: true, cash_received: null, change_due: null, has_ref: false, is_demo: true },
        { pickup_no: 3, status: "completed", paid: "paid", method: "gcash", equal: true, cash_received: null, change_due: null, has_ref: true, is_demo: true },
        { pickup_no: 4, status: "completed", paid: "charged", method: "credit", equal: true, cash_received: null, change_due: null, has_ref: false, is_demo: true },
        { pickup_no: 5, status: "completed", paid: "paid", method: "maya", equal: true, cash_received: null, change_due: null, has_ref: true, is_demo: true },
        { pickup_no: 10, status: "processing", paid: "paid", method: "cash", equal: true, cash_received: "100.00", change_due: "0.00", has_ref: false, is_demo: true },
      ]);
      // every picked-up order has exactly one non-voided settlement
      expect(await count(c, "select 1 from public.orders o where o.status = 'completed' and not public.order_is_settled(o.id)")).toBe(0);
      expect(await count(c, "select 1 from public.payments where order_id is not null")).toBe(7);
    });
  });
});
