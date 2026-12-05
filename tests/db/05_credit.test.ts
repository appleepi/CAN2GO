/**
 * Phase 5 database tests: credit accounts, the credit check in place_order,
 * charging at hand-over, credit payments, adjustments, voids, the day ledger,
 * anonymizing a customer, RLS and the credit notifications.
 * FR-05, US-05, BR-4; plan §5.1 (deletion request), §5.6, §5.7, §8.1 step 7,
 * §8.3 (every row of the worked examples, table-driven), §8.5 race #3, §9.
 *
 * Every test runs in one transaction that is rolled back, with the menu seed
 * loaded inside it, except the race, which commits its own fixtures on
 * separate connections and removes them afterwards. "Now" is pinned: Tuesday
 * 1 Dec 2026, 11:30 AM in Manila.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, actAsSuperuser, connect, createUser, sqlError, withRollback, type SignupMeta } from "./helpers";

// Today's demo data only: the Phase 6 history below its marker is tested in 06_reports.test.ts
const SEED_SQL = readFileSync(path.join(__dirname, "../../supabase/seed.sql"), "utf8").split("-- ==== DEMO HISTORY (Phase 6) ====")[0];
const DEMO_ORDERS_MARKER = "-- ==== DEMO CUSTOMERS AND ORDERS (Phase 3) ====";
const MENU_SEED_SQL = SEED_SQL.split(DEMO_ORDERS_MARKER)[0];
const NOW = "2026-12-01 11:30:00+08";
const TOMORROW = "2026-12-02 09:00:00+08";
const TODAY = "2026-12-01";

let client: pg.Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.end();
});

// Helpers ---------------------------------------------------------------------------------------

function signup(name: string): SignupMeta {
  return { full_name: name, customer_type: "employee", privacy_consent: true, privacy_notice_version: "v1" };
}

type Cast = { admin: string; staff: string; staff2: string; inactive: string; a: string; b: string };

/** An admin, two staff members, a deactivated staff member and two customers (A and B). */
async function cast(c: pg.Client): Promise<Cast> {
  return {
    admin: await createUser(c, { email: "owner@example.com", meta: signup("Demo Owner"), role: "admin" }),
    staff: await createUser(c, { email: "crew@example.com", meta: signup("Kent Cruz"), role: "staff" }),
    staff2: await createUser(c, { email: "crew2@example.com", meta: signup("Liza Uy"), role: "staff" }),
    inactive: await createUser(c, { email: "gone@example.com", meta: signup("Old Crew"), role: "staff", isActive: false }),
    a: await createUser(c, { email: "franco@example.com", meta: signup("Franco Villanueva") }),
    b: await createUser(c, { email: "ben@example.com", meta: signup("Ben Tan") }),
  };
}

async function pinNow(c: pg.Client, at: string) {
  await c.query("select set_config('app.now_override', $1, true)", [at]);
}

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

async function customerId(c: pg.Client, userId: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>("select id from public.customers where user_id = $1", [userId]);
  return rows[0].id;
}

async function count(c: pg.Client, sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await c.query<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params);
  return rows[0].n;
}

type Order = { id: string; code: string; pickup_no: number; status: string; total: string; payment_preference: string };
type Pref = "counter" | "credit";

const PLACE = "select * from public.place_order($1::jsonb, null, $2::public.payment_preference, null, $3::uuid)";
const SET_STATUS = "select * from public.staff_set_order_status($1, $2::public.order_status, $3::public.order_status)";
const PAY = "select * from public.record_order_payment($1, $2::public.payment_method, $3, $4, $5, $6)";
const HAND_OVER =
  "select public.staff_hand_over($1, $2::public.order_status, $3::public.payment_method, $4, $5, $6, $7) as result";
const CHARGE = "select * from public.charge_order_to_credit($1, $2)";
const CREDIT_PAY = "select * from public.record_credit_payment($1, $2, $3::public.payment_method, $4, $5, $6)";
const SET_ACCOUNT = "select * from public.admin_set_credit_account($1, $2, $3)";
const ADJUST = "select * from public.admin_credit_adjustment($1, $2, $3)";
const VOID = "select * from public.void_payment($1, $2)";
const SUMMARY = "select * from public.credit_summary($1)";

/** place_order as whoever the transaction is acting as. Lines: [dish name, quantity]. */
async function place(c: pg.Client, items: [string, number][], pref: Pref = "counter"): Promise<Order> {
  const lines = items.map(([name, quantity]) => ({ dish_id: dish(name), quantity }));
  const { rows } = await c.query<Order>(PLACE, [JSON.stringify(lines), pref, randomUUID()]);
  return rows[0];
}

async function placeError(c: pg.Client, items: [string, number][], pref: Pref = "credit") {
  const lines = items.map(([name, quantity]) => ({ dish_id: dish(name), quantity }));
  return sqlError(c, PLACE, [JSON.stringify(lines), pref, randomUUID()]);
}

/**
 * An order for `userId`'s customer written directly as the superuser in any
 * status (as the seed does), with real dishes and prices.
 */
async function makeOrder(c: pg.Client, userId: string, status: string, items: [string, number][], pref: Pref = "counter"): Promise<Order> {
  await actAsSuperuser(c);
  const total = await c.query<{ t: string }>(
    "select sum(m.price * q.n::integer)::numeric(10,2) as t from jsonb_each_text($1::jsonb) q(name, n) join public.menu_items m on m.name = q.name",
    [JSON.stringify(Object.fromEntries(items))],
  );
  const { rows } = await c.query<Order>(
    `with n as (
       insert into public.daily_counters as d (day, last_pickup_no) values ($2, 1)
       on conflict (day) do update set last_pickup_no = d.last_pickup_no + 1
       returning last_pickup_no
     )
     insert into public.orders (code, order_day, pickup_no, customer_id, status, total, client_request_id, payment_preference,
                                placed_at, accepted_at, ready_at, completed_at, cancelled_at, cancel_reason)
     select public.new_order_code(), $2, n.last_pickup_no, $1, $3::public.order_status, $4, gen_random_uuid(), $5::public.payment_preference,
            now(),
            case when $3::text in ('processing', 'ready', 'completed') then now() end,
            case when $3::text in ('ready', 'completed') then now() end,
            case when $3::text = 'completed' then now() end,
            case when $3::text = 'cancelled' then now() end,
            case when $3::text = 'cancelled' then 'sold_out'::public.cancel_reason end
     from n
     returning id, code, pickup_no, status, total, payment_preference`,
    [await customerId(c, userId), TODAY, status, total.rows[0].t, pref],
  );
  for (const [name, qty] of items) {
    await c.query(
      `insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity)
       select $1, id, name, price, $3 from public.menu_items where name = $2`,
      [rows[0].id, name, qty],
    );
  }
  return rows[0];
}

type Summary = { customer_id: string; has_account: boolean; credit_limit: string; status: string | null; balance: string; reserved: string; available: string };

/** credit_summary as an admin (the same numbers staff and the customer see). */
async function summaryOf(c: pg.Client, who: Cast, userId: string): Promise<Summary> {
  const id = await customerId(c, userId);
  await actAs(c, who.admin);
  const { rows } = await c.query<Summary>(SUMMARY, [id]);
  await actAsSuperuser(c);
  return rows[0];
}

/** admin_set_credit_account as the admin. */
async function openAccount(c: pg.Client, who: Cast, userId: string, limit: string, status = "active") {
  const id = await customerId(c, userId);
  await actAs(c, who.admin);
  await c.query(SET_ACCOUNT, [id, limit, status]);
  await actAsSuperuser(c);
}

/** Start preparing, Mark ready, Hand over (with `method`) as staff. */
async function handOver(c: pg.Client, staff: string, order: Order, method: string | null, cash: string | null = null) {
  await actAs(c, staff);
  if (order.status === "pending") await c.query(SET_STATUS, [order.id, "pending", "processing"]);
  if (order.status === "pending" || order.status === "processing") await c.query(SET_STATUS, [order.id, "processing", "ready"]);
  const { rows } = await c.query(HAND_OVER, [order.id, "ready", method, method === "cash" ? order.total : null, null, cash, null]);
  await actAsSuperuser(c);
  return rows[0].result;
}

async function notes(c: pg.Client, userId: string, kinds: string[]) {
  const { rows } = await c.query(
    "select kind, title, body from public.notifications where user_id = $1 and kind = any ($2) order by created_at, title",
    [userId, kinds],
  );
  return rows;
}

const CREDIT_KINDS = ["credit_charged", "credit_payment", "credit_adjustment"];

// Structure -----------------------------------------------------------------------------------------

describe("credit_accounts: RLS on, select only for the API roles, function privileges (§9, NFR-02)", () => {
  it("has RLS enabled and grants authenticated select only, anon nothing", async () => {
    const rls = await client.query("select relrowsecurity from pg_class where oid = 'public.credit_accounts'::regclass");
    expect(rls.rows[0].relrowsecurity).toBe(true);
    const { rows } = await client.query(
      `select r.role, p.priv, has_table_privilege(r.role, 'public.credit_accounts', p.priv) as ok
         from (values ('anon'), ('authenticated')) r(role),
              (values ('select'), ('insert'), ('update'), ('delete'), ('truncate')) p(priv)`,
    );
    for (const row of rows) expect(row.ok, `${row.role} ${row.priv}`).toBe(row.role === "authenticated" && row.priv === "select");
  });

  it("lets only signed-in users call the Phase 5 RPCs, and nobody call the internal functions", async () => {
    const { rows } = await client.query(
      `select f, r.role, has_function_privilege(r.role, f, 'execute') as ok
         from (values ('public.credit_summary(uuid, uuid)'), ('public.credit_history(uuid, integer)'),
                      ('public.charge_order_to_credit(uuid, text)'),
                      ('public.record_credit_payment(uuid, numeric, public.payment_method, text, numeric, text)'),
                      ('public.admin_set_credit_account(uuid, numeric, text)'), ('public.admin_credit_adjustment(uuid, numeric, text)'),
                      ('public.void_payment(uuid, text)'), ('public.staff_payment_entries(date)'), ('public.staff_payment_totals(date)'),
                      ('public.admin_anonymize_customer(uuid)'), ('public.staff_customer_detail(uuid)')) fn(f),
              (values ('anon'), ('authenticated')) r(role)`,
    );
    for (const row of rows) expect(row.ok, `${row.role} ${row.f}`).toBe(row.role === "authenticated");
    const internal = await client.query(
      `select f, r.role, has_function_privilege(r.role, f, 'execute') as ok
         from (values ('public.credit_figures(uuid, uuid)'), ('public.credit_available(numeric, text, numeric, numeric)'),
                      ('public.peso_text(numeric)'), ('public.payments_notify()'), ('public.credit_accounts_guard()')) fn(f),
              (values ('anon'), ('authenticated'), ('public')) r(role)`,
    );
    for (const row of internal.rows) expect(row.ok, `${row.role} ${row.f}`).toBe(false);
  });
});

// §8.3, every row (table-driven) ------------------------------------------------------------------------

describe("money: every row of the §8.3 worked examples (table-driven)", () => {
  const FLOW_1: [string, number][] = [["Chicken adobo with rice", 1], ["Extra rice", 1], ["Iced tea", 1]];

  // Rows 1-6: one order each, paid at the counter.
  type PayRow = {
    row: number;
    items: [string, number][];
    total: string;
    pay?: { method: string; amount: string; reference?: string | null; cash?: string | null };
    expect: { error?: string; change?: string | null; status: string; method?: string };
  };
  const PAY_ROWS: PayRow[] = [
    { row: 1, items: FLOW_1, total: "110.00", expect: { status: "unpaid" } },
    { row: 2, items: [["Turon", 2], ["Bottled water", 1]], total: "50.00", expect: { status: "unpaid" } },
    { row: 3, items: FLOW_1, total: "110.00", pay: { method: "cash", amount: "110.00", cash: "200.00" }, expect: { change: "90.00", status: "paid", method: "cash" } },
    { row: 4, items: FLOW_1, total: "110.00", pay: { method: "gcash", amount: "110.00", reference: null }, expect: { error: "REFERENCE_REQUIRED", status: "unpaid" } },
    { row: 5, items: FLOW_1, total: "110.00", pay: { method: "cash", amount: "100.00", cash: "100.00" }, expect: { error: "AMOUNT_NOT_TOTAL:110.00", status: "unpaid" } },
  ];

  for (const r of PAY_ROWS) {
    it(`row ${r.row}: total ${r.total}${r.pay ? `, ${r.pay.method} ${r.pay.amount}` : ""} -> ${r.expect.error ?? r.expect.status}`, async () => {
      await withRollback(client, async (c) => {
        const who = await setup(c);
        await actAs(c, who.b);
        const o = await place(c, r.items);
        expect(o.total).toBe(r.total);
        await actAs(c, who.staff);
        if (r.pay) {
          const params = [o.id, r.pay.method, r.pay.amount, r.pay.reference ?? null, r.pay.cash ?? null, null];
          if (r.expect.error) expect((await sqlError(c, PAY, params))?.message).toBe(r.expect.error);
          else expect((await c.query(PAY, params)).rows[0]).toMatchObject({ amount: r.total, change_due: r.expect.change ?? null });
        }
        const ps = await c.query("select * from public.order_payment_status($1)", [o.id]);
        expect(ps.rows[0]).toEqual({ status: r.expect.status, method: r.expect.method ?? null });
      });
    });
  }

  it("row 6: GCash ₱110 voided (wrong reference), then cash ₱110 -> Paid (cash); the voided entry stays visible and is left out of totals", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.b);
      const o = await place(c, FLOW_1);
      await actAs(c, who.staff);
      const gcash = (await c.query(PAY, [o.id, "gcash", "110.00", "GC-WRONG-1", null, null])).rows[0];
      await c.query(VOID, [gcash.id, "Wrong reference number"]);
      expect((await c.query("select * from public.order_payment_status($1)", [o.id])).rows[0]).toEqual({ status: "unpaid", method: null });
      await actAsSuperuser(c);
      await pinNow(c, "2026-12-01 11:32:00+08");
      await actAs(c, who.staff);
      await c.query(PAY, [o.id, "cash", "110.00", null, "110.00", null]);
      expect((await c.query("select * from public.order_payment_status($1)", [o.id])).rows[0]).toEqual({ status: "paid", method: "cash" });
      const detail = await c.query("select payments from public.staff_order_detail($1)", [o.code]);
      expect(detail.rows[0].payments.map((p: { method: string; void_reason: string | null }) => [p.method, p.void_reason])).toEqual([
        ["gcash", "Wrong reference number"],
        ["cash", null],
      ]);
      const totals = await c.query("select kind, method, entries, total from public.staff_payment_totals(null)");
      expect(totals.rows).toEqual([{ kind: "order_payment", method: "cash", entries: 1, total: "110.00" }]);
      const entries = await c.query("select method, voided_at is not null as voided, void_reason from public.staff_payment_entries(null)");
      expect(entries.rows).toEqual([
        { method: "gcash", voided: true, void_reason: "Wrong reference number" },
        { method: "cash", voided: false, void_reason: null },
      ]);
    });
  });

  // Rows 7-15: one customer's account (limit ₱500), step by step. Each row
  // replays the rows it builds on, then checks its own result.
  type Ctx = { c: pg.Client; who: Cast; orders: Record<string, Order>; customer: string };
  type Step = { row: number; title: string; after: number[]; run: (ctx: Ctx) => Promise<void> };

  const STEPS: Step[] = [
    {
      row: 7,
      title: "limit ₱500, balance ₱300, one order in progress charging ₱80 -> available ₱120.00",
      after: [],
      run: async ({ c, who, orders }) => {
        await openAccount(c, who, who.a, "500.00");
        // ₱300 on the account: four adobos picked up and charged
        const old = await makeOrder(c, who.a, "ready", [["Chicken adobo with rice", 4]]);
        await handOver(c, who.staff, old, "credit");
        await actAs(c, who.a);
        orders.eighty = await place(c, [["Fried chicken with rice", 1]], "credit"); // ₱80, Placed
        await actAsSuperuser(c);
        expect(await summaryOf(c, who, who.a)).toMatchObject({ credit_limit: "500.00", status: "active", balance: "300.00", reserved: "80.00", available: "120.00" });
      },
    },
    {
      row: 8,
      title: "then a new ₱110 credit order -> accepted; available ₱10.00",
      after: [7],
      run: async ({ c, who, orders }) => {
        await actAs(c, who.a);
        orders.flow1 = await place(c, FLOW_1, "credit");
        expect(orders.flow1).toMatchObject({ total: "110.00", payment_preference: "credit", status: "pending" });
        await actAsSuperuser(c);
        expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "300.00", reserved: "190.00", available: "10.00" });
      },
    },
    {
      row: 9,
      title: "or instead a ₱130 credit order -> rejected: NOT_ENOUGH_CREDIT:120.00 (\"Only ₱120.00 available on your account\")",
      after: [7],
      run: async ({ c, who }) => {
        await actAs(c, who.a);
        expect(await placeError(c, [["Tapsilog", 1], ["Pancit canton", 1]])).toEqual({ code: "P0001", message: "NOT_ENOUGH_CREDIT:120.00" });
        await actAsSuperuser(c);
        expect(await summaryOf(c, who, who.a)).toMatchObject({ reserved: "80.00", available: "120.00" });
        expect(await count(c, "select 1 from public.orders where total = 130")).toBe(0);
      },
    },
    {
      row: 10,
      title: "the ₱110 credit order is handed over -> charge ₱110; balance ₱410.00; available ₱10.00",
      after: [7, 8],
      run: async ({ c, who, orders }) => {
        // its own ₱110 is reserved while in progress, so it must not count against itself
        await handOver(c, who.staff, orders.flow1, "credit");
        const charge = await c.query("select kind, method, amount from public.payments where order_id = $1", [orders.flow1.id]);
        expect(charge.rows).toEqual([{ kind: "credit_charge", method: "credit", amount: "110.00" }]);
        expect((await c.query("select status from public.orders where id = $1", [orders.flow1.id])).rows[0].status).toBe("completed");
        expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "410.00", reserved: "80.00", available: "10.00" });
        expect(await notes(c, who.a, CREDIT_KINDS)).toContainEqual({ kind: "credit_charged", title: "₱110.00 charged to your account", body: "Balance: ₱410.00." });
      },
    },
    {
      row: 11,
      title: "credit payment ₱200 (cash) -> balance ₱210.00; available ₱210.00",
      after: [7, 8, 10],
      run: async ({ c, who, customer }) => {
        await actAs(c, who.staff);
        const p = (await c.query(CREDIT_PAY, [customer, "200.00", "cash", null, "500.00", null])).rows[0];
        expect(p).toMatchObject({ kind: "credit_payment", method: "cash", amount: "200.00", cash_received: "500.00", change_due: "300.00", order_id: null });
        await actAsSuperuser(c);
        expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "210.00", available: "210.00" });
        expect(await notes(c, who.a, CREDIT_KINDS)).toContainEqual({ kind: "credit_payment", title: "Payment received: ₱200.00", body: "Balance: ₱210.00." });
      },
    },
    {
      row: 12,
      title: "credit payment ₱500 while the balance is ₱210 -> rejected",
      after: [7, 8, 10, 11],
      run: async ({ c, who, customer }) => {
        await actAs(c, who.staff);
        expect(await sqlError(c, CREDIT_PAY, [customer, "500.00", "cash", null, null, null])).toEqual({ code: "P0001", message: "CREDIT_PAYMENT_TOO_LARGE:210.00" });
        await actAsSuperuser(c);
        expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "210.00" });
      },
    },
    {
      row: 13,
      title: "admin adjustment −₱10 (\"rounding\") -> balance ₱200.00",
      after: [7, 8, 10, 11],
      run: async ({ c, who, customer }) => {
        await actAs(c, who.admin);
        const adj = (await c.query(ADJUST, [customer, "-10.00", "rounding"])).rows[0];
        expect(adj).toMatchObject({ kind: "credit_adjustment", method: "adjustment", amount: "-10.00", note: "rounding" });
        await actAsSuperuser(c);
        expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "200.00", available: "220.00" });
        expect(await notes(c, who.a, CREDIT_KINDS)).toContainEqual({ kind: "credit_adjustment", title: "Account adjusted: -₱10.00", body: "Balance: ₱200.00." });
      },
    },
    {
      row: 14,
      title: "the account is suspended -> Charge to my account is refused (available ₱0.00) and staff can't charge it",
      after: [7, 8, 10, 11, 13],
      run: async ({ c, who, orders }) => {
        await openAccount(c, who, who.a, "500.00", "suspended");
        expect(await summaryOf(c, who, who.a)).toMatchObject({ status: "suspended", balance: "200.00", available: "0.00" });
        await actAs(c, who.a);
        expect(await placeError(c, [["Turon", 1]])).toEqual({ code: "22023", message: "CREDIT_NOT_AVAILABLE" });
        await actAs(c, who.staff);
        await c.query(SET_STATUS, [orders.eighty.id, "pending", "processing"]);
        await c.query(SET_STATUS, [orders.eighty.id, "processing", "ready"]);
        expect((await sqlError(c, HAND_OVER, [orders.eighty.id, "ready", "credit", null, null, null, null]))?.message).toBe("ACCOUNT_SUSPENDED");
        expect((await sqlError(c, CHARGE, [orders.eighty.id, null]))?.message).toBe("ACCOUNT_SUSPENDED");
        await actAsSuperuser(c);
        expect(await count(c, "select 1 from public.payments where order_id = $1", [orders.eighty.id])).toBe(0);
        // a suspended account can still be paid down
        await actAs(c, who.staff);
        await c.query(CREDIT_PAY, [await customerId(c, who.a), "50.00", "gcash", "GC-777", null, null]);
        await actAsSuperuser(c);
        expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "150.00", available: "0.00" });
      },
    },
    {
      row: 15,
      title: "a Placed credit order is cancelled -> reserved drops; available goes back up",
      after: [7, 8],
      run: async ({ c, who, orders }) => {
        await actAs(c, who.a);
        await c.query("select public.cancel_my_order($1)", [orders.flow1.code]);
        await actAsSuperuser(c);
        expect(await summaryOf(c, who, who.a)).toMatchObject({ reserved: "80.00", available: "120.00" });
      },
    },
  ];

  const byRow = new Map(STEPS.map((s) => [s.row, s]));
  for (const step of STEPS) {
    it(`row ${step.row}: ${step.title}`, async () => {
      await withRollback(client, async (c) => {
        const who = await setup(c);
        const ctx: Ctx = { c, who, orders: {}, customer: await customerId(c, who.a) };
        for (const row of step.after) await byRow.get(row)!.run(ctx);
        await step.run(ctx);
      });
    });
  }
});

// Race #3 (§8.5, NFR-03) -----------------------------------------------------------------------------

describe("race: parallel credit orders on separate connections (§8.5 #3, NFR-03)", () => {
  it("#3: ₱100 available and 5 parallel ₱60 credit orders -> exactly 1 accepted", async () => {
    const setupClient = await connect();
    const stamp = Date.now();
    const conns: pg.Client[] = [];
    let user = "";
    let customer = "";
    let categoryId = "";
    try {
      await setupClient.query("begin");
      const cat = await setupClient.query(
        "insert into public.categories (name, slug, icon, sort_order) values ($1, $2, 'general', 9000) returning id",
        [`Credit race ${stamp}`, `credit-race-${stamp}`],
      );
      categoryId = cat.rows[0].id;
      const d = await setupClient.query("insert into public.menu_items (category_id, name, price) values ($1, $2, 60) returning id", [
        categoryId,
        `Race meal ${stamp}`,
      ]);
      user = await createUser(setupClient, { email: `credit-race-${stamp}@example.com`, meta: signup("Race Credit") });
      customer = (await setupClient.query("select id from public.customers where user_id = $1", [user])).rows[0].id;
      await setupClient.query("insert into public.credit_accounts (customer_id, credit_limit, status) values ($1, 100, 'active')", [customer]);
      await setupClient.query("commit");

      for (let i = 0; i < 5; i++) conns.push(await connect());
      await Promise.all(
        conns.map(async (conn) => {
          await conn.query("begin");
          await conn.query("set local role authenticated");
          await conn.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
          await conn.query("select set_config('app.now_override', '2026-12-03 11:30:00+08', true)");
        }),
      );
      const lines = JSON.stringify([{ dish_id: d.rows[0].id, quantity: 1 }]);
      const results = await Promise.all(
        conns.map(async (conn) => {
          try {
            const { rows } = await conn.query(PLACE, [lines, "credit", randomUUID()]);
            await conn.query("commit");
            return `ok:${rows[0].total}`;
          } catch (error) {
            await conn.query("rollback");
            return (error as Error).message;
          }
        }),
      );
      expect(results.filter((r) => r.startsWith("ok:"))).toEqual(["ok:60.00"]);
      expect(results.filter((r) => !r.startsWith("ok:"))).toEqual(Array(4).fill("NOT_ENOUGH_CREDIT:40.00"));
      const orders = await setupClient.query("select count(*)::int as n from public.orders where customer_id = $1", [customer]);
      expect(orders.rows[0].n).toBe(1);
    } finally {
      await Promise.all(conns.map((conn) => conn.end()));
      const s = setupClient;
      await s.query("rollback").catch(() => undefined);
      if (customer) {
        await s.query("set session_replication_role = replica");
        await s.query(
          "delete from public.activity_log where actor_id = $1 or entity_id in (select id::text from public.orders where customer_id = $2)",
          [user, customer],
        );
        await s.query("set session_replication_role = origin");
        await s.query("delete from public.orders where customer_id = $1", [customer]);
        await s.query("delete from public.daily_counters where day = '2026-12-03'");
        await s.query("delete from public.credit_accounts where customer_id = $1", [customer]);
        await s.query("delete from public.customers where id = $1", [customer]);
        await s.query("delete from auth.users where id = $1", [user]);
      }
      if (categoryId) {
        await s.query("delete from public.menu_items where category_id = $1", [categoryId]);
        await s.query("delete from public.categories where id = $1", [categoryId]);
      }
      await s.end();
    }
  });
});

// place_order's credit check (§8.1 step 7) ------------------------------------------------------------

describe("place_order with Charge to my account (§5.3, §8.1 step 7)", () => {
  it("refuses a customer without an account, with a suspended account, and an active ₱0 account (NOT_ENOUGH_CREDIT:0.00)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.a);
      expect(await placeError(c, [["Turon", 1]])).toEqual({ code: "22023", message: "CREDIT_NOT_AVAILABLE" });
      await openAccount(c, who, who.a, "0.00");
      await actAs(c, who.a);
      expect(await placeError(c, [["Turon", 1]])).toEqual({ code: "P0001", message: "NOT_ENOUGH_CREDIT:0.00" });
      await openAccount(c, who, who.a, "100.00", "suspended");
      await actAs(c, who.a);
      expect(await placeError(c, [["Turon", 1]])).toEqual({ code: "22023", message: "CREDIT_NOT_AVAILABLE" });
      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.orders")).toBe(0);
    });
  });

  it("accepts an order equal to the available credit, and keeps the earlier refusals first (closed beats credit)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await openAccount(c, who, who.a, "110.00");
      await actAs(c, who.a);
      expect(await place(c, [["Chicken adobo with rice", 1], ["Extra rice", 1], ["Iced tea", 1]], "credit")).toMatchObject({ total: "110.00" });
      expect(await placeError(c, [["Turon", 1]])).toEqual({ code: "P0001", message: "NOT_ENOUGH_CREDIT:0.00" });
      await actAsSuperuser(c);
      await pinNow(c, "2026-12-06 10:00:00+08"); // Sunday: closed
      await actAs(c, who.b);
      expect((await placeError(c, [["Turon", 1]]))?.message).toBe("ORDERING_CLOSED");
    });
  });

  it("a counter order needs no account and leaves the credit figures alone", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await openAccount(c, who, who.a, "100.00");
      await actAs(c, who.a);
      await place(c, [["Turon", 2]]);
      await actAsSuperuser(c);
      expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "0.00", reserved: "0.00", available: "100.00" });
    });
  });
});

// Charging at hand-over ------------------------------------------------------------------------------

describe("Charge to account at hand-over (§5.5, §5.7)", () => {
  it("doesn't count the order being charged against itself (its own total is reserved while in progress)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await openAccount(c, who, who.a, "110.00");
      await actAs(c, who.a);
      const o = await place(c, [["Chicken adobo with rice", 1], ["Extra rice", 1], ["Iced tea", 1]], "credit");
      await actAsSuperuser(c);
      expect(await summaryOf(c, who, who.a)).toMatchObject({ reserved: "110.00", available: "0.00" });
      // the hand-over dialog asks for the available credit without this order
      await actAs(c, who.staff);
      const forOrder = await c.query("select available from public.credit_summary($1, $2)", [await customerId(c, who.a), o.id]);
      expect(forOrder.rows[0].available).toBe("110.00");
      const result = await handOver(c, who.staff, o, "credit");
      expect(result).toMatchObject({ status: "completed", change_due: null });
      expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "110.00", reserved: "0.00", available: "0.00" });
    });
  });

  it("charges a pay-at-the-counter order when the customer has room, and refuses one that doesn't fit (nothing saved)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await openAccount(c, who, who.a, "100.00");
      const fits = await makeOrder(c, who.a, "ready", [["Fried chicken with rice", 1]]); // ₱80
      const tooBig = await makeOrder(c, who.a, "ready", [["Tapsilog", 1]]); // ₱85 > ₱20 left
      await handOver(c, who.staff, fits, "credit");
      await actAs(c, who.staff);
      expect(await sqlError(c, HAND_OVER, [tooBig.id, "ready", "credit", null, null, null, null])).toEqual({ code: "P0001", message: "NOT_ENOUGH_CREDIT:20.00" });
      await actAsSuperuser(c);
      expect((await c.query("select status from public.orders where id = $1", [tooBig.id])).rows[0].status).toBe("ready");
      expect(await count(c, "select 1 from public.payments where order_id = $1", [tooBig.id])).toBe(0);
    });
  });

  it("refuses no account, a settled or cancelled order, a stale status (rolling the charge back), and non-staff callers", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const noAccount = await makeOrder(c, who.b, "ready", [["Turon", 1]]);
      await actAs(c, who.staff);
      expect(await sqlError(c, CHARGE, [noAccount.id, null])).toEqual({ code: "22023", message: "CREDIT_NOT_AVAILABLE" });
      await openAccount(c, who, who.a, "500.00");
      const o = await makeOrder(c, who.a, "processing", [["Turon", 1]]);
      await actAs(c, who.staff);
      // hand over while it is still Preparing: the charge is rolled back with the refused completion
      expect((await sqlError(c, HAND_OVER, [o.id, "ready", "credit", null, null, null, null]))?.message).toBe("STALE_STATUS:processing");
      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.payments where order_id = $1", [o.id])).toBe(0);
      await actAs(c, who.staff);
      await c.query(CHARGE, [o.id, null]); // charged before pickup
      expect((await sqlError(c, CHARGE, [o.id, null]))?.message).toBe("ALREADY_SETTLED");
      expect((await sqlError(c, PAY, [o.id, "cash", "15.00", null, "20.00", null]))?.message).toBe("ALREADY_SETTLED");
      expect((await c.query("select * from public.order_payment_status($1)", [o.id])).rows[0]).toEqual({ status: "charged", method: "credit" });
      const cancelled = await makeOrder(c, who.a, "cancelled", [["Turon", 1]]);
      await actAs(c, who.staff);
      expect((await sqlError(c, CHARGE, [cancelled.id, null]))?.message).toBe("ORDER_CANCELLED");
      expect((await sqlError(c, CHARGE, [randomUUID(), null]))?.message).toBe("ORDER_NOT_FOUND");
      for (const user of [who.a, who.inactive]) {
        await actAs(c, user);
        expect((await sqlError(c, CHARGE, [o.id, null]))?.message).toBe("STAFF_ONLY");
      }
      await actAs(c, null);
      expect((await sqlError(c, CHARGE, [o.id, null]))?.code).toBe("42501");
    });
  });
});

// Credit payments and adjustments --------------------------------------------------------------------

describe("record_credit_payment and admin_credit_adjustment (§5.7)", () => {
  async function withBalance(c: pg.Client, who: Cast, amount: [string, number][]) {
    await openAccount(c, who, who.a, "500.00");
    const o = await makeOrder(c, who.a, "ready", amount);
    await handOver(c, who.staff, o, "credit");
    return customerId(c, who.a);
  }

  it("takes 0 < amount <= balance in a money method (reference unless cash), and refuses the rest", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const customer = await withBalance(c, who, [["Chicken adobo with rice", 2]]); // ₱150
      await actAs(c, who.staff);
      const cases: [unknown[], string][] = [
        [[customer, "150.01", "cash", null, null, null], "CREDIT_PAYMENT_TOO_LARGE:150.00"],
        [[customer, "0", "cash", null, null, null], "INVALID_AMOUNT"],
        [[customer, "-5", "cash", null, null, null], "INVALID_AMOUNT"],
        [[customer, "10.005", "cash", null, null, null], "INVALID_AMOUNT"],
        [[customer, "50", "credit", null, null, null], "INVALID_PAYMENT_METHOD"],
        [[customer, "50", "adjustment", null, null, null], "INVALID_PAYMENT_METHOD"],
        [[customer, "50", "gcash", null, null, null], "REFERENCE_REQUIRED"],
        [[customer, "50", "cash", null, "40", null], "CASH_RECEIVED_TOO_LOW"],
        [[randomUUID(), "50", "cash", null, null, null], "CUSTOMER_NOT_FOUND"],
      ];
      for (const [params, key] of cases) expect((await sqlError(c, CREDIT_PAY, params))?.message, JSON.stringify(params)).toBe(key);
      // the whole balance is fine; then nothing more
      await c.query(CREDIT_PAY, [customer, "150.00", "maya", "MY-1", null, null]);
      expect((await sqlError(c, CREDIT_PAY, [customer, "1", "cash", null, null, null]))?.message).toBe("CREDIT_PAYMENT_TOO_LARGE:0.00");
      // a customer with no account (and so no balance) can't pay anything
      expect((await sqlError(c, CREDIT_PAY, [await customerId(c, who.b), "1", "cash", null, null, null]))?.message).toBe("CREDIT_PAYMENT_TOO_LARGE:0.00");
      await actAsSuperuser(c);
      expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "0.00" });
      const log = await c.query("select actor_id, details from public.activity_log where action = 'payment.record' and details ->> 'kind' = 'credit_payment'");
      expect(log.rows).toEqual([{ actor_id: who.staff, details: { customer_id: customer, kind: "credit_payment", method: "maya", amount: 150 } }]);
    });
  });

  it("adjustments are admin only, need a note, can't be zero and can't take the balance below zero", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const customer = await withBalance(c, who, [["Turon", 2]]); // ₱30
      await actAs(c, who.staff);
      expect(await sqlError(c, ADJUST, [customer, "-10", "rounding"])).toEqual({ code: "42501", message: "ADMIN_ONLY" });
      await actAs(c, who.admin);
      expect((await sqlError(c, ADJUST, [customer, "-10", "  "]))?.message).toBe("ADJUSTMENT_NOTE_REQUIRED");
      expect((await sqlError(c, ADJUST, [customer, "0", "nothing"]))?.message).toBe("INVALID_AMOUNT");
      expect((await sqlError(c, ADJUST, [customer, "-30.01", "write-off"]))?.message).toBe("ADJUSTMENT_TOO_LARGE:30.00");
      expect((await sqlError(c, ADJUST, [await customerId(c, who.b), "5", "test"]))?.message).toBe("NO_CREDIT_ACCOUNT");
      await c.query(ADJUST, [customer, "-30.00", "write-off"]);
      await c.query(ADJUST, [customer, "12.50", "missed charge"]);
      await actAsSuperuser(c);
      expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "12.50" });
    });
  });
});

// admin_set_credit_account ---------------------------------------------------------------------------

describe("admin_set_credit_account (§5.7: the admin sets limit and status)", () => {
  it("creates an account with the default limit from settings, changes it, validates and logs", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const customer = await customerId(c, who.a);
      await c.query("update public.settings set default_credit_limit = 250");
      await actAs(c, who.admin);
      expect((await c.query(SET_ACCOUNT, [customer, null, "active"])).rows[0]).toMatchObject({ credit_limit: "250.00", status: "active", updated_by: who.admin });
      expect((await c.query(SET_ACCOUNT, [customer, null, "suspended"])).rows[0]).toMatchObject({ credit_limit: "250.00", status: "suspended" });
      expect((await c.query(SET_ACCOUNT, [customer, "600", "active"])).rows[0]).toMatchObject({ credit_limit: "600.00", status: "active" });
      for (const [limit, status, key] of [
        ["-1", "active", "INVALID_CREDIT_LIMIT"],
        ["100000", "active", "INVALID_CREDIT_LIMIT"],
        ["10.555", "active", "INVALID_CREDIT_LIMIT"],
        ["100", "closed", "INVALID_CREDIT_STATUS"],
        ["100", null, "INVALID_CREDIT_STATUS"],
      ]) {
        expect((await sqlError(c, SET_ACCOUNT, [customer, limit, status]))?.message, `${limit} ${status}`).toBe(key);
      }
      expect((await sqlError(c, SET_ACCOUNT, [randomUUID(), "100", "active"]))?.message).toBe("CUSTOMER_NOT_FOUND");
      await actAsSuperuser(c);
      const log = await c.query("select details from public.activity_log where action = 'credit.account' order by id");
      expect(log.rows.map((r) => r.details)).toEqual([
        { from: null, to: { limit: 250, status: "active" } },
        { from: { limit: 250, status: "active" }, to: { limit: 250, status: "suspended" } },
        { from: { limit: 250, status: "suspended" }, to: { limit: 600, status: "active" } },
      ]);
    });
  });

  it("is admin only: staff, customers and deactivated staff are refused; anonymous can't call it", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const customer = await customerId(c, who.a);
      for (const user of [who.staff, who.a, who.inactive]) {
        await actAs(c, user);
        expect(await sqlError(c, SET_ACCOUNT, [customer, "500", "active"])).toEqual({ code: "42501", message: "ADMIN_ONLY" });
        expect(await sqlError(c, "select public.admin_anonymize_customer($1)", [customer])).toEqual({ code: "42501", message: "ADMIN_ONLY" });
        expect((await sqlError(c, ADJUST, [customer, "5", "x"]))?.message).toBe("ADMIN_ONLY");
      }
      await actAs(c, null);
      expect((await sqlError(c, SET_ACCOUNT, [customer, "500", "active"]))?.code).toBe("42501");
      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.credit_accounts")).toBe(0);
    });
  });
});

// Voids ------------------------------------------------------------------------------------------------

describe("void_payment (§5.7): staff void their own entries the same day, admins any; once; with a reason", () => {
  async function paidOrder(c: pg.Client, who: Cast, staff: string) {
    const o = await makeOrder(c, who.b, "ready", [["Turon", 1]]);
    await actAs(c, staff);
    const p = (await c.query(PAY, [o.id, "cash", "15.00", null, "20.00", null])).rows[0];
    await actAsSuperuser(c);
    return { order: o, payment: p };
  }

  it("lets staff void their own entry the same day; the order is Unpaid again and keeps its status", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const { order, payment } = await paidOrder(c, who, who.staff);
      await handOver(c, who.staff, order, null);
      const before = (await c.query("select updated_at from public.orders where id = $1", [order.id])).rows[0].updated_at;
      await actAs(c, who.staff);
      expect((await sqlError(c, VOID, [payment.id, "  "]))?.message).toBe("VOID_REASON_REQUIRED");
      expect((await sqlError(c, VOID, [payment.id, "x".repeat(201)]))?.message).toBe("VOID_REASON_TOO_LONG");
      const voided = (await c.query(VOID, [payment.id, "Counted twice"])).rows[0];
      expect(voided).toMatchObject({ voided_by: who.staff, void_reason: "Counted twice", amount: "15.00" });
      expect(voided.voided_at.toISOString()).toBe("2026-12-01T03:30:00.000Z");
      expect((await sqlError(c, VOID, [payment.id, "again"]))?.message).toBe("ALREADY_VOIDED");
      await actAsSuperuser(c);
      const o = (await c.query("select status, updated_at from public.orders where id = $1", [order.id])).rows[0];
      expect(o.status).toBe("completed");
      expect(o.updated_at.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect((await c.query("select * from public.order_payment_status($1)", [order.id])).rows[0]).toEqual({ status: "unpaid", method: null });
      const log = await c.query("select actor_id, details from public.activity_log where action = 'payment.void'");
      expect(log.rows).toEqual([{ actor_id: who.staff, details: { order_id: order.id, kind: "order_payment", method: "cash", amount: 15 } }]);
      // collect it again (D-69)
      await actAs(c, who.staff);
      await c.query(PAY, [order.id, "gcash", "15.00", "GC-42", null, null]);
      expect((await c.query("select * from public.order_payment_status($1)", [order.id])).rows[0]).toEqual({ status: "paid", method: "gcash" });
    });
  });

  it("refuses another staff member's entry and the staff member's own entry from yesterday; admins void any", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const mine = await paidOrder(c, who, who.staff);
      const theirs = await paidOrder(c, who, who.staff2);
      await actAs(c, who.staff);
      expect(await sqlError(c, VOID, [theirs.payment.id, "mistake"])).toEqual({ code: "42501", message: "VOID_NOT_YOURS" });
      await actAsSuperuser(c);
      await pinNow(c, TOMORROW);
      await actAs(c, who.staff);
      expect(await sqlError(c, VOID, [mine.payment.id, "mistake"])).toEqual({ code: "P0001", message: "VOID_TOO_LATE" });
      await actAs(c, who.admin);
      await c.query(VOID, [mine.payment.id, "Owner: wrong order"]);
      await c.query(VOID, [theirs.payment.id, "Owner: duplicate"]);
      await actAsSuperuser(c);
      expect(await count(c, "select 1 from public.payments where voided_at is not null")).toBe(2);
    });
  });

  it("is staff only, and refuses an entry that doesn't exist", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const { payment } = await paidOrder(c, who, who.staff);
      for (const user of [who.b, who.a, who.inactive]) {
        await actAs(c, user);
        expect((await sqlError(c, VOID, [payment.id, "mine"]))?.message).toBe("STAFF_ONLY");
      }
      await actAs(c, null);
      expect((await sqlError(c, VOID, [payment.id, "mine"]))?.code).toBe("42501");
      await actAs(c, who.admin);
      expect(await sqlError(c, VOID, [randomUUID(), "gone"])).toEqual({ code: "P0002", message: "PAYMENT_NOT_FOUND" });
    });
  });

  it("leaves voided entries out of every total (day totals, balance) but lists them with the reason; can_void per caller", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await openAccount(c, who, who.a, "500.00");
      const o = await makeOrder(c, who.a, "ready", [["Chicken adobo with rice", 2]]); // ₱150
      await handOver(c, who.staff, o, "credit");
      const customer = await customerId(c, who.a);
      await actAs(c, who.staff);
      await actAsSuperuser(c);
      await pinNow(c, "2026-12-01 11:40:00+08");
      await actAs(c, who.staff);
      const p1 = (await c.query(CREDIT_PAY, [customer, "100.00", "cash", null, null, null])).rows[0];
      await actAsSuperuser(c);
      await pinNow(c, "2026-12-01 11:50:00+08");
      await actAs(c, who.staff);
      await c.query(CREDIT_PAY, [customer, "20.00", "gcash", "GC-9", null, null]);
      await c.query(VOID, [p1.id, "Wrong customer"]);
      await actAsSuperuser(c);
      expect(await summaryOf(c, who, who.a)).toMatchObject({ balance: "130.00" });
      await actAs(c, who.staff);
      const totals = await c.query("select kind, method, entries, total from public.staff_payment_totals($1)", [TODAY]);
      expect(totals.rows).toEqual([
        { kind: "credit_charge", method: "credit", entries: 1, total: "150.00" },
        { kind: "credit_payment", method: "gcash", entries: 1, total: "20.00" },
      ]);
      const entries = await c.query(
        "select kind, method, amount, void_reason, customer_name, order_code, can_void from public.staff_payment_entries($1)",
        [TODAY],
      );
      expect(entries.rows).toEqual([
        { kind: "credit_charge", method: "credit", amount: "150.00", void_reason: null, customer_name: "Franco Villanueva", order_code: o.code, can_void: true },
        { kind: "credit_payment", method: "cash", amount: "100.00", void_reason: "Wrong customer", customer_name: "Franco Villanueva", order_code: null, can_void: false },
        { kind: "credit_payment", method: "gcash", amount: "20.00", void_reason: null, customer_name: "Franco Villanueva", order_code: null, can_void: true },
      ]);
      await actAs(c, who.staff2); // not theirs
      expect((await c.query("select bool_or(can_void) as any from public.staff_payment_entries($1)", [TODAY])).rows[0].any).toBe(false);
      await actAs(c, who.admin);
      expect((await c.query("select array_agg(can_void order by recorded_at) as v from public.staff_payment_entries($1)", [TODAY])).rows[0].v).toEqual([true, false, true]);
      // another day has nothing
      expect(await count(c, "select * from public.staff_payment_entries('2026-11-30')")).toBe(0);
      // the customer's history lists the voided entry too, without staff names
      await actAs(c, who.a);
      const history = await c.query("select kind, amount, void_reason, recorded_by_name from public.credit_history(null) order by recorded_at");
      expect(history.rows).toEqual([
        { kind: "credit_charge", amount: "150.00", void_reason: null, recorded_by_name: null },
        { kind: "credit_payment", amount: "100.00", void_reason: "Wrong customer", recorded_by_name: null },
        { kind: "credit_payment", amount: "20.00", void_reason: null, recorded_by_name: null },
      ]);
      // voids notify no one (D-70): one charge and two payments only
      expect((await notes(c, who.a, CREDIT_KINDS)).map((n) => n.kind).sort()).toEqual(["credit_charged", "credit_payment", "credit_payment"]);
      for (const user of [who.a, null]) {
        await actAs(c, user);
        expect((await sqlError(c, "select * from public.staff_payment_entries(null)"))?.code).toBe("42501");
        expect((await sqlError(c, "select * from public.staff_payment_totals(null)"))?.code).toBe("42501");
      }
    });
  });
});

// Reads and RLS -------------------------------------------------------------------------------------------

describe("credit_summary, credit_history and RLS on credit_accounts (§9 rule 1)", () => {
  it("customers read only their own account and figures; staff read anyone's; the numbers are the same for both", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await openAccount(c, who, who.a, "300.00");
      const o = await makeOrder(c, who.a, "ready", [["Turon", 2]]);
      await handOver(c, who.staff, o, "credit");
      const a = await customerId(c, who.a);
      const b = await customerId(c, who.b);

      await actAs(c, who.a);
      const own = (await c.query(SUMMARY, [null])).rows[0];
      expect(own).toEqual({ customer_id: a, has_account: true, credit_limit: "300.00", status: "active", balance: "30.00", reserved: "0.00", available: "270.00" });
      expect((await c.query(SUMMARY, [a])).rows[0]).toEqual(own);
      expect(await sqlError(c, SUMMARY, [b])).toEqual({ code: "42501", message: "NOT_YOUR_ACCOUNT" });
      expect(await sqlError(c, "select * from public.credit_history($1)", [b])).toEqual({ code: "42501", message: "NOT_YOUR_ACCOUNT" });
      expect((await c.query("select customer_id from public.credit_accounts")).rows).toEqual([{ customer_id: a }]);

      await actAs(c, who.b);
      expect((await c.query(SUMMARY, [null])).rows[0]).toMatchObject({ has_account: false, credit_limit: "0.00", status: null, available: "0.00" });
      expect(await count(c, "select 1 from public.credit_accounts")).toBe(0);

      await actAs(c, who.staff);
      expect((await c.query(SUMMARY, [a])).rows[0]).toEqual(own);
      expect(await count(c, "select 1 from public.credit_accounts")).toBe(1);
      expect((await c.query("select recorded_by_name from public.credit_history($1)", [a])).rows).toEqual([{ recorded_by_name: "Kent Cruz" }]);
      expect(await count(c, "select * from public.credit_summary($1)", [randomUUID()])).toBe(0);

      await actAs(c, null);
      expect((await sqlError(c, SUMMARY, [a]))?.code).toBe("42501");
      expect((await sqlError(c, "select * from public.credit_accounts"))?.code).toBe("42501");
    });
  });

  it("nobody writes credit_accounts directly, even with a widened grant and policy (the trigger)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await openAccount(c, who, who.a, "100.00");
      const a = await customerId(c, who.a);
      const b = await customerId(c, who.b);
      for (const user of [who.a, who.staff, who.admin]) {
        await actAs(c, user);
        expect((await sqlError(c, "update public.credit_accounts set credit_limit = 9999 where customer_id = $1", [a]))?.code).toBe("42501");
        expect((await sqlError(c, "insert into public.credit_accounts (customer_id, credit_limit) values ($1, 9999)", [b]))?.code).toBe("42501");
        expect((await sqlError(c, "delete from public.credit_accounts where customer_id = $1", [a]))?.code).toBe("42501");
      }
      await actAsSuperuser(c);
      await c.query("grant insert, update, delete on public.credit_accounts to authenticated");
      await c.query("create policy wide_open on public.credit_accounts for all to authenticated using (true) with check (true)");
      await actAs(c, who.a);
      expect(await sqlError(c, "update public.credit_accounts set credit_limit = 9999 where customer_id = $1", [a])).toMatchObject({ code: "42501", message: "PROTECTED_COLUMN" });
      await actAsSuperuser(c);
      expect((await c.query("select credit_limit from public.credit_accounts")).rows).toEqual([{ credit_limit: "100.00" }]);
    });

  });
});

// Anonymizing a customer (§5.1) -----------------------------------------------------------------------------

describe("admin_anonymize_customer (§5.1 deletion request)", () => {
  it("is refused while the balance isn't zero, while an order is in progress, and for staff accounts", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await openAccount(c, who, who.a, "100.00");
      const charged = await makeOrder(c, who.a, "ready", [["Turon", 2]]);
      await handOver(c, who.staff, charged, "credit");
      const a = await customerId(c, who.a);
      const ANON = "select public.admin_anonymize_customer($1)";
      await actAs(c, who.admin);
      expect(await sqlError(c, ANON, [a])).toEqual({ code: "P0001", message: "CREDIT_BALANCE_NOT_ZERO:30.00" });
      await c.query(CREDIT_PAY, [a, "30.00", "cash", null, null, null]);
      await actAs(c, who.a);
      await place(c, [["Turon", 1]]);
      await actAs(c, who.admin);
      expect(await sqlError(c, ANON, [a])).toEqual({ code: "P0001", message: "CUSTOMER_HAS_ORDERS" });
      expect(await sqlError(c, ANON, [await customerId(c, who.staff)])).toEqual({ code: "P0001", message: "CUSTOMER_IS_STAFF" });
      expect(await sqlError(c, ANON, [randomUUID()])).toEqual({ code: "P0002", message: "CUSTOMER_NOT_FOUND" });
    });
  });

  it("clears the personal details, deactivates the sign-in and keeps orders, payments, amounts and dates", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await openAccount(c, who, who.a, "100.00");
      const charged = await makeOrder(c, who.a, "ready", [["Turon", 2]]);
      await handOver(c, who.staff, charged, "credit");
      const a = await customerId(c, who.a);
      await c.query("update public.customers set mobile = '09170000099' where id = $1", [a]);
      await actAs(c, who.staff);
      await c.query("select public.staff_set_customer_note($1, 'Prefers GCash')", [a]);
      await c.query(CREDIT_PAY, [a, "30.00", "gcash", "GC-1", null, null]);
      await actAs(c, who.admin);
      await c.query("select public.admin_anonymize_customer($1)", [a]);
      expect(await sqlError(c, "select public.admin_anonymize_customer($1)", [a])).toEqual({ code: "P0001", message: "ALREADY_ANONYMIZED" });
      expect((await sqlError(c, SET_ACCOUNT, [a, "100", "active"]))?.message).toBe("CUSTOMER_ANONYMIZED");
      const detail = (await c.query("select full_name, email, mobile, student_no, note, account_active, anonymized_at from public.staff_customer_detail($1)", [a])).rows[0];
      expect(detail).toMatchObject({ full_name: "Deleted customer", email: null, mobile: null, student_no: null, note: null, account_active: false });
      expect(detail.anonymized_at).not.toBeNull();
      await actAsSuperuser(c);
      expect((await c.query("select full_name, is_active from public.profiles where id = $1", [who.a])).rows[0]).toEqual({ full_name: "Deleted customer", is_active: false });
      expect((await c.query("select status from public.credit_accounts where customer_id = $1", [a])).rows[0].status).toBe("suspended");
      expect(await count(c, "select 1 from public.orders where customer_id = $1 and total = 30.00", [a])).toBe(1);
      expect(await count(c, "select 1 from public.payments where customer_id = $1", [a])).toBe(2);
      expect((await c.query("select action, details from public.activity_log where action = 'customer.anonymize'")).rows).toEqual([
        { action: "customer.anonymize", details: { had_sign_in: true } },
      ]);
      // the old sign-in can't order any more
      await c.query("update public.profiles set is_active = true where id = $1", [who.a]); // even if reactivated by mistake
      await actAs(c, who.a);
      expect((await placeError(c, [["Turon", 1]], "counter"))?.message).toBe("NOT_A_CUSTOMER");
    });
  });
});

// Seed ---------------------------------------------------------------------------------------------------

describe("seed: 3 demo credit accounts consistent with today's orders, safe to run twice", () => {
  it("has one active account with a balance, one active at zero, one suspended, a credit payment and a voided entry", async () => {
    await withRollback(client, async (c) => {
      await pinNow(c, NOW);
      await c.query(SEED_SQL);
      await c.query(SEED_SQL);
      const { rows } = await c.query(
        `select c.full_name, a.credit_limit, a.status, a.is_demo, f.balance, f.reserved,
                public.credit_available(a.credit_limit, a.status, f.balance, f.reserved) as available
           from public.credit_accounts a
           join public.customers c on c.id = a.customer_id
           cross join lateral public.credit_figures(a.customer_id) f
          order by c.full_name`,
      );
      expect(rows).toEqual([
        { full_name: "Franco Villanueva", credit_limit: "500.00", status: "active", is_demo: true, balance: "50.00", reserved: "95.00", available: "355.00" },
        { full_name: "Jun Dela Cruz", credit_limit: "300.00", status: "active", is_demo: true, balance: "0.00", reserved: "0.00", available: "300.00" },
        { full_name: "Kaye Aquino", credit_limit: "200.00", status: "suspended", is_demo: true, balance: "65.00", reserved: "0.00", available: "0.00" },
      ]);
      const charges = await c.query(
        `select o.pickup_no, o.payment_preference, p.amount = o.total as equal
           from public.payments p join public.orders o on o.id = p.order_id
          where p.kind = 'credit_charge' order by o.pickup_no`,
      );
      expect(charges.rows).toEqual([
        { pickup_no: 2, payment_preference: "credit", equal: true },
        { pickup_no: 4, payment_preference: "credit", equal: true },
      ]);
      const voided = await c.query("select kind, method, void_reason, is_demo from public.payments where voided_at is not null");
      expect(voided.rows).toEqual([{ kind: "order_payment", method: "gcash", void_reason: "Wrong reference number", is_demo: true }]);
      expect(await count(c, "select 1 from public.payments where kind = 'credit_payment'")).toBe(1);
      // everything is dated today (Manila)
      expect(await count(c, "select 1 from public.payments where (recorded_at at time zone 'Asia/Manila')::date <> $1::date", [TODAY])).toBe(0);
    });
  });
});
