/**
 * Phase 3 database tests: the order engine (place_order, cancel_my_order,
 * my_orders), the orders / order_items / daily_counters / notifications tables,
 * the notification trigger, the status-machine guard and RLS.
 * FR-02, FR-03, US-02, US-03, NFR-03, BR-1, BR-6; plan §5.3, §5.6, §8.1,
 * §8.2, §8.5, §9.
 *
 * Most tests run in one transaction that is rolled back, with the seed loaded
 * inside it. The race tests (§8.5) need separate connections, so they commit
 * their own fixtures and remove them afterwards.
 *
 * "Now" is pinned: Tuesday 1 Dec 2026, 11:30 AM in Manila (open 7:00-17:00).
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pickupSlots } from "@/lib/orders/slots";
import {
  actAs,
  actAsSuperuser,
  connect,
  createUser,
  sqlError,
  withRollback,
  type SignupMeta,
} from "./helpers";

// Today's demo data only: the Phase 6 history below its marker is tested in 06_reports.test.ts
const SEED_SQL = readFileSync(path.join(__dirname, "../../supabase/seed.sql"), "utf8").split("-- ==== DEMO HISTORY (Phase 6) ====")[0];
// The menu part only: these tests count orders, so they leave out the demo orders.
const DEMO_ORDERS_MARKER = "-- ==== DEMO CUSTOMERS AND ORDERS (Phase 3) ====";
const MENU_SEED_SQL = SEED_SQL.split(DEMO_ORDERS_MARKER)[0];
const NOW = "2026-12-01 11:30:00+08";
const TODAY = "2026-12-01";
const CODE_RE = /^C2G-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;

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

type Cast = { admin: string; staff: string; a: string; b: string };

/** An admin, a staff member and two customers (A and B). Run as the superuser. */
async function cast(c: pg.Client): Promise<Cast> {
  return {
    admin: await createUser(c, { email: "owner@example.com", meta: signup("Demo Owner"), role: "admin" }),
    staff: await createUser(c, { email: "crew@example.com", meta: signup("Demo Crew"), role: "staff" }),
    a: await createUser(c, { email: "ana@example.com", meta: signup("Ana Reyes") }),
    b: await createUser(c, { email: "ben@example.com", meta: signup("Ben Tan") }),
  };
}

async function seed(c: pg.Client) {
  await c.query(MENU_SEED_SQL);
}

async function pinNow(c: pg.Client, at: string) {
  await c.query("select set_config('app.now_override', $1, true)", [at]);
}

/** Seed + cast + pinned time, still as the superuser. */
async function setup(c: pg.Client, at = NOW): Promise<Cast> {
  await seed(c);
  await pinNow(c, at);
  return cast(c);
}

async function dish(c: pg.Client, name: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>("select id from public.menu_items where name = $1", [name]);
  if (!rows[0]) throw new Error(`no dish ${name}`);
  return rows[0].id;
}

async function servings(c: pg.Client, name: string): Promise<number | null> {
  const { rows } = await c.query<{ s: number | null }>("select servings_left as s from public.menu_items where name = $1", [name]);
  return rows[0].s;
}

async function customerId(c: pg.Client, userId: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>("select id from public.customers where user_id = $1", [userId]);
  return rows[0].id;
}

type Line = Record<string, unknown>;
type PlaceArgs = { lines: Line[] | unknown; pickupAt?: string | null; pay?: string; note?: string | null; requestId?: string | null };
type OrderRow = {
  id: string;
  code: string;
  order_day: Date;
  pickup_no: number;
  customer_id: string;
  status: string;
  pickup_at: Date | null;
  payment_preference: string;
  note: string | null;
  total: string;
  client_request_id: string;
  placed_at: Date;
};

const PLACE_SQL = "select * from public.place_order($1::jsonb, $2::timestamptz, $3::public.payment_preference, $4, $5::uuid)";

function placeParams(a: PlaceArgs) {
  return [
    JSON.stringify(a.lines),
    a.pickupAt ?? null,
    a.pay ?? "counter",
    a.note ?? null,
    a.requestId === undefined ? randomUUID() : a.requestId,
  ];
}

/** Calls place_order as whoever the transaction is acting as. */
async function place(c: pg.Client, a: PlaceArgs): Promise<OrderRow> {
  const { rows } = await c.query<OrderRow>(PLACE_SQL, placeParams(a));
  return rows[0];
}

/** The error place_order raises (message = the stable key), or null if it succeeded. */
async function placeError(c: pg.Client, a: PlaceArgs) {
  return sqlError(c, PLACE_SQL, placeParams(a));
}

async function line(c: pg.Client, name: string, quantity = 1, extra: Line = {}): Promise<Line> {
  return { dish_id: await dish(c, name), quantity, ...extra };
}

async function count(c: pg.Client, sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await c.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params);
  return rows[0].n;
}

// Structure ---------------------------------------------------------------------------------------

describe("tables: RLS on, no API writes (§9, NFR-02)", () => {
  const TABLES = ["daily_counters", "notifications", "order_items", "orders"];

  it("has RLS enabled on orders, order_items, daily_counters and notifications", async () => {
    const { rows } = await client.query(
      `select relname, relrowsecurity from pg_class
        where relnamespace = 'public'::regnamespace and relname = any ($1) order by relname`,
      [TABLES],
    );
    expect(rows).toEqual(TABLES.map((relname) => ({ relname, relrowsecurity: true })));
  });

  it("grants the API roles select only (and notifications.read_at), never insert or delete", async () => {
    for (const table of TABLES) {
      const { rows } = await client.query(
        `select r.role, p.priv, has_table_privilege(r.role, $1, p.priv) as ok
           from (values ('anon'), ('authenticated')) r(role),
                (values ('select'), ('insert'), ('update'), ('delete')) p(priv)`,
        [`public.${table}`],
      );
      for (const row of rows) {
        expect(row.ok, `${row.role} ${row.priv} on ${table}`).toBe(row.role === "authenticated" && row.priv === "select");
      }
    }
    const cols = await client.query(
      `select column_name from information_schema.column_privileges
        where table_schema = 'public' and table_name = 'notifications' and grantee = 'authenticated'
          and privilege_type = 'UPDATE' order by column_name`,
    );
    expect(cols.rows).toEqual([{ column_name: "read_at" }]);
  });

  it("has the §8.1 unique guards and the servings CHECK", async () => {
    const { rows } = await client.query(
      `select indexname, indexdef from pg_indexes where schemaname = 'public'
        and indexname in ('orders_request_uq', 'orders_pickup_no_uq', 'order_items_dish_uq') order by indexname`,
    );
    expect(rows.map((r) => r.indexname)).toEqual(["order_items_dish_uq", "orders_pickup_no_uq", "orders_request_uq"]);
    expect(rows.every((r) => r.indexdef.includes("UNIQUE"))).toBe(true);
    const check = await client.query("select 1 from pg_constraint where conname = 'servings_not_negative'");
    expect(check.rowCount).toBe(1);
  });

  it("puts orders and notifications in the supabase_realtime publication (§8.4)", async () => {
    const { rows } = await client.query(
      "select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename",
    );
    expect(rows.map((r) => r.tablename)).toEqual(["notifications", "orders"]);
  });

  it("lets only signed-in users call the order RPCs, and nobody call the internal functions", async () => {
    const { rows } = await client.query(
      `select f, r.role, has_function_privilege(r.role, f, 'execute') as ok
         from (values ('public.place_order(jsonb, timestamptz, public.payment_preference, text, uuid)'),
                      ('public.cancel_my_order(text)'), ('public.my_orders(text, boolean)'),
                      ('public.new_order_code()'), ('public.orders_notify()')) fns(f),
              (values ('anon'), ('authenticated')) r(role)`,
    );
    for (const row of rows) {
      const rpc = !row.f.includes("new_order_code") && !row.f.includes("orders_notify");
      expect(row.ok, `${row.role} ${row.f}`).toBe(rpc && row.role === "authenticated");
    }
  });
});

// place_order ---------------------------------------------------------------------------------------

describe("place_order: a good order (§8.1)", () => {
  it("saves the order and its lines with prices from the database, and uses up counted servings", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const adobo = await line(c, "Chicken adobo with rice");
      const rice = await line(c, "Extra rice");
      const tea = await line(c, "Iced tea");
      const flan = await line(c, "Leche flan", 2, { note: "  for later  " });
      await actAs(c, who.a);
      const order = await place(c, { lines: [adobo, rice, tea, flan], note: " Thank you " });

      expect(order.code).toMatch(CODE_RE);
      expect(order).toMatchObject({ status: "pending", pickup_no: 1, total: "170.00", payment_preference: "counter", note: "Thank you", pickup_at: null });
      expect(order.placed_at.toISOString()).toBe("2026-12-01T03:30:00.000Z");
      await actAsSuperuser(c);
      expect(order.customer_id).toBe(await customerId(c, who.a));
      const day = await c.query("select order_day::text as d from public.orders where id = $1", [order.id]);
      expect(day.rows[0].d).toBe(TODAY);

      const lines = await c.query(
        "select item_name, unit_price, quantity, line_total, note from public.order_items where order_id = $1 order by item_name",
        [order.id],
      );
      expect(lines.rows).toEqual([
        { item_name: "Chicken adobo with rice", unit_price: "75.00", quantity: 1, line_total: "75.00", note: null },
        { item_name: "Extra rice", unit_price: "15.00", quantity: 1, line_total: "15.00", note: null },
        { item_name: "Iced tea", unit_price: "20.00", quantity: 1, line_total: "20.00", note: null },
        { item_name: "Leche flan", unit_price: "30.00", quantity: 2, line_total: "60.00", note: "for later" },
      ]);
      expect(await servings(c, "Leche flan")).toBe(6);
      expect(await servings(c, "Chicken adobo with rice")).toBeNull(); // not counted: stays null
    });
  });

  it("works out the §8.3 worked examples #1 and #2 (₱110.00, ₱50.00)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const one = [await line(c, "Chicken adobo with rice"), await line(c, "Extra rice"), await line(c, "Iced tea")];
      const two = [await line(c, "Turon", 2), await line(c, "Bottled water")];
      await actAs(c, who.a);
      expect((await place(c, { lines: one })).total).toBe("110.00");
      expect((await place(c, { lines: two })).total).toBe("50.00");
    });
  });

  it("ignores a tampered client price, name or total: only dish_id, quantity and note are read", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const adobo = await line(c, "Chicken adobo with rice", 2, {
        price: 0.01,
        unit_price: "0.01",
        name: "Free lunch",
        item_name: "Free lunch",
        line_total: 0,
        total: 1,
      });
      await actAs(c, who.a);
      const order = await place(c, { lines: [adobo] });
      expect(order.total).toBe("150.00");
      const { rows } = await c.query("select item_name, unit_price, line_total from public.order_items where order_id = $1", [order.id]);
      expect(rows).toEqual([{ item_name: "Chicken adobo with rice", unit_price: "75.00", line_total: "150.00" }]);
    });
  });

  it("keeps the copied name and price when the admin changes the dish later (§5.2)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const order = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      await c.query("update public.menu_items set price = 18, name = 'Turon (big)' where name = 'Turon'");
      const { rows } = await c.query("select item_name, unit_price from public.order_items where order_id = $1", [order.id]);
      expect(rows).toEqual([{ item_name: "Turon", unit_price: "15.00" }]);
    });
  });

  it("makes codes of the C2G-XXXXXX form, without look-alike characters", async () => {
    await withRollback(client, async (c) => {
      const codes = await c.query("select public.new_order_code() as code from generate_series(1, 500)");
      for (const r of codes.rows) expect(r.code).toMatch(CODE_RE);
      expect(new Set(codes.rows.map((r) => r.code)).size).toBeGreaterThan(495);
    });
  });

  it("writes the 'Order #001 placed' notification for the customer only, and an activity-log row with IDs", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const order = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      const n = await c.query("select user_id, order_id, kind, title, body, read_at from public.notifications");
      expect(n.rows).toEqual([
        { user_id: who.a, order_id: order.id, kind: "order_placed", title: "Order #001 placed", body: "We'll tell you when it's ready.", read_at: null },
      ]);
      const log = await c.query("select actor_id, action, entity, entity_id, details from public.activity_log where entity = 'order'");
      expect(log.rows).toEqual([
        {
          actor_id: who.a,
          action: "order.place",
          entity: "order",
          entity_id: order.id,
          details: { code: order.code, pickup_no: 1, status: "pending", total: 15 },
        },
      ]);
      expect(JSON.stringify(log.rows)).not.toContain("Ana");
    });
  });
});

describe("place_order: idempotency (§8.1 step 2)", () => {
  it("returns the same order for the same request ID, unchanged, and uses up servings once", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const flan = await line(c, "Leche flan", 3);
      const turon = await line(c, "Turon", 5);
      const requestId = randomUUID();
      await actAs(c, who.a);
      const first = await place(c, { lines: [flan], requestId });
      // a retry with a different body still returns the first order unchanged
      const again = await place(c, { lines: [turon], requestId, note: "changed" });
      expect(again).toEqual(first);
      await actAsSuperuser(c);
      expect(await servings(c, "Leche flan")).toBe(5);
      expect(await count(c, "select 1 from public.orders")).toBe(1);
      expect(await count(c, "select 1 from public.notifications")).toBe(1);
      expect(await count(c, "select 1 from public.daily_counters where last_pickup_no = 1")).toBe(1);
    });
  });

  it("scopes the request ID to the customer: the same ID from another customer is a new order", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      const requestId = randomUUID();
      await actAs(c, who.a);
      const a = await place(c, { lines: [turon], requestId });
      await actAs(c, who.b);
      const b = await place(c, { lines: [turon], requestId });
      expect(b.id).not.toBe(a.id);
      expect([a.pickup_no, b.pickup_no]).toEqual([1, 2]);
    });
  });

  it("refuses an order without a request ID", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      expect(await placeError(c, { lines: [turon], requestId: null })).toMatchObject({ message: "INVALID_REQUEST", code: "22023" });
    });
  });
});

describe("place_order: all or nothing (§8.1 step 5, BR-1)", () => {
  async function expectNothingSaved(c: pg.Client) {
    await actAsSuperuser(c);
    expect(await count(c, "select 1 from public.orders")).toBe(0);
    expect(await count(c, "select 1 from public.order_items")).toBe(0);
    expect(await count(c, "select 1 from public.notifications")).toBe(0);
    expect(await count(c, "select 1 from public.daily_counters")).toBe(0);
    expect(await servings(c, "Leche flan")).toBe(8);
    expect(await servings(c, "Pork sinigang with rice")).toBe(3);
  }

  it("rejects the whole order when one dish is sold out (servings 0): nothing saved, servings unchanged", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const lines = [await line(c, "Leche flan", 2), await line(c, "Pork sinigang with rice"), await line(c, "Beef caldereta with rice")];
      const caldereta = await dish(c, "Beef caldereta with rice");
      await actAs(c, who.a);
      expect(await placeError(c, { lines })).toEqual({ code: "P0001", message: `DISH_UNAVAILABLE:${caldereta}` });
      await expectNothingSaved(c);
    });
  });

  it.each([
    ["switched to sold out", "update public.menu_items set is_available = false where name = 'Turon'"],
    ["hidden (inactive)", "update public.menu_items set is_active = false where name = 'Turon'"],
    ["in a hidden category", "update public.categories set is_active = false where slug = 'snacks'"],
  ])("rejects the whole order when one dish is %s", async (_label, change) => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await c.query(change);
      const lines = [await line(c, "Leche flan"), await line(c, "Turon")];
      const turon = await dish(c, "Turon");
      await actAs(c, who.a);
      expect((await placeError(c, { lines }))?.message).toBe(`DISH_UNAVAILABLE:${turon}`);
      await expectNothingSaved(c);
    });
  });

  it("rejects a dish id that isn't on the menu at all", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const ghost = "00000000-0000-4000-8000-00000000dead";
      const lines = [await line(c, "Leche flan"), { dish_id: ghost, quantity: 1 }];
      await actAs(c, who.a);
      expect((await placeError(c, { lines }))?.message).toBe(`DISH_UNAVAILABLE:${ghost}`);
      await expectNothingSaved(c);
    });
  });

  it("rejects more than the servings left, saying how many are left", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const lines = [await line(c, "Leche flan"), await line(c, "Pork sinigang with rice", 4)];
      const sinigang = await dish(c, "Pork sinigang with rice");
      await actAs(c, who.a);
      expect((await placeError(c, { lines }))?.message).toBe(`NOT_ENOUGH_SERVINGS:${sinigang}:3`);
      await expectNothingSaved(c);
    });
  });

  it("turns a dish sold out when an order uses its last serving", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const sinigang = await line(c, "Pork sinigang with rice", 3);
      await actAs(c, who.a);
      await place(c, { lines: [sinigang] });
      const { rows } = await c.query("select availability, servings_left from public.menu_list() where name = 'Pork sinigang with rice'");
      expect(rows[0]).toEqual({ availability: "sold_out", servings_left: 0 });
      await actAs(c, who.b);
      expect((await placeError(c, { lines: [{ ...sinigang, quantity: 1 }] }))?.message).toBe(`DISH_UNAVAILABLE:${sinigang.dish_id}`);
    });
  });
});

describe("place_order: opening hours, pause and limits (§5.3, §8.1 steps 3-4)", () => {
  it.each([
    ["before opening", "2026-12-01 06:59:00+08"],
    ["at closing time", "2026-12-01 17:00:00+08"],
    ["on Sunday", "2026-12-06 11:30:00+08"],
  ])("refuses orders %s (ORDERING_CLOSED)", async (_label, at) => {
    await withRollback(client, async (c) => {
      const who = await setup(c, at);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      expect(await placeError(c, { lines: [turon] })).toEqual({ code: "P0001", message: "ORDERING_CLOSED" });
    });
  });

  it("refuses orders while ordering is paused, also outside the hours (paused wins, D-30)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await c.query("update public.settings set ordering_paused = true, pause_message = 'Back at 12:30 PM.'");
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      expect((await placeError(c, { lines: [turon] }))?.message).toBe("ORDERING_PAUSED");
      await actAsSuperuser(c);
      await pinNow(c, "2026-12-06 11:30:00+08");
      await actAs(c, who.a);
      expect((await placeError(c, { lines: [turon] }))?.message).toBe("ORDERING_PAUSED");
    });
  });

  it("refuses a 4th order in progress (DEMO 3), and allows it again once one is cancelled", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const first = await place(c, { lines: [turon] });
      await place(c, { lines: [turon] });
      await place(c, { lines: [turon] });
      expect(await placeError(c, { lines: [turon] })).toEqual({ code: "P0001", message: "TOO_MANY_ACTIVE_ORDERS:3" });
      // another customer isn't affected
      await actAs(c, who.b);
      await place(c, { lines: [turon] });
      await actAs(c, who.a);
      await c.query("select public.cancel_my_order($1)", [first.code]);
      expect((await place(c, { lines: [turon] })).status).toBe("pending");
    });
  });

  it("counts Preparing and Ready orders as in progress, but not picked-up or cancelled ones", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const o1 = await place(c, { lines: [turon] });
      const o2 = await place(c, { lines: [turon] });
      const o3 = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      await c.query("update public.orders set status = 'processing', accepted_at = now() where id = any ($1)", [[o1.id, o2.id]]);
      await c.query("update public.orders set status = 'ready', ready_at = now() where id = $1", [o2.id]);
      await actAs(c, who.a);
      expect((await placeError(c, { lines: [turon] }))?.message).toBe("TOO_MANY_ACTIVE_ORDERS:3");
      await actAsSuperuser(c);
      await c.query("update public.orders set status = 'completed', completed_at = now() where id = $1", [o2.id]);
      await c.query("update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'sold_out' where id = $1", [o3.id]);
      await actAs(c, who.a);
      await place(c, { lines: [turon] });
      await place(c, { lines: [turon] });
      expect((await placeError(c, { lines: [turon] }))?.message).toBe("TOO_MANY_ACTIVE_ORDERS:3");
    });
  });

  it("follows max_active_orders from settings", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await c.query("update public.settings set max_active_orders = 1");
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      await place(c, { lines: [turon] });
      expect((await placeError(c, { lines: [turon] }))?.message).toBe("TOO_MANY_ACTIVE_ORDERS:1");
    });
  });

  it("refuses an empty order, more than 15 lines, and quantities outside 1-10", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const all = await c.query<{ id: string }>(
        "select id from public.menu_items where servings_left is null and is_available order by name limit 16",
      );
      const sixteen = all.rows.map((r) => ({ dish_id: r.id, quantity: 1 }));
      const turon = await dish(c, "Turon");
      await actAs(c, who.a);
      expect(await placeError(c, { lines: [] })).toEqual({ code: "22023", message: "EMPTY_ORDER" });
      expect(await placeError(c, { lines: sixteen })).toEqual({ code: "22023", message: "TOO_MANY_LINES:15" });
      expect((await place(c, { lines: sixteen.slice(0, 15) })).pickup_no).toBe(1);
      for (const q of [0, -1, 11, 1.5]) {
        expect(await placeError(c, { lines: [{ dish_id: turon, quantity: q }] }), `quantity ${q}`).toEqual({
          code: "22023",
          message: "INVALID_QUANTITY:10",
        });
      }
      expect((await place(c, { lines: [{ dish_id: turon, quantity: 10 }] })).total).toBe("150.00");
    });
  });

  it("follows the line and quantity limits from settings", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await c.query("update public.settings set max_lines_per_order = 2, max_qty_per_dish = 3");
      const lines = [await line(c, "Turon"), await line(c, "Iced tea"), await line(c, "Banana cue")];
      await actAs(c, who.a);
      expect((await placeError(c, { lines }))?.message).toBe("TOO_MANY_LINES:2");
      expect((await placeError(c, { lines: [{ ...lines[0], quantity: 4 }] }))?.message).toBe("INVALID_QUANTITY:3");
    });
  });

  it("refuses malformed lines, duplicate dishes and notes that are too long", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await dish(c, "Turon");
      await actAs(c, who.a);
      const bad: unknown[] = [
        { lines: { dish_id: turon, quantity: 1 } }, // not an array
        { lines: [`${turon}`] },
        { lines: [{ dish_id: "turon", quantity: 1 }] },
        { lines: [{ dish_id: turon, quantity: "2" }] },
        { lines: [{ dish_id: turon }] },
        { lines: [{ dish_id: turon, quantity: 1, note: 5 }] },
      ];
      for (const b of bad) expect((await placeError(c, b as PlaceArgs))?.message, JSON.stringify(b)).toBe("INVALID_LINE");
      expect(
        await placeError(c, { lines: [{ dish_id: turon, quantity: 1 }, { dish_id: turon.toUpperCase(), quantity: 2 }] }),
      ).toEqual({ code: "22023", message: `DUPLICATE_DISH:${turon}` });
      expect((await placeError(c, { lines: [{ dish_id: turon, quantity: 1, note: "x".repeat(101) }] }))?.message).toBe("LINE_NOTE_TOO_LONG");
      expect((await placeError(c, { lines: [{ dish_id: turon, quantity: 1 }], note: "x".repeat(201) }))?.message).toBe("ORDER_NOTE_TOO_LONG");
      const ok = await place(c, { lines: [{ dish_id: turon, quantity: 1, note: "x".repeat(100) }], note: "y".repeat(200) });
      expect(ok.note).toHaveLength(200);
    });
  });

  it("refuses Charge to my account until credit accounts exist (Phase 5)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      expect(await placeError(c, { lines: [turon], pay: "credit" })).toEqual({ code: "22023", message: "CREDIT_NOT_AVAILABLE" });
    });
  });
});

describe("place_order: pickup time (§5.3: today, on a slot, >= now + 15 min, <= closing - 15 min)", () => {
  async function tryAt(c: pg.Client, who: Cast, pickupAt: string) {
    const turon = await line(c, "Turon");
    await actAs(c, who.a);
    const error = await placeError(c, { lines: [turon], pickupAt });
    await actAsSuperuser(c);
    // keep the in-progress limit out of the way
    await c.query("update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'other', cancel_note = 'test' where status = 'pending'");
    return error?.message ?? "ok";
  }

  it.each([
    ["11:45 (now + lead, on a slot)", "2026-12-01 11:45:00+08", "ok"],
    ["12:15", "2026-12-01 12:15:00+08", "ok"],
    ["16:45 (closing - 15 min)", "2026-12-01 16:45:00+08", "ok"],
    ["11:30 (now)", "2026-12-01 11:30:00+08", "INVALID_PICKUP_TIME"],
    ["11:44 (not a slot)", "2026-12-01 11:44:00+08", "INVALID_PICKUP_TIME"],
    ["12:07 (not a slot)", "2026-12-01 12:07:00+08", "INVALID_PICKUP_TIME"],
    ["12:15:30 (seconds)", "2026-12-01 12:15:30+08", "INVALID_PICKUP_TIME"],
    ["12:15:00.5 (a fraction of a second)", "2026-12-01 12:15:00.5+08", "INVALID_PICKUP_TIME"],
    ["17:00 (closing)", "2026-12-01 17:00:00+08", "INVALID_PICKUP_TIME"],
    ["tomorrow 12:00", "2026-12-02 12:00:00+08", "INVALID_PICKUP_TIME"],
    ["yesterday 12:00", "2026-11-30 12:00:00+08", "INVALID_PICKUP_TIME"],
  ])("pickup %s -> %s", async (_label, pickupAt, expected) => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      expect(await tryAt(c, who, pickupAt)).toBe(expected);
    });
  });

  it("agrees with the checkout's slot list (lib/orders/slots.ts) at several pinned times", async () => {
    for (const at of ["2026-12-01 11:30:00+08", "2026-12-01 11:31:10+08", "2026-12-01 07:00:00+08", "2026-12-01 16:29:59+08"]) {
      await withRollback(client, async (c) => {
        const who = await setup(c, at);
        const st = await c.query("select now_at, closes_at from public.canteen_status()");
        const slots = pickupSlots({
          now: st.rows[0].now_at.toISOString(),
          closesAt: st.rows[0].closes_at.toISOString(),
          leadMinutes: 15,
          slotMinutes: 15,
        });
        expect(slots.length, at).toBeGreaterThan(0);
        const step = 15 * 60_000;
        const before = new Date(Date.parse(slots[0]) - step).toISOString();
        const after = new Date(Date.parse(slots.at(-1)!) + step).toISOString();
        expect(await tryAt(c, who, slots[0]), `${at} first`).toBe("ok");
        expect(await tryAt(c, who, slots.at(-1)!), `${at} last`).toBe("ok");
        expect(await tryAt(c, who, before), `${at} before the first`).toBe("INVALID_PICKUP_TIME");
        expect(await tryAt(c, who, after), `${at} after the last`).toBe("INVALID_PICKUP_TIME");
      });
    }
  });

  it("follows the slot length and lead time from settings (30-min slots, 45-min lead)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await c.query("update public.settings set pickup_slot_minutes = 30, min_lead_minutes = 45");
      expect(await tryAt(c, who, "2026-12-01 12:00:00+08")).toBe("INVALID_PICKUP_TIME"); // 30 min ahead
      expect(await tryAt(c, who, "2026-12-01 12:15:00+08")).toBe("INVALID_PICKUP_TIME"); // not a 30-min slot
      expect(await tryAt(c, who, "2026-12-01 12:30:00+08")).toBe("ok");
    });
  });

  it("saves the chosen time; ASAP is null", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const later = await place(c, { lines: [turon], pickupAt: "2026-12-01 12:15:00+08" });
      expect(later.pickup_at?.toISOString()).toBe("2026-12-01T04:15:00.000Z");
      expect((await place(c, { lines: [turon] })).pickup_at).toBeNull();
    });
  });
});

describe("pickup numbers (§8.1 step 9)", () => {
  it("are unique per day, in order, and restart on a new canteen day", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const n1 = (await place(c, { lines: [turon] })).pickup_no;
      await actAs(c, who.b);
      const n2 = (await place(c, { lines: [turon] })).pickup_no;
      const n3 = (await place(c, { lines: [turon] })).pickup_no;
      expect([n1, n2, n3]).toEqual([1, 2, 3]);

      await actAsSuperuser(c);
      await pinNow(c, "2026-12-02 07:05:00+08");
      await actAs(c, who.a);
      const next = await place(c, { lines: [turon] });
      expect(next.pickup_no).toBe(1);
      await actAsSuperuser(c);
      const days = await c.query("select day::text, last_pickup_no from public.daily_counters order by day");
      expect(days.rows).toEqual([
        { day: "2026-12-01", last_pickup_no: 3 },
        { day: "2026-12-02", last_pickup_no: 1 },
      ]);
      const dup = await sqlError(
        c,
        "insert into public.orders (code, order_day, pickup_no, customer_id, total, client_request_id) values ('C2G-AAAAAA', '2026-12-02', 1, $1, 1, gen_random_uuid())",
        [await customerId(c, who.b)],
      );
      expect(dup?.code).toBe("23505");
    });
  });

  it("uses the Manila day: 11:30 PM UTC on 30 Nov is already 1 Dec in Manila", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c, "2026-11-30 23:30:00+00"); // = 1 Dec 07:30 in Manila
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const o = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      const { rows } = await c.query("select order_day::text as d from public.orders where id = $1", [o.id]);
      expect(rows[0].d).toBe("2026-12-01");
    });
  });
});

describe("who may order (§8.1 step 1)", () => {
  it("refuses anonymous callers (no execute privilege)", async () => {
    await withRollback(client, async (c) => {
      await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, null);
      expect((await placeError(c, { lines: [turon] }))?.code).toBe("42501");
    });
  });

  it("refuses a deactivated account (NOT_A_CUSTOMER) and never takes the customer from the request", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await c.query("update public.profiles set is_active = false where id = $1", [who.b]);
      await actAs(c, who.b);
      expect(await placeError(c, { lines: [turon] })).toEqual({ code: "42501", message: "NOT_A_CUSTOMER" });
      // a "customer_id" key in the line is just ignored
      await actAs(c, who.a);
      const o = await place(c, { lines: [{ ...turon, customer_id: "00000000-0000-4000-8000-000000000000" }] });
      await actAsSuperuser(c);
      expect(o.customer_id).toBe(await customerId(c, who.a));
    });
  });

  it("lets staff order food for themselves, as customers", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.staff);
      const o = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      expect(o.customer_id).toBe(await customerId(c, who.staff));
    });
  });
});

// cancel_my_order -----------------------------------------------------------------------------------

describe("cancel_my_order (§5.4, §8.2)", () => {
  it("cancels the customer's own Placed order, puts counted servings back and notifies them", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const lines = [await line(c, "Leche flan", 3), await line(c, "Pork sinigang with rice", 2), await line(c, "Turon")];
      await actAs(c, who.a);
      const o = await place(c, { lines });
      await actAsSuperuser(c);
      expect([await servings(c, "Leche flan"), await servings(c, "Pork sinigang with rice")]).toEqual([5, 1]);
      await pinNow(c, "2026-12-01 11:34:00+08");
      await actAs(c, who.a);
      const { rows } = await c.query("select * from public.cancel_my_order($1)", [o.code.toLowerCase()]);
      expect(rows[0]).toMatchObject({ status: "cancelled", cancel_reason: "customer_request", cancelled_by: who.a });
      expect(rows[0].cancelled_at.toISOString()).toBe("2026-12-01T03:34:00.000Z");
      await actAsSuperuser(c);
      expect([await servings(c, "Leche flan"), await servings(c, "Pork sinigang with rice"), await servings(c, "Turon")]).toEqual([8, 3, null]);
      const n = await c.query("select kind, title, body from public.notifications where user_id = $1 order by created_at, kind desc", [who.a]);
      expect(n.rows).toEqual([
        { kind: "order_placed", title: "Order #001 placed", body: "We'll tell you when it's ready." },
        { kind: "order_cancelled", title: "#001 was cancelled", body: "Reason: Customer asked." },
      ]);
      const log = await c.query("select action, actor_id, details from public.activity_log where entity_id = $1 order by id", [o.id]);
      expect(log.rows.map((r) => r.action)).toEqual(["order.place", "order.status"]);
      expect(log.rows[1]).toMatchObject({ actor_id: who.a, details: { code: o.code, from: "pending", to: "cancelled", reason: "customer_request" } });
    });
  });

  it("refuses someone else's order as if it didn't exist (ORDER_NOT_FOUND), and staff can't use it either", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const o = await place(c, { lines: [turon] });
      for (const user of [who.b, who.staff, who.admin]) {
        await actAs(c, user);
        expect(await sqlError(c, "select public.cancel_my_order($1)", [o.code])).toEqual({ code: "P0002", message: "ORDER_NOT_FOUND" });
      }
      await actAs(c, null);
      expect((await sqlError(c, "select public.cancel_my_order($1)", [o.code]))?.code).toBe("42501");
      await actAsSuperuser(c);
      expect((await c.query("select status from public.orders where id = $1", [o.id])).rows[0].status).toBe("pending");
    });
  });

  it("refuses once the kitchen has started (only Placed orders), and a second cancel", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const o1 = await place(c, { lines: [turon] });
      const o2 = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      await c.query("update public.orders set status = 'processing', accepted_at = now() where id = $1", [o1.id]);
      await actAs(c, who.a);
      expect(await sqlError(c, "select public.cancel_my_order($1)", [o1.code])).toEqual({ code: "P0001", message: "ORDER_NOT_CANCELLABLE" });
      await c.query("select public.cancel_my_order($1)", [o2.code]);
      expect((await sqlError(c, "select public.cancel_my_order($1)", [o2.code]))?.message).toBe("ORDER_NOT_CANCELLABLE");
      expect((await sqlError(c, "select public.cancel_my_order($1)", ["C2G-NOPE22"]))?.message).toBe("ORDER_NOT_FOUND");
    });
  });
});

// The status machine guard and the notification trigger -------------------------------------------------

describe("orders guard: status machine and fixed columns, for every path (§8.2)", () => {
  it("allows only the §8.2 transitions, even for the superuser", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const o = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      const set = (sql: string) => sqlError(c, `update public.orders set ${sql} where id = $1`, [o.id]);
      expect((await set("status = 'ready', ready_at = now()"))?.message).toBe("INVALID_STATUS_CHANGE");
      expect((await set("status = 'completed', completed_at = now(), ready_at = now(), accepted_at = now()"))?.message).toBe(
        "INVALID_STATUS_CHANGE",
      );
      expect(await set("status = 'processing', accepted_at = now()")).toBeNull();
      expect((await set("status = 'pending'"))?.message).toBe("INVALID_STATUS_CHANGE");
      expect(await set("status = 'ready', ready_at = now()")).toBeNull();
      expect(await set("status = 'completed', completed_at = now()")).toBeNull();
      expect((await set("status = 'cancelled', cancelled_at = now(), cancel_reason = 'sold_out', completed_at = null"))?.message).toBe(
        "INVALID_STATUS_CHANGE",
      );
    });
  });

  it("never lets the code, number, customer, total or request ID change", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const o = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      for (const change of ["total = 0.01", "pickup_no = 99", "code = 'C2G-AAAAAA'", "client_request_id = gen_random_uuid()", "order_day = '2026-12-02'"]) {
        expect((await sqlError(c, `update public.orders set ${change} where id = $1`, [o.id]))?.message, change).toBe("PROTECTED_COLUMN");
      }
    });
  });

  it("requires the step times and a reason for cancelled orders (CHECKs)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const o = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      expect((await sqlError(c, "update public.orders set status = 'processing' where id = $1", [o.id]))?.code).toBe("23514");
      expect((await sqlError(c, "update public.orders set status = 'cancelled', cancelled_at = now() where id = $1", [o.id]))?.code).toBe("23514");
      expect(
        (await sqlError(c, "update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'other' where id = $1", [o.id]))?.code,
      ).toBe("23514");
    });
  });
});

describe("notification trigger: one per status change, §5.6 texts, customer only (FR-03, BR-6)", () => {
  it("writes Preparing, Ready and Picked up for the order's customer and nobody else", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.b);
      await place(c, { lines: [turon] }); // B is #001
      await actAs(c, who.a);
      const o = await place(c, { lines: [turon] }); // A is #002
      await actAsSuperuser(c);
      await c.query("update public.orders set status = 'processing', accepted_at = now() where id = $1", [o.id]);
      await c.query("update public.orders set note = 'no change of status' where id = $1", [o.id]);
      await c.query("update public.orders set status = 'ready', ready_at = now() where id = $1", [o.id]);
      await c.query("update public.orders set status = 'completed', completed_at = now() where id = $1", [o.id]);
      const a = await c.query("select kind, title, body from public.notifications where user_id = $1 order by created_at, id", [who.a]);
      expect(a.rows.map((r) => r.kind).sort()).toEqual(["order_picked_up", "order_placed", "order_preparing", "order_ready"]);
      expect(a.rows).toEqual(
        expect.arrayContaining([
          { kind: "order_placed", title: "Order #002 placed", body: "We'll tell you when it's ready." },
          { kind: "order_preparing", title: "Preparing #002", body: "The kitchen has started your order." },
          { kind: "order_ready", title: "#002 is ready", body: "Show #002 at the pickup counter." },
          { kind: "order_picked_up", title: "Picked up", body: "Thanks for ordering with CAN2GO." },
        ]),
      );
      expect(await count(c, "select 1 from public.notifications where user_id = $1", [who.b])).toBe(1);
      expect(await count(c, "select 1 from public.notifications where user_id in ($1, $2)", [who.staff, who.admin])).toBe(0);
    });
  });

  it("words the cancel reason (§5.6 'Reason: Sold out.'; Other shows the note)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      const o1 = await place(c, { lines: [turon] });
      const o2 = await place(c, { lines: [turon] });
      await actAsSuperuser(c);
      await c.query("update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'sold_out' where id = $1", [o1.id]);
      await c.query(
        "update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'other', cancel_note = 'The stove broke' where id = $1",
        [o2.id],
      );
      const { rows } = await c.query("select title, body from public.notifications where kind = 'order_cancelled' order by title");
      expect(rows).toEqual([
        { title: "#001 was cancelled", body: "Reason: Sold out." },
        { title: "#002 was cancelled", body: "Reason: The stove broke." },
      ]);
    });
  });

  it("skips customers without a sign-in account, but still logs the order", async () => {
    await withRollback(client, async (c) => {
      await setup(c);
      const cust = await c.query("insert into public.customers (full_name, is_demo) values ('Walk-in Demo', true) returning id");
      await c.query(
        `insert into public.orders (code, order_day, pickup_no, customer_id, total, client_request_id)
         values ('C2G-WWWWWW', '2026-12-01', 50, $1, 15, gen_random_uuid())`,
        [cust.rows[0].id],
      );
      expect(await count(c, "select 1 from public.notifications")).toBe(0);
      expect(await count(c, "select 1 from public.activity_log where action = 'order.place'")).toBe(1);
    });
  });
});

// RLS -------------------------------------------------------------------------------------------------------

describe("RLS: who reads and writes orders, lines, notifications and counters (§9 rules 1 and 4)", () => {
  async function scenario(c: pg.Client) {
    const who = await setup(c);
    const turon = await line(c, "Turon");
    const tea = await line(c, "Iced tea");
    await actAs(c, who.a);
    const a1 = await place(c, { lines: [turon, tea] });
    const a2 = await place(c, { lines: [turon] });
    await actAs(c, who.b);
    const b1 = await place(c, { lines: [tea] });
    await actAsSuperuser(c);
    return { who, a1, a2, b1 };
  }

  const READS = {
    orders: "select id from public.orders",
    order_items: "select id from public.order_items",
    notifications: "select id from public.notifications",
    daily_counters: "select day from public.daily_counters",
  };

  it("anon reads nothing; A and B see only their own; staff and admin see every order but no notifications", async () => {
    await withRollback(client, async (c) => {
      const { who } = await scenario(c);
      const expected: Record<string, Record<keyof typeof READS, number | "denied">> = {
        anon: { orders: "denied", order_items: "denied", notifications: "denied", daily_counters: "denied" },
        a: { orders: 2, order_items: 3, notifications: 2, daily_counters: 0 },
        b: { orders: 1, order_items: 1, notifications: 1, daily_counters: 0 },
        staff: { orders: 3, order_items: 4, notifications: 0, daily_counters: 1 },
        admin: { orders: 3, order_items: 4, notifications: 0, daily_counters: 1 },
      };
      for (const [name, table] of Object.entries(expected)) {
        const user = name === "anon" ? null : who[name as keyof Cast];
        for (const [t, want] of Object.entries(table)) {
          await actAs(c, user);
          const sql = READS[t as keyof typeof READS];
          const got = want === "denied" ? (await sqlError(c, sql))?.code : await count(c, sql);
          expect(got, `${name} reads ${t}`).toBe(want === "denied" ? "42501" : want);
        }
      }
    });
  });

  it("A's orders, lines and notifications are A's alone (B sees none of them)", async () => {
    await withRollback(client, async (c) => {
      const { who, a1 } = await scenario(c);
      await actAs(c, who.b);
      expect(await count(c, "select 1 from public.orders where id = $1", [a1.id])).toBe(0);
      expect(await count(c, "select 1 from public.order_items where order_id = $1", [a1.id])).toBe(0);
      expect(await count(c, "select 1 from public.notifications where order_id = $1", [a1.id])).toBe(0);
      expect(await count(c, "select 1 from public.my_orders($1)", [a1.code])).toBe(0);
    });
  });

  it("nobody inserts, updates or deletes orders, lines or counters directly through the API", async () => {
    await withRollback(client, async (c) => {
      const { who, a1 } = await scenario(c);
      const custA = await customerId(c, who.a);
      const turon = await dish(c, "Turon");
      const writes = [
        [`insert into public.orders (code, order_day, pickup_no, customer_id, total, client_request_id) values ('C2G-AAAAAA', '2026-12-01', 99, '${custA}', 1, gen_random_uuid())`],
        [`update public.orders set total = 0.01 where id = '${a1.id}'`],
        [`update public.orders set status = 'cancelled' where id = '${a1.id}'`],
        [`delete from public.orders where id = '${a1.id}'`],
        [`insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity) values ('${a1.id}', '${turon}', 'x', 0.01, 1)`],
        [`update public.order_items set unit_price = 0.01 where order_id = '${a1.id}'`],
        [`delete from public.order_items where order_id = '${a1.id}'`],
        ["insert into public.daily_counters (day, last_pickup_no) values ('2026-12-09', 1)"],
        ["update public.daily_counters set last_pickup_no = 1"],
        [`insert into public.notifications (user_id, kind, title, body) values ('${who.a}', 'order_ready', 'x', 'y')`],
        [`delete from public.notifications where user_id = '${who.a}'`],
      ];
      for (const user of [null, who.a, who.b, who.staff, who.admin]) {
        for (const [sql] of writes) {
          await actAs(c, user);
          expect((await sqlError(c, sql))?.code, `${user ?? "anon"}: ${sql}`).toBe("42501");
        }
      }
    });
  });

  it("the guard triggers refuse API roles even if a grant is widened by mistake", async () => {
    await withRollback(client, async (c) => {
      const { who, a1 } = await scenario(c);
      await c.query("grant insert, update, delete on public.orders, public.order_items, public.notifications to authenticated");
      await c.query("create policy test_wide on public.orders for update to authenticated using (true)");
      await actAs(c, who.a);
      expect(await sqlError(c, "update public.orders set total = 0.01 where id = $1", [a1.id])).toMatchObject({
        code: "42501",
        message: "PROTECTED_COLUMN",
      });
      expect((await sqlError(c, "update public.notifications set title = 'x' where user_id = $1", [who.a]))?.message).toBe("PROTECTED_COLUMN");
    });
  });

  it("a customer may only set read_at on their own notifications", async () => {
    await withRollback(client, async (c) => {
      const { who } = await scenario(c);
      await actAs(c, who.a);
      const mine = await c.query("update public.notifications set read_at = now() where user_id = $1 returning id", [who.a]);
      expect(mine.rowCount).toBe(2);
      // B's notification isn't visible to A, so nothing is updated
      const theirs = await c.query("update public.notifications set read_at = now() where user_id = $1 returning id", [who.b]);
      expect(theirs.rowCount).toBe(0);
      expect((await sqlError(c, "update public.notifications set title = 'Free food' where user_id = $1", [who.a]))?.code).toBe("42501");
      expect((await sqlError(c, "update public.notifications set user_id = $2 where user_id = $1", [who.a, who.b]))?.code).toBe("42501");
      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.notifications where user_id = $1 and read_at is null", [who.b])).toBe(1);
    });
  });

  it("my_orders returns only the caller's own orders, even for staff, with the lines", async () => {
    await withRollback(client, async (c) => {
      const { who, a1, b1 } = await scenario(c);
      await actAs(c, who.a);
      const mine = await c.query("select code, status, total, lines from public.my_orders()");
      expect(mine.rows.map((r) => r.code).sort()).toEqual([a1.code, (await c.query("select code from public.my_orders() where code <> $1", [a1.code])).rows[0].code].sort());
      const one = await c.query("select lines from public.my_orders($1)", [a1.code]);
      expect(one.rows[0].lines.map((l: { name: string; unit_price: number }) => [l.name, l.unit_price])).toEqual([
        ["Iced tea", 20],
        ["Turon", 15],
      ]);
      await actAs(c, who.staff);
      expect(await count(c, "select 1 from public.my_orders()")).toBe(0);
      expect(await count(c, "select 1 from public.my_orders($1)", [b1.code])).toBe(0);
      await actAs(c, who.a);
      await c.query("select public.cancel_my_order($1)", [a1.code]);
      expect(await count(c, "select 1 from public.my_orders(null, true)")).toBe(1);
    });
  });
});

// The seed (§9 "Seed data") -----------------------------------------------------------------------------------

describe("seed: 12 demo customers and today's orders, safe to run twice", () => {
  it("adds 5 Picked up, 1 Cancelled, 1 Ready, 3 Preparing and 2 Placed orders for today with real numbers and SQL totals", async () => {
    expect(SEED_SQL).toContain(DEMO_ORDERS_MARKER);
    await withRollback(client, async (c) => {
      await pinNow(c, NOW);
      await c.query(SEED_SQL);
      await c.query(SEED_SQL); // twice: nothing is added the second time
      const customers = await c.query(
        "select count(*)::int as n, bool_and(is_demo and user_id is null and email like '%@example.com' and mobile like '+63917000%') as ok from public.customers",
      );
      expect(customers.rows[0]).toEqual({ n: 12, ok: true });
      const orders = await c.query(
        `select o.pickup_no, o.status, o.total, o.order_day::text as day, o.is_demo, o.cancel_reason, o.code,
                (select sum(i.line_total) from public.order_items i where i.order_id = o.id) as lines_total
           from public.orders o order by o.pickup_no`,
      );
      // Phase 5 added the credit orders #002, #004 and #008 (D-71)
      expect(orders.rows.map((r) => [r.pickup_no, r.status, r.total])).toEqual([
        [1, "completed", "110.00"],
        [2, "completed", "100.00"],
        [3, "completed", "105.00"],
        [4, "completed", "65.00"],
        [5, "completed", "75.00"],
        [6, "cancelled", "115.00"],
        [7, "ready", "100.00"],
        [8, "processing", "95.00"],
        [9, "processing", "160.00"],
        [10, "processing", "100.00"],
        [11, "pending", "110.00"],
        [12, "pending", "50.00"],
      ]);
      for (const r of orders.rows) {
        expect(r).toMatchObject({ day: TODAY, is_demo: true });
        expect(r.lines_total).toBe(r.total);
        expect(r.code).toMatch(CODE_RE);
      }
      expect(orders.rows[5].cancel_reason).toBe("sold_out");
      const counter = await c.query("select day::text, last_pickup_no from public.daily_counters");
      expect(counter.rows).toEqual([{ day: TODAY, last_pickup_no: 12 }]);
      expect(await count(c, "select 1 from public.notifications")).toBe(0); // no sign-in accounts
      // a real order today continues the numbering
      const who = await cast(c);
      const turon = await line(c, "Turon");
      await actAs(c, who.a);
      expect((await place(c, { lines: [turon] })).pickup_no).toBe(13);
    });
  });
});

// Races (§8.5, NFR-03) ---------------------------------------------------------------------------------------

describe("race: parallel place_order calls on separate connections (§8.5, NFR-03)", () => {
  const N = 20;
  const RACE_NOW = "2026-12-03 11:30:00+08"; // Thursday
  const RACE_DAY_2 = "2026-12-04 11:30:00+08"; // Friday

  type Fixtures = { setup: pg.Client; users: string[]; categoryId: string; dish5: string; dishFree: string };

  async function commitFixtures(): Promise<Fixtures> {
    const setupClient = await connect();
    await setupClient.query("begin");
    const stamp = Date.now();
    const cat = await setupClient.query(
      "insert into public.categories (name, slug, icon, sort_order) values ($1, $2, 'general', 9000) returning id",
      [`Race ${stamp}`, `race-${stamp}`],
    );
    const categoryId = cat.rows[0].id;
    const d5 = await setupClient.query(
      "insert into public.menu_items (category_id, name, price, servings_left) values ($1, $2, 30, 5) returning id",
      [categoryId, `Race flan ${stamp}`],
    );
    const dFree = await setupClient.query(
      "insert into public.menu_items (category_id, name, price) values ($1, $2, 15) returning id",
      [categoryId, `Race turon ${stamp}`],
    );
    const users: string[] = [];
    for (let i = 0; i < N; i++) {
      users.push(await createUser(setupClient, { email: `race-${i}-${stamp}@example.com`, meta: signup(`Race ${i}`) }));
    }
    await setupClient.query("commit");
    return { setup: setupClient, users, categoryId, dish5: d5.rows[0].id, dishFree: dFree.rows[0].id };
  }

  async function cleanup(f: Fixtures) {
    const s = f.setup;
    await s.query("rollback").catch(() => undefined);
    const customers = await s.query("select id from public.customers where user_id = any ($1)", [f.users]);
    const ids = customers.rows.map((r) => r.id);
    // activity_log is append-only (a trigger); skip triggers just to remove this test's entries
    await s.query("set session_replication_role = replica");
    await s.query(
      "delete from public.activity_log where actor_id = any ($1) or entity_id in (select id::text from public.orders where customer_id = any ($2))",
      [f.users, ids],
    );
    await s.query("set session_replication_role = origin");
    await s.query("delete from public.orders where customer_id = any ($1)", [ids]);
    await s.query("delete from public.daily_counters where day in ('2026-12-03', '2026-12-04')");
    await s.query("delete from public.menu_items where category_id = $1", [f.categoryId]);
    await s.query("delete from public.categories where id = $1", [f.categoryId]);
    await s.query("delete from public.customers where id = any ($1)", [ids]);
    await s.query("delete from auth.users where id = any ($1)", [f.users]);
    await s.end();
  }

  /**
   * Opens a transaction on each connection as `users[i]` with "now" pinned,
   * then fires all the calls at once and commits each. Returns "ok:<order id>"
   * or the error message per caller.
   */
  async function race(conns: pg.Client[], users: string[], at: string, args: (i: number) => PlaceArgs): Promise<string[]> {
    await Promise.all(
      conns.map(async (conn, i) => {
        await conn.query("begin");
        await conn.query("set local role authenticated");
        await conn.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: users[i], role: "authenticated" })]);
        await conn.query("select set_config('app.now_override', $1, true)", [at]);
      }),
    );
    return Promise.all(
      conns.map(async (conn, i) => {
        try {
          const { rows } = await conn.query<OrderRow>(PLACE_SQL, placeParams(args(i)));
          await conn.query("commit");
          return `ok:${rows[0].id}`;
        } catch (error) {
          await conn.query("rollback");
          return (error as Error).message;
        }
      }),
    );
  }

  it("#1: 20 parallel calls with the same request ID create exactly 1 order (and use up servings once)", async () => {
    const f = await commitFixtures();
    const conns: pg.Client[] = [];
    try {
      for (let i = 0; i < N; i++) conns.push(await connect());
      const requestId = randomUUID();
      const sameUser = Array(N).fill(f.users[0]);
      const results = await race(conns, sameUser, RACE_NOW, () => ({ lines: [{ dish_id: f.dish5, quantity: 2 }], requestId }));
      expect(results.filter((r) => !r.startsWith("ok:"))).toEqual([]);
      expect(new Set(results).size).toBe(1); // every caller got the same order
      const orders = await f.setup.query(
        "select count(*)::int as n from public.orders where client_request_id = $1",
        [requestId],
      );
      expect(orders.rows[0].n).toBe(1);
      const left = await f.setup.query("select servings_left from public.menu_items where id = $1", [f.dish5]);
      expect(left.rows[0].servings_left).toBe(3);
      const notes = await f.setup.query("select count(*)::int as n from public.notifications where user_id = $1", [f.users[0]]);
      expect(notes.rows[0].n).toBe(1);
    } finally {
      await Promise.all(conns.map((conn) => conn.end()));
      await cleanup(f);
    }
  });

  it("#2: a dish with 5 servings and 20 parallel one-serving orders -> exactly 5 succeed; servings end at 0", async () => {
    const f = await commitFixtures();
    const conns: pg.Client[] = [];
    try {
      for (let i = 0; i < N; i++) conns.push(await connect());
      const results = await race(conns, f.users, RACE_NOW, () => ({ lines: [{ dish_id: f.dish5, quantity: 1 }] }));
      const ok = results.filter((r) => r.startsWith("ok:"));
      const soldOut = results.filter((r) => r === `DISH_UNAVAILABLE:${f.dish5}`);
      expect({ ok: ok.length, soldOut: soldOut.length, other: results.filter((r) => !r.startsWith("ok:") && !soldOut.includes(r)) }).toEqual({
        ok: 5,
        soldOut: 15,
        other: [],
      });
      const left = await f.setup.query("select servings_left from public.menu_items where id = $1", [f.dish5]);
      expect(left.rows[0].servings_left).toBe(0);
      const lines = await f.setup.query("select coalesce(sum(quantity), 0)::int as n from public.order_items where menu_item_id = $1", [f.dish5]);
      expect(lines.rows[0].n).toBe(5);
      const nos = await f.setup.query("select pickup_no from public.orders where order_day = '2026-12-03' order by pickup_no");
      expect(nos.rows.map((r) => r.pickup_no)).toEqual([1, 2, 3, 4, 5]);
    } finally {
      await Promise.all(conns.map((conn) => conn.end()));
      await cleanup(f);
    }
  });

  it("#4: 20 parallel orders from different customers -> 20 distinct pickup numbers (1-20)", async () => {
    const f = await commitFixtures();
    const conns: pg.Client[] = [];
    try {
      for (let i = 0; i < N; i++) conns.push(await connect());
      const results = await race(conns, f.users, RACE_DAY_2, (i) => ({ lines: [{ dish_id: f.dishFree, quantity: 1 + (i % 3) }] }));
      expect(results.filter((r) => !r.startsWith("ok:"))).toEqual([]);
      const nos = await f.setup.query("select pickup_no from public.orders where order_day = '2026-12-04' order by pickup_no");
      expect(nos.rows.map((r) => r.pickup_no)).toEqual(Array.from({ length: N }, (_, i) => i + 1));
      const counter = await f.setup.query("select last_pickup_no from public.daily_counters where day = '2026-12-04'");
      expect(counter.rows[0].last_pickup_no).toBe(N);
    } finally {
      await Promise.all(conns.map((conn) => conn.end()));
      await cleanup(f);
    }
  });

  it("two dishes listed in opposite orders by 20 callers: no deadlocks, servings exact", async () => {
    const f = await commitFixtures();
    const conns: pg.Client[] = [];
    try {
      for (let i = 0; i < N; i++) conns.push(await connect());
      const results = await race(conns, f.users, RACE_NOW, (i) => ({
        lines:
          i % 2
            ? [{ dish_id: f.dish5, quantity: 1 }, { dish_id: f.dishFree, quantity: 1 }]
            : [{ dish_id: f.dishFree, quantity: 1 }, { dish_id: f.dish5, quantity: 1 }],
      }));
      expect(results.filter((r) => r.startsWith("ok:"))).toHaveLength(5);
      expect(results.filter((r) => !r.startsWith("ok:") && r !== `DISH_UNAVAILABLE:${f.dish5}`)).toEqual([]);
      const left = await f.setup.query("select servings_left from public.menu_items where id = $1", [f.dish5]);
      expect(left.rows[0].servings_left).toBe(0);
    } finally {
      await Promise.all(conns.map((conn) => conn.end()));
      await cleanup(f);
    }
  });
});
