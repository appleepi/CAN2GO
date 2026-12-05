/**
 * Phase 6 database tests: the dashboard and the five reports.
 * FR-06, US-06, SN-04, NFR-02; plan §5.8 (the definitions), §9, §13 Phase 6.
 *
 * Two kinds of data:
 *   - FIXTURE orders and ledger entries written by hand below, on pinned days
 *     (Mon 30 Nov – Sat 5 Dec 2026, "now" = Fri 4 Dec 2026, 4:00 PM Manila),
 *     with every expected figure computed by hand in the comments;
 *   - the SEED (supabase/seed.sql with its 14 days of history), where every
 *     report total is compared with a direct SQL sum written here.
 * Every test runs in one transaction that is rolled back.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, actAsSuperuser, connect, createUser, sqlError, withRollback, type SignupMeta } from "./helpers";

const SEED_SQL = readFileSync(path.join(__dirname, "../../supabase/seed.sql"), "utf8");
const DEMO_ORDERS_MARKER = "-- ==== DEMO CUSTOMERS AND ORDERS (Phase 3) ====";
const HISTORY_MARKER = "-- ==== DEMO HISTORY (Phase 6) ====";
const MENU_SEED_SQL = SEED_SQL.split(DEMO_ORDERS_MARKER)[0];

const NOW = "2026-12-04 16:00:00+08"; // Friday
const D1 = "2026-12-01"; // Tue
const D2 = "2026-12-02"; // Wed
const D3 = "2026-12-04"; // Fri (today)
const BEFORE = "2026-11-28"; // Sat, outside the range
const FROM = "2026-11-30"; // Mon
const TO = "2026-12-05"; // Sat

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

type Cast = { admin: string; staff: string; inactive: string; a: string; b: string; c: string };

async function cast(c: pg.Client): Promise<Cast> {
  return {
    admin: await createUser(c, { email: "owner@example.com", meta: signup("Demo Owner"), role: "admin" }),
    staff: await createUser(c, { email: "crew@example.com", meta: signup("Kent Cruz"), role: "staff" }),
    inactive: await createUser(c, { email: "gone@example.com", meta: signup("Old Crew"), role: "staff", isActive: false }),
    a: await createUser(c, { email: "ana@example.com", meta: signup("Ana Reyes") }),
    b: await createUser(c, { email: "ben@example.com", meta: signup("Ben Tan") }),
    c: await createUser(c, { email: "carla@example.com", meta: signup("Carla Santos") }),
  };
}

async function pinNow(c: pg.Client, at: string) {
  await c.query("select set_config('app.now_override', $1, true)", [at]);
}

async function customerId(c: pg.Client, userId: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>("select id from public.customers where user_id = $1", [userId]);
  return rows[0].id;
}

/** A Manila time on a day: at(D1, "10:00") -> "2026-12-01 10:00:00+08". */
const at = (day: string, hhmm: string) => `${day} ${hhmm}:00+08`;
const plus = (time: string, minutes: number) => new Date(Date.parse(time.replace(" ", "T").replace("+08", "+08:00")) + minutes * 60_000).toISOString();

type Spec = {
  customer: string;
  day: string;
  placed: string; // "HH:MM"
  items: [string, number][];
  status: "pending" | "processing" | "ready" | "completed" | "cancelled";
  /** minutes placed -> ready (null: never ready) */
  prep?: number | null;
  /** minutes ready -> picked up (completed only) */
  wait?: number;
  /** "later today": pickup time this many minutes after placing */
  laterIn?: number;
  reason?: string;
  pref?: "counter" | "credit";
};

/** An order written directly as the superuser, as the seed does (real dishes and prices). */
async function order(c: pg.Client, s: Spec): Promise<{ id: string; total: string; completedAt: string | null }> {
  await actAsSuperuser(c);
  const placed = at(s.day, s.placed);
  const accepted = s.status === "pending" || (s.status === "cancelled" && s.prep == null && s.reason !== "sold_out") ? null : plus(placed, 1);
  const ready = s.prep == null ? null : plus(placed, s.prep);
  const completed = s.status === "completed" && ready ? new Date(Date.parse(ready) + (s.wait ?? 0) * 60_000).toISOString() : null;
  const cancelled = s.status === "cancelled" ? plus(placed, (s.prep ?? 2) + 5) : null;
  const { rows } = await c.query<{ id: string; total: string }>(
    `with n as (
       insert into public.daily_counters as d (day, last_pickup_no) values ($2, 1)
       on conflict (day) do update set last_pickup_no = d.last_pickup_no + 1
       returning last_pickup_no
     )
     insert into public.orders (code, order_day, pickup_no, customer_id, status, total, client_request_id, payment_preference,
                                pickup_at, placed_at, accepted_at, ready_at, completed_at, cancelled_at, cancel_reason)
     select public.new_order_code(), $2, n.last_pickup_no, $1, $3::public.order_status,
            (select sum(m.price * q.n::integer) from jsonb_each_text($4::jsonb) q(name, n) join public.menu_items m on m.name = q.name),
            gen_random_uuid(), $5::public.payment_preference,
            $6::timestamptz, $7::timestamptz, $8::timestamptz, $9::timestamptz, $10::timestamptz, $11::timestamptz, $12::public.cancel_reason
     from n
     returning id, total`,
    [
      await customerId(c, s.customer),
      s.day,
      s.status,
      JSON.stringify(Object.fromEntries(s.items)),
      s.pref ?? "counter",
      s.laterIn ? plus(placed, s.laterIn) : null,
      placed,
      accepted,
      ready,
      completed,
      cancelled,
      s.reason ?? null,
    ],
  );
  for (const [name, qty] of s.items) {
    await c.query(
      `insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity)
       select $1, id, name, price, $3 from public.menu_items where name = $2`,
      [rows[0].id, name, qty],
    );
  }
  return { ...rows[0], completedAt: completed };
}

type Entry = {
  customer: string;
  order?: string | null;
  kind: "order_payment" | "credit_charge" | "credit_payment" | "credit_adjustment";
  method: string;
  amount: string;
  at: string;
  cashReceived?: string;
  voided?: string;
  note?: string;
};

/** A ledger entry written directly as the superuser (the payments guard lets inserts through). */
async function entry(c: pg.Client, e: Entry) {
  await actAsSuperuser(c);
  await c.query(
    `insert into public.payments (order_id, customer_id, kind, method, reference_no, amount, cash_received, recorded_at,
                                  voided_at, void_reason, note)
     values ($1, $2, $3::public.payment_kind, $4::public.payment_method,
             case when $4 in ('cash', 'credit', 'adjustment') then null else 'REF-' || substr(md5(random()::text), 1, 8) end,
             $5, $6, $7, $8, case when $8::timestamptz is not null then 'Wrong reference number' end, $9)`,
    [e.order ?? null, await customerId(c, e.customer), e.kind, e.method, e.amount, e.cashReceived ?? null, e.at, e.voided ?? null, e.note ?? null],
  );
}

/**
 * The fixture (hand-computed figures in the tests below). Customers: A pays
 * at the counter; B (limit ₱300) and C (limit ₱100) have credit accounts.
 *
 *  #   day  status      placed→ready  ready→picked up  total  settlement
 *  1   D1   completed   4             1                110    cash (₱200 received)
 *  2   D1   completed   6             2                 50    GCash
 *  3   D1   completed   8             3                 85    Maya (a GCash entry voided first)
 *  4   D1   completed   10            5                 80    charged to B
 *  5   D2   completed   12            9                 90    bank
 *  6   D2   completed   14            4                 55    other
 *  7   D2   cancelled   16 (Not picked up)              30    -
 *  8   D3   completed   18            7                150    cash (₱200 received)
 *  9   D3   completed   20            6                 20    cash
 *  10  D3   ready       30            -                 30    -
 *  11  D3   completed   (later today) 8                 15    cash
 *  12  D2   cancelled   (Customer asked, while Placed)  30    -
 *  13  D2   cancelled   (Sold out, while Preparing)     95    -
 *  14  D3   pending                                     15    -
 *  15  D3   completed   (later today) 10                60    GCash, voided: unpaid
 *  17  28 Nov (outside) completed, charged to C         40
 *  18  D2   completed   (later today) 11                30    charged to C
 *  16  28 Nov (outside) completed, cash                 55
 * Credit payments: B ₱50 cash on D2 (₱100 received); C ₱40 cash on D3.
 * Admin adjustment for B: −₱10 on D3. A voided GCash entry on #3 and on #15.
 */
async function fixture(c: pg.Client): Promise<Cast> {
  await c.query(MENU_SEED_SQL);
  await pinNow(c, NOW);
  const who = await cast(c);
  await actAs(c, who.admin);
  await c.query("select * from public.admin_set_credit_account($1, 300, 'active')", [await customerId(c, who.b)]);
  await c.query("select * from public.admin_set_credit_account($1, 100, 'active')", [await customerId(c, who.c)]);
  await actAsSuperuser(c);
  const A = who.a;

  const o1 = await order(c, { customer: A, day: D1, placed: "10:00", items: [["Chicken adobo with rice", 1], ["Extra rice", 1], ["Iced tea", 1]], status: "completed", prep: 4, wait: 1 });
  const o2 = await order(c, { customer: A, day: D1, placed: "10:20", items: [["Turon", 2], ["Bottled water", 1]], status: "completed", prep: 6, wait: 2 });
  const o3 = await order(c, { customer: A, day: D1, placed: "11:05", items: [["Tapsilog", 1]], status: "completed", prep: 8, wait: 3 });
  const o4 = await order(c, { customer: who.b, day: D1, placed: "11:40", items: [["Fried chicken with rice", 1]], status: "completed", prep: 10, wait: 5, pref: "credit" });
  const o5 = await order(c, { customer: A, day: D2, placed: "09:10", items: [["Pancit canton", 2]], status: "completed", prep: 12, wait: 9 });
  const o6 = await order(c, { customer: A, day: D2, placed: "09:30", items: [["Halo-halo", 1]], status: "completed", prep: 14, wait: 4 });
  await order(c, { customer: A, day: D2, placed: "11:15", items: [["Lumpiang shanghai", 1]], status: "cancelled", prep: 16, reason: "not_picked_up" });
  const o8 = await order(c, { customer: A, day: D3, placed: "07:30", items: [["Chicken adobo with rice", 2]], status: "completed", prep: 18, wait: 7 });
  const o9 = await order(c, { customer: A, day: D3, placed: "12:05", items: [["Iced tea", 1]], status: "completed", prep: 20, wait: 6 });
  await order(c, { customer: A, day: D3, placed: "12:40", items: [["Siopao", 1]], status: "ready", prep: 30 });
  const o11 = await order(c, { customer: A, day: D3, placed: "09:00", items: [["Turon", 1]], status: "completed", prep: 60, wait: 8, laterIn: 60 });
  await order(c, { customer: A, day: D2, placed: "12:10", items: [["Leche flan", 1]], status: "cancelled", reason: "customer_request" });
  await order(c, { customer: A, day: D2, placed: "12:20", items: [["Beef caldereta with rice", 1]], status: "cancelled", reason: "sold_out" });
  await order(c, { customer: A, day: D3, placed: "15:50", items: [["Banana cue", 1]], status: "pending" });
  const o15 = await order(c, { customer: A, day: D3, placed: "08:00", items: [["Hotsilog", 1]], status: "completed", prep: 40, wait: 10, laterIn: 45 });
  const o16 = await order(c, { customer: A, day: BEFORE, placed: "10:00", items: [["Halo-halo", 1]], status: "completed", prep: 5, wait: 1 });
  const o17 = await order(c, { customer: who.c, day: BEFORE, placed: "11:00", items: [["Kwek-kwek", 2]], status: "completed", prep: 5, wait: 1, pref: "credit" });
  const o18 = await order(c, { customer: who.c, day: D2, placed: "10:00", items: [["Siopao", 1]], status: "completed", prep: 50, wait: 11, laterIn: 60, pref: "credit" });

  const paid = (o: { completedAt: string | null }) => o.completedAt as string;
  await entry(c, { customer: A, order: o1.id, kind: "order_payment", method: "cash", amount: "110.00", cashReceived: "200.00", at: paid(o1) });
  await entry(c, { customer: A, order: o2.id, kind: "order_payment", method: "gcash", amount: "50.00", at: paid(o2) });
  await entry(c, { customer: A, order: o3.id, kind: "order_payment", method: "gcash", amount: "85.00", at: plus(at(D1, "11:12"), 0), voided: at(D1, "11:15") });
  await entry(c, { customer: A, order: o3.id, kind: "order_payment", method: "maya", amount: "85.00", at: paid(o3) });
  await entry(c, { customer: who.b, order: o4.id, kind: "credit_charge", method: "credit", amount: "80.00", at: paid(o4) });
  await entry(c, { customer: A, order: o5.id, kind: "order_payment", method: "bank", amount: "90.00", at: paid(o5) });
  await entry(c, { customer: A, order: o6.id, kind: "order_payment", method: "other", amount: "55.00", at: paid(o6) });
  await entry(c, { customer: A, order: o8.id, kind: "order_payment", method: "cash", amount: "150.00", cashReceived: "200.00", at: paid(o8) });
  await entry(c, { customer: A, order: o9.id, kind: "order_payment", method: "cash", amount: "20.00", at: paid(o9) });
  await entry(c, { customer: A, order: o11.id, kind: "order_payment", method: "cash", amount: "15.00", at: paid(o11) });
  await entry(c, { customer: A, order: o15.id, kind: "order_payment", method: "gcash", amount: "60.00", at: paid(o15), voided: at(D3, "09:30") });
  await entry(c, { customer: A, order: o16.id, kind: "order_payment", method: "cash", amount: "55.00", at: paid(o16) });
  await entry(c, { customer: who.c, order: o17.id, kind: "credit_charge", method: "credit", amount: "40.00", at: paid(o17) });
  await entry(c, { customer: who.c, order: o18.id, kind: "credit_charge", method: "credit", amount: "30.00", at: paid(o18) });
  await entry(c, { customer: who.b, kind: "credit_payment", method: "cash", amount: "50.00", cashReceived: "100.00", at: at(D2, "15:00") });
  await entry(c, { customer: who.c, kind: "credit_payment", method: "cash", amount: "40.00", at: at(D3, "13:00") });
  await entry(c, { customer: who.b, kind: "credit_adjustment", method: "adjustment", amount: "-10.00", at: at(D3, "14:00"), note: "Rounding" });
  return who;
}

/** Runs a report as `userId` and returns its JSON. */
async function run<T = Record<string, unknown>>(c: pg.Client, userId: string, sql: string, params: unknown[] = []): Promise<T> {
  await actAs(c, userId);
  const { rows } = await c.query<{ r: T }>(`select ${sql} as r`, params);
  await actAsSuperuser(c);
  return rows[0].r;
}

const SALES = "public.report_sales($1::date, $2::date)";
const TOP = "public.report_top_dishes($1::date, $2::date)";
const ORDERS = "public.report_orders($1::date, $2::date)";
const PAYMENTS = "public.report_payments($1::date, $2::date)";
const CREDIT = "public.report_credit()";
const DASHBOARD = "public.staff_dashboard()";

type Json = Record<string, unknown>;

// Structure and access -------------------------------------------------------------------------

describe("access: staff and admin only (US-06, NFR-02)", () => {
  const CALLS: [string, string, unknown[]][] = [
    ["report_sales", SALES, [FROM, TO]],
    ["report_top_dishes", TOP, [FROM, TO]],
    ["report_orders", ORDERS, [FROM, TO]],
    ["report_payments", PAYMENTS, [FROM, TO]],
    ["report_credit", CREDIT, []],
    ["staff_dashboard", DASHBOARD, []],
  ];

  it.each(CALLS)("%s: anonymous has no execute privilege, customers and inactive staff get STAFF_ONLY, staff and admin get a report", async (_name, sql, params) => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      await actAs(c, null);
      expect((await sqlError(c, `select ${sql}`, params))?.code).toBe("42501");
      for (const refused of [who.a, who.inactive]) {
        await actAs(c, refused);
        expect(await sqlError(c, `select ${sql}`, params)).toEqual({ code: "42501", message: "STAFF_ONLY" });
      }
      for (const allowed of [who.staff, who.admin]) {
        const r = await run<Json>(c, allowed, sql, params);
        expect(typeof r).toBe("object");
      }
    });
  });

  it("the internal helpers can't be called through the API", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      await actAs(c, who.staff);
      for (const sql of [
        "select public.report_check('2026-12-01', '2026-12-02')",
        "select public.log_report_run('sales', null, null)",
        "select * from public.credit_balances()",
        "select public.minutes_1(60)",
      ]) {
        expect((await sqlError(c, sql))?.code, sql).toBe("42501");
      }
    });
  });

  it("every report and the dashboard are SECURITY DEFINER with an empty search_path", async () => {
    const { rows } = await client.query(
      `select p.proname, p.prosecdef, p.proconfig
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('staff_dashboard', 'report_sales', 'report_top_dishes', 'report_orders', 'report_payments', 'report_credit')
        order by p.proname`,
    );
    expect(rows).toHaveLength(6);
    for (const r of rows) expect(r, r.proname).toMatchObject({ prosecdef: true, proconfig: ['search_path=""'] });
  });
});

describe("date ranges: Manila days, both ends included, at most 366 days", () => {
  it.each([
    ["from after to", "2026-12-05", "2026-12-01", "INVALID_RANGE"],
    ["no from", null, "2026-12-01", "INVALID_RANGE"],
    ["no to", "2026-12-01", null, "INVALID_RANGE"],
    ["367 days", "2026-01-01", "2027-01-02", "RANGE_TOO_LONG"],
  ])("%s is refused with a stable key", async (_case, from, to, key) => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      await actAs(c, who.staff);
      for (const sql of [SALES, TOP, ORDERS, PAYMENTS]) {
        expect(await sqlError(c, `select ${sql}`, [from, to]), sql).toEqual({ code: "22023", message: key });
      }
    });
  });

  it("366 days (a leap year) and a single day are accepted", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      const year = await run<Json>(c, who.staff, SALES, ["2028-01-01", "2028-12-31"]);
      expect(year.from).toBe("2028-01-01");
      const day = await run<{ totals: Json }>(c, who.staff, SALES, [D1, D1]);
      expect(day.totals.picked_up).toBe(4);
    });
  });

  it("a payment at 11:59 PM Manila belongs to that day, one at 12:00 AM to the next", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      await entry(c, { customer: who.b, kind: "credit_payment", method: "cash", amount: "1.00", at: "2026-12-05 23:59:00+08" });
      await entry(c, { customer: who.b, kind: "credit_payment", method: "cash", amount: "2.00", at: "2026-12-06 00:00:00+08" });
      const r = await run<{ cash_by_day: Json[] }>(c, who.staff, PAYMENTS, ["2026-12-05", "2026-12-05"]);
      expect(r.cash_by_day).toEqual([{ day: "2026-12-05", entries: 1, cash: 1.0 }]);
    });
  });
});

describe("each run is logged in activity_log (the SRS Report entity, §2)", () => {
  it("one row per run with the type, the range and who ran it; refused runs log nothing", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      await run(c, who.staff, SALES, [FROM, TO]);
      await run(c, who.admin, PAYMENTS, [D1, D2]);
      await run(c, who.staff, CREDIT);
      await run(c, who.staff, DASHBOARD); // the dashboard isn't a report run
      await actAs(c, who.a);
      await sqlError(c, `select ${TOP}`, [FROM, TO]);
      await actAs(c, who.staff);
      await sqlError(c, `select ${ORDERS}`, [TO, FROM]);
      await actAsSuperuser(c);
      const { rows } = await c.query(
        "select actor_id, action, entity, entity_id, details from public.activity_log where action = 'report.run' order by id",
      );
      expect(rows).toEqual([
        { actor_id: who.staff, action: "report.run", entity: "report", entity_id: "sales", details: { from: FROM, to: TO } },
        { actor_id: who.admin, action: "report.run", entity: "report", entity_id: "payments", details: { from: D1, to: D2 } },
        { actor_id: who.staff, action: "report.run", entity: "report", entity_id: "credit", details: { from: null, to: null } },
      ]);
    });
  });
});

// The reports on the fixture (hand-computed) -----------------------------------------------------

describe("report_sales: picked-up orders only, by day and settlement (§5.8)", () => {
  it("matches the hand-computed figures", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      const r = await run<{ days: Json[]; totals: Json }>(c, who.staff, SALES, [FROM, TO]);
      // picked up in range: #1 #2 #3 #4 #5 #6 #8 #9 #11 #15 #18 = 11 orders, ₱745.00
      // (#16 and #17 are outside the range; #10 is Ready and #14 Placed: not sales)
      expect(r.totals).toEqual({
        picked_up: 11, gross: 745, average: 67.73, // 745 / 11 = 67.727...
        cash: 295, gcash: 50, maya: 85, bank: 90, other: 55, credit: 110, unpaid: 60, cancelled: 3,
      });
      expect(r.days).toEqual([
        { day: D1, picked_up: 4, gross: 325, average: 81.25, cash: 110, gcash: 50, maya: 85, bank: 0, other: 0, credit: 80, unpaid: 0, cancelled: 0 },
        { day: D2, picked_up: 3, gross: 175, average: 58.33, cash: 0, gcash: 0, maya: 0, bank: 90, other: 55, credit: 30, unpaid: 0, cancelled: 3 },
        { day: D3, picked_up: 4, gross: 245, average: 61.25, cash: 185, gcash: 0, maya: 0, bank: 0, other: 0, credit: 0, unpaid: 60, cancelled: 0 },
      ]);
    });
  });

  it("a range with no orders gives zero totals and no days", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      const r = await run<{ days: Json[]; totals: Json }>(c, who.staff, SALES, ["2026-10-01", "2026-10-31"]);
      expect(r.days).toEqual([]);
      expect(r.totals).toMatchObject({ picked_up: 0, gross: 0, average: 0, cancelled: 0 });
    });
  });
});

describe("report_top_dishes: quantity and sales per dish on picked-up orders", () => {
  it("ranks by quantity, then sales, then name; the totals equal gross sales", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      const r = await run<{ dishes: Json[]; totals: Json }>(c, who.staff, TOP, [FROM, TO]);
      expect(r.dishes.map((d) => [d.rank, d.name, d.quantity, d.sales, d.orders])).toEqual([
        [1, "Chicken adobo with rice", 3, 225, 2],
        [2, "Turon", 3, 45, 2],
        [3, "Pancit canton", 2, 90, 1],
        [4, "Iced tea", 2, 40, 2],
        [5, "Tapsilog", 1, 85, 1],
        [6, "Fried chicken with rice", 1, 80, 1],
        [7, "Hotsilog", 1, 60, 1],
        [8, "Halo-halo", 1, 55, 1],
        [9, "Siopao", 1, 30, 1],
        [10, "Bottled water", 1, 20, 1],
        [11, "Extra rice", 1, 15, 1],
      ]);
      expect(r.totals).toEqual({ dishes: 11, quantity: 17, sales: 745, orders: 11 });
      // Siopao on #10 (Ready), Leche flan (#12) and caldereta (#13, cancelled) aren't sales
      expect(r.dishes.find((d) => d.name === "Leche flan")).toBeUndefined();
    });
  });
});

describe("report_orders: status counts, wait times, cancellations, orders per hour", () => {
  it("wait times match the hand-computed average and 90th percentile", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      const r = await run<Json>(c, who.staff, ORDERS, [FROM, TO]);
      // placed -> ready, "as soon as possible" orders that reached Ready (#1-#10):
      //   4 6 8 10 12 14 16 18 20 30 -> average 138 / 10 = 13.8; p90 = the 9th of 10 = 20
      //   (#11, #15 and #18 were for later today: left out)
      expect(r.placed_to_ready).toEqual({ orders: 10, average: 13.8, p90: 20 });
      // ready -> picked up, every picked-up order in the range (#1-#6, #8, #9, #11, #15, #18):
      //   1 2 3 5 9 4 7 6 8 10 11 -> sorted 1..11: average 66 / 11 = 6.0; p90 = the 10th of 11 = 10
      expect(r.ready_to_picked_up).toEqual({ orders: 11, average: 6, p90: 10 });
    });
  });

  it("counts orders by status, cancellations by every reason and orders per hour placed", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      const r = await run<Json>(c, who.staff, ORDERS, [FROM, TO]);
      expect(r.by_status).toEqual({ total: 16, pending: 1, processing: 0, ready: 1, completed: 11, cancelled: 3 });
      expect(r.cancellations).toEqual([
        { reason: "customer_request", orders: 1 },
        { reason: "sold_out", orders: 1 },
        { reason: "not_picked_up", orders: 1 },
        { reason: "canteen_closing", orders: 0 },
        { reason: "other", orders: 0 },
      ]);
      // placed at 10:00 10:20 11:05 11:40 | 09:10 09:30 11:15 12:10 12:20 10:00 | 07:30 12:05 12:40 09:00 15:50 08:00
      expect(r.by_hour).toEqual([
        { hour: 7, orders: 1 },
        { hour: 8, orders: 1 },
        { hour: 9, orders: 3 },
        { hour: 10, orders: 3 },
        { hour: 11, orders: 3 },
        { hour: 12, orders: 4 },
        { hour: 15, orders: 1 },
      ]);
    });
  });
});

describe("report_payments: collections are money received, never credit charges; voids left out", () => {
  it("matches the hand-computed totals, cash in the drawer and collections by method", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      const r = await run<Json>(c, who.staff, PAYMENTS, [FROM, TO]);
      // order payments 110 + 50 + 85 + 90 + 55 + 150 + 20 + 15 = 575 (the voided GCash 85 and 60 left out)
      // credit payments 50 + 40 = 90 -> collected 665; charges 80 + 30 = 110 (not collected)
      // cash: order payments 110 + 150 + 20 + 15 + credit payments 50 + 40 = 385
      expect(r.totals).toEqual({
        entries: 13, order_payments: 575, credit_payments: 90, collected: 665, charged: 110, adjustments: -10, cash_expected: 385, voided: 2,
      });
      expect(r.collected_by_method).toEqual([
        { method: "cash", entries: 6, amount: 385 },
        { method: "gcash", entries: 1, amount: 50 },
        { method: "maya", entries: 1, amount: 85 },
        { method: "bank", entries: 1, amount: 90 },
        { method: "other", entries: 1, amount: 55 },
      ]);
      expect(r.cash_by_day).toEqual([
        { day: D1, entries: 1, cash: 110 },
        { day: D2, entries: 1, cash: 50 },
        { day: D3, entries: 4, cash: 225 },
      ]);
      expect((r.by_kind as Json[]).map((k) => [k.kind, k.method, k.entries, k.amount])).toEqual([
        ["order_payment", "cash", 4, 295],
        ["order_payment", "gcash", 1, 50],
        ["order_payment", "maya", 1, 85],
        ["order_payment", "bank", 1, 90],
        ["order_payment", "other", 1, 55],
        ["credit_charge", "credit", 2, 110],
        ["credit_payment", "cash", 2, 90],
        ["credit_adjustment", "adjustment", 1, -10],
      ]);
      // the rows by day add up to the range totals
      const rows = r.rows as Json[];
      expect(rows.reduce((s, x) => s + Number(x.entries), 0)).toBe(13);
      const voided = r.voided as Json[];
      expect(voided.map((v) => [v.method, v.amount, v.void_reason, v.customer_name])).toEqual([
        ["gcash", 85, "Wrong reference number", "Ana Reyes"],
        ["gcash", 60, "Wrong reference number", "Ana Reyes"],
      ]);
    });
  });

  it("voiding an entry takes it out of every total (and lists it)", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      const before = await run<{ totals: Json }>(c, who.staff, PAYMENTS, [FROM, TO]);
      const { rows } = await c.query("select id from public.payments where kind = 'credit_payment' and amount = 40");
      await actAs(c, who.admin);
      await c.query("select * from public.void_payment($1, 'Counted twice')", [rows[0].id]);
      const after = await run<{ totals: Json; voided: Json[] }>(c, who.staff, PAYMENTS, [FROM, TO]);
      expect(Number(after.totals.collected)).toBe(Number(before.totals.collected) - 40);
      expect(Number(after.totals.cash_expected)).toBe(Number(before.totals.cash_expected) - 40);
      expect(after.totals.voided).toBe(3);
      expect(after.voided.map((v) => v.void_reason)).toContain("Counted twice");
      // the sales report doesn't move (a credit payment isn't a sale)
      const sales = await run<{ totals: Json }>(c, who.staff, SALES, [FROM, TO]);
      expect(sales.totals.gross).toBe(745);
    });
  });
});

describe("report_credit: customers with a balance, oldest unpaid charge first in, first out", () => {
  it("lists B and C with limit, balance, available, last payment and the oldest unpaid charge", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      const r = await run<{ rows: Json[]; totals: Json; as_of: string }>(c, who.staff, CREDIT);
      // B: charge 80 (D1) - payment 50 (D2) - adjustment 10 = 20; the D1 charge isn't covered (60 < 80)
      // C: charge 40 (28 Nov) + charge 30 (D2) - payment 40 (D3) = 30; the payment covers the 28 Nov charge,
      //    so the oldest unpaid charge is the D2 one
      expect(r.rows.map((x) => ({ ...x, customer_id: undefined, last_payment_at: new Date(x.last_payment_at as string).toISOString(), oldest_unpaid_at: new Date(x.oldest_unpaid_at as string).toISOString() }))).toEqual([
        {
          customer_id: undefined, customer_name: "Carla Santos", status: "active", credit_limit: 100, balance: 30, reserved: 0, available: 70,
          last_payment_at: new Date(at(D3, "13:00").replace(" ", "T").replace("+08", "+08:00")).toISOString(),
          oldest_unpaid_at: new Date(plus(at(D2, "10:00"), 61)).toISOString(),
          oldest_unpaid_days: 2,
        },
        {
          customer_id: undefined, customer_name: "Ben Tan", status: "active", credit_limit: 300, balance: 20, reserved: 0, available: 280,
          last_payment_at: new Date(at(D2, "15:00").replace(" ", "T").replace("+08", "+08:00")).toISOString(),
          oldest_unpaid_at: new Date(plus(at(D1, "11:40"), 15)).toISOString(),
          oldest_unpaid_days: 3,
        },
      ]);
      expect(r.totals).toEqual({ customers: 2, outstanding: 50, credit_limit: 400, available: 350 });
    });
  });

  it("a customer who paid everything isn't listed", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      await entry(c, { customer: who.b, kind: "credit_payment", method: "cash", amount: "20.00", at: at(D3, "15:00") });
      const r = await run<{ rows: Json[] }>(c, who.staff, CREDIT);
      expect(r.rows.map((x) => x.customer_name)).toEqual(["Carla Santos"]);
    });
  });
});

describe("staff_dashboard: today so far (§5.8)", () => {
  it("matches the hand-computed tiles for Fri 4 Dec", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      await c.query("update public.menu_items set is_available = false where name = 'Leche flan'");
      const r = await run<Json>(c, who.staff, DASHBOARD);
      expect(r).toMatchObject({
        day: D3,
        // today's orders: #8 #9 #10 #11 #14 #15
        orders_today: 6, new: 1, preparing: 0, in_queue: 1, ready: 1, picked_up: 4, cancelled: 0,
        sales_today: 245, // 150 + 20 + 15 + 60 (#15 is a sale even though its payment was voided)
        collected_today: 225, // cash 150 + 20 + 15 + C's credit payment 40; the voided GCash 60 left out
        collected_by_method: [{ method: "cash", amount: 225 }],
        charged_today: 0,
        credit_outstanding: 50, // B 20 + C 30, the same as report_credit
        sold_out: { count: 2, names: ["Beef caldereta with rice", "Leche flan"] },
        avg_wait_minutes: 22.7, // ASAP orders today that reached Ready: 18, 20, 30 -> 68 / 3
      });
    });
  });

  it("charged today counts credit charges recorded today, never as collected", async () => {
    await withRollback(client, async (c) => {
      const who = await fixture(c);
      await pinNow(c, at(D1, "16:00"));
      const r = await run<Json>(c, who.staff, DASHBOARD);
      expect(r).toMatchObject({ charged_today: 80, collected_today: 245, sales_today: 325 }); // 110 + 50 + 85
    });
  });
});

// The seed: every total equals a direct SQL sum ---------------------------------------------------

describe("the seed with 14 days of history (§9): report totals equal direct SQL sums", () => {
  const SEED_NOW = "2026-12-01 11:30:00+08";
  const SEED_FROM = "2026-11-17";
  const SEED_TO = "2026-12-01";

  async function seeded(c: pg.Client): Promise<Cast> {
    await pinNow(c, SEED_NOW);
    await c.query(SEED_SQL);
    return cast(c);
  }

  async function one(c: pg.Client, sql: string, params: unknown[] = [SEED_FROM, SEED_TO]): Promise<number> {
    const { rows } = await c.query<{ v: string | null }>(sql, params);
    return Number(rows[0].v ?? 0);
  }

  it("is safe to run twice, dated on canteen days only, and has every kind of data the reports need", async () => {
    expect(SEED_SQL).toContain(HISTORY_MARKER);
    await withRollback(client, async (c) => {
      await seeded(c);
      const first = await one(c, "select count(*) as v from public.orders", []);
      await c.query(SEED_SQL);
      expect(await one(c, "select count(*) as v from public.orders", [])).toBe(first);
      expect(await one(c, "select count(*) as v from public.orders where order_day < '2026-12-01'", [])).toBeGreaterThanOrEqual(60);
      // 14 days back, never on a Sunday, never before
      expect(await one(c, "select count(*) as v from public.orders where order_day < '2026-11-17' or (order_day < '2026-12-01' and extract(isodow from order_day) = 7)", [])).toBe(0);
      expect(await one(c, "select count(distinct order_day) as v from public.orders where order_day < '2026-12-01'", [])).toBe(12);
      // every method, charges, credit payments, a void and every cancel reason
      const { rows } = await c.query(
        `select (select array_agg(distinct method::text order by method::text) from public.payments where kind = 'order_payment' and voided_at is null) as methods,
                (select count(*)::int from public.payments where kind = 'credit_charge' and recorded_at < '2026-12-01') as charges,
                (select count(*)::int from public.payments where kind = 'credit_payment' and recorded_at < '2026-12-01') as credit_payments,
                (select count(*)::int from public.payments where voided_at is not null and recorded_at < '2026-12-01') as voids,
                (select array_agg(distinct cancel_reason::text order by cancel_reason::text) from public.orders where order_day < '2026-12-01' and cancel_reason is not null) as reasons,
                (select count(*)::int from public.orders where order_day < '2026-12-01' and pickup_at is not null) as later_orders`,
      );
      expect(rows[0]).toEqual({
        methods: ["bank", "cash", "gcash", "maya", "other"],
        charges: 4,
        credit_payments: 2,
        voids: 1,
        reasons: ["canteen_closing", "customer_request", "not_picked_up", "other", "sold_out"],
        later_orders: 12,
      });
    });
  });

  it("keeps the ledger rules: every picked-up order settled once for its total, cash received >= amount, no balance ever below zero", async () => {
    await withRollback(client, async (c) => {
      await seeded(c);
      expect(await one(c, "select count(*) as v from public.orders o where o.status = 'completed' and not public.order_is_settled(o.id)", [])).toBe(0);
      expect(
        await one(
          c,
          `select count(*) as v from public.payments p join public.orders o on o.id = p.order_id
            where p.voided_at is null and p.kind in ('order_payment', 'credit_charge') and p.amount <> o.total`,
          [],
        ),
      ).toBe(0);
      // the running balance per customer, in time order, never goes below zero
      expect(
        await one(
          c,
          `select count(*) as v from (
             select sum(case kind when 'credit_payment' then -amount else amount end)
                      over (partition by customer_id order by recorded_at, id) as running
             from public.payments where voided_at is null and kind in ('credit_charge', 'credit_payment', 'credit_adjustment')
           ) r where running < 0`,
          [],
        ),
      ).toBe(0);
      // Franco's history nets to zero, so today's figures are Phase 5's (D-71); Jun owes his last history charge
      const { rows } = await c.query(
        `select c.full_name, b.balance from public.credit_balances() b join public.customers c on c.id = b.customer_id order by c.full_name`,
      );
      expect(rows).toEqual([
        { full_name: "Franco Villanueva", balance: "50.00" },
        { full_name: "Jun Dela Cruz", balance: "105.00" },
        { full_name: "Kaye Aquino", balance: "65.00" },
      ]);
    });
  });

  it("report_sales, report_top_dishes and report_orders equal direct sums over the orders", async () => {
    await withRollback(client, async (c) => {
      const who = await seeded(c);
      const sales = await run<{ totals: Json; days: Json[] }>(c, who.staff, SALES, [SEED_FROM, SEED_TO]);
      const done = "from public.orders where status = 'completed' and order_day between $1 and $2";
      expect(sales.totals.picked_up).toBe(await one(c, `select count(*) as v ${done}`));
      expect(sales.totals.gross).toBe(await one(c, `select sum(total) as v ${done}`));
      expect(sales.totals.cancelled).toBe(await one(c, "select count(*) as v from public.orders where status = 'cancelled' and order_day between $1 and $2"));
      for (const m of ["cash", "gcash", "maya", "bank", "other", "credit"]) {
        expect(sales.totals[m], m).toBe(
          await one(
            c,
            `select sum(o.total) as v from public.orders o join public.payments p on p.order_id = o.id and p.voided_at is null
              and p.kind in ('order_payment', 'credit_charge') where o.status = 'completed' and o.order_day between $1 and $2 and p.method = $3`,
            [SEED_FROM, SEED_TO, m],
          ),
        );
      }
      // the days add up to the totals
      expect(sales.days.reduce((s, d) => s + Number(d.gross), 0)).toBeCloseTo(Number(sales.totals.gross), 2);

      const top = await run<{ totals: Json }>(c, who.staff, TOP, [SEED_FROM, SEED_TO]);
      expect(top.totals.sales).toBe(sales.totals.gross); // every line total of picked-up orders = gross sales
      expect(top.totals.quantity).toBe(
        await one(c, "select sum(i.quantity) as v from public.order_items i join public.orders o on o.id = i.order_id where o.status = 'completed' and o.order_day between $1 and $2"),
      );

      const orders = await run<{ by_status: Json; placed_to_ready: Json; ready_to_picked_up: Json; by_hour: Json[] }>(c, who.staff, ORDERS, [SEED_FROM, SEED_TO]);
      expect(orders.by_status.total).toBe(await one(c, "select count(*) as v from public.orders where order_day between $1 and $2"));
      expect(orders.by_hour.reduce((s, h) => s + Number(h.orders), 0)).toBe(orders.by_status.total);
      expect(orders.placed_to_ready.average).toBe(
        await one(
          c,
          "select round(avg(extract(epoch from ready_at - placed_at)) / 60, 1) as v from public.orders where order_day between $1 and $2 and ready_at is not null and pickup_at is null",
        ),
      );
      expect(orders.ready_to_picked_up.p90).toBe(
        await one(
          c,
          "select round(percentile_disc(0.9) within group (order by extract(epoch from completed_at - ready_at)) / 60, 1) as v from public.orders where order_day between $1 and $2 and status = 'completed'",
        ),
      );
    });
  });

  it("report_payments and report_credit equal direct sums over the ledger; the dashboard agrees", async () => {
    await withRollback(client, async (c) => {
      const who = await seeded(c);
      const pay = await run<{ totals: Json }>(c, who.staff, PAYMENTS, [SEED_FROM, SEED_TO]);
      const live = `from public.payments where voided_at is null
                      and recorded_at >= ($1::date::timestamp at time zone 'Asia/Manila') and recorded_at < (($2::date + 1)::timestamp at time zone 'Asia/Manila')`;
      expect(pay.totals.collected).toBe(await one(c, `select sum(amount) as v ${live} and kind in ('order_payment', 'credit_payment')`));
      expect(pay.totals.charged).toBe(await one(c, `select sum(amount) as v ${live} and kind = 'credit_charge'`));
      expect(pay.totals.cash_expected).toBe(await one(c, `select sum(amount) as v ${live} and method = 'cash' and kind in ('order_payment', 'credit_payment')`));
      expect(pay.totals.entries).toBe(await one(c, `select count(*) as v ${live}`));
      // collections never include credit charges: collected + charged + adjustments = every live entry
      expect(Number(pay.totals.collected) + Number(pay.totals.charged) + Number(pay.totals.adjustments)).toBeCloseTo(
        await one(c, `select sum(amount) as v ${live}`),
        2,
      );

      const credit = await run<{ totals: Json; rows: Json[] }>(c, who.staff, CREDIT);
      expect(credit.totals.outstanding).toBe(
        await one(
          c,
          `select sum(greatest(b, 0)) as v from (select sum(case kind when 'credit_payment' then -amount else amount end) as b
             from public.payments where voided_at is null and kind in ('credit_charge', 'credit_payment', 'credit_adjustment') group by customer_id) x`,
          [],
        ),
      );
      expect(credit.rows.map((r) => [r.customer_name, r.balance])).toEqual([
        ["Jun Dela Cruz", 105],
        ["Kaye Aquino", 65],
        ["Franco Villanueva", 50],
      ]);
      const jun = credit.rows[0];
      expect(jun.last_payment_at).not.toBeNull();
      expect(jun.oldest_unpaid_days).toBeGreaterThan(0);

      const dash = await run<Json>(c, who.staff, DASHBOARD);
      expect(dash.credit_outstanding).toBe(credit.totals.outstanding);
      expect(dash.orders_today).toBe(12); // today's 12 demo orders (D-71)
      expect(dash.sales_today).toBe(await one(c, "select sum(total) as v from public.orders where status = 'completed' and order_day = '2026-12-01'", []));
    });
  });
});
