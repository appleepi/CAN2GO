/**
 * Phase 7 race tests (NFR-03, BR-4, BR-5; plan §8.5 and the Phase 7 backlog).
 * Each test commits its own fixtures, fires the competing calls at the same
 * moment on SEPARATE connections, checks that the result is one of the results
 * the calls could give one after the other, and removes its fixtures again.
 *
 *   race (a): a credit payment and a void of the charge on the same account
 *   race (b): two hand-overs charging the same account at once
 *   race (c): two admins demoting each other (2 admins, and 3 admins)
 *   race (d): two staff tapping "Start preparing" on the same order
 *   race (e): two payments for the same order
 *
 * `npm run test:race` runs these with the order races in 03 and 05 (-t "race").
 * "Now" is pinned on every connection: Friday 4 Dec 2026, 11:30 AM in Manila.
 */
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, createUser, type SignupMeta } from "./helpers";

const NOW = "2026-12-04 11:30:00+08";
const DAY = "2026-12-04";

/** Rounds per race: more rounds give the scheduler more chances to interleave. */
const ROUNDS = 4;

let setup: pg.Client;

beforeAll(async () => {
  setup = await connect();
});

afterAll(async () => {
  await setup?.end();
});

function signup(name: string): SignupMeta {
  return { full_name: name, customer_type: "employee", privacy_consent: true, privacy_notice_version: "v1" };
}

/** Everything a race creates, so cleanup can remove exactly that. */
type Made = { users: string[]; categoryId: string | null; dishId: string | null };

function made(): Made {
  return { users: [], categoryId: null, dishId: null };
}

async function user(m: Made, label: string, role?: "staff" | "admin"): Promise<string> {
  const id = await createUser(setup, {
    email: `race-${label}-${randomUUID().slice(0, 8)}@example.com`,
    meta: signup(`Race ${label}`),
    role,
  });
  m.users.push(id);
  return id;
}

async function customerOf(userId: string): Promise<string> {
  return (await setup.query<{ id: string }>("select id from public.customers where user_id = $1", [userId])).rows[0].id;
}

/** A category and one ₱110 dish (servings not counted). */
async function dish(m: Made): Promise<string> {
  const stamp = randomUUID().slice(0, 8);
  const cat = await setup.query<{ id: string }>(
    "insert into public.categories (name, slug, icon, sort_order) values ($1, $2, 'general', 9100) returning id",
    [`Race ${stamp}`, `race-${stamp}`],
  );
  m.categoryId = cat.rows[0].id;
  const d = await setup.query<{ id: string }>("insert into public.menu_items (category_id, name, price) values ($1, $2, 110) returning id", [
    m.categoryId,
    `Race meal ${stamp}`,
  ]);
  m.dishId = d.rows[0].id;
  return m.dishId;
}

/** An order of one ₱110 dish for `customer`, written as the superuser in `status` (as the seed does). */
async function order(customer: string, dishId: string, status: "pending" | "ready" | "completed"): Promise<string> {
  const { rows } = await setup.query<{ id: string }>(
    `with n as (
       insert into public.daily_counters as d (day, last_pickup_no) values ($2, 1)
       on conflict (day) do update set last_pickup_no = d.last_pickup_no + 1 returning last_pickup_no
     )
     insert into public.orders (code, order_day, pickup_no, customer_id, status, total, client_request_id,
                                placed_at, accepted_at, ready_at, completed_at)
     select public.new_order_code(), $2, n.last_pickup_no, $1, $3::public.order_status, 110, gen_random_uuid(),
            now(),
            case when $3 <> 'pending' then now() end,
            case when $3 <> 'pending' then now() end,
            case when $3 = 'completed' then now() end
     from n returning id`,
    [customer, DAY, status],
  );
  await setup.query(
    "insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity) select $1, id, name, price, 1 from public.menu_items where id = $2",
    [rows[0].id, dishId],
  );
  return rows[0].id;
}

/** Opens one connection per call, each in a transaction as `userId` with "now" pinned. */
async function sessions(userIds: string[]): Promise<pg.Client[]> {
  const conns: pg.Client[] = [];
  for (const id of userIds) {
    const conn = await connect();
    conns.push(conn);
    await conn.query("begin");
    await conn.query("set local role authenticated");
    await conn.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id, role: "authenticated" })]);
    await conn.query("select set_config('app.now_override', $1, true)", [NOW]);
  }
  return conns;
}

/** Runs one statement per connection at the same moment; commits the ones that work. "ok" or the error key. */
async function race(conns: pg.Client[], calls: [string, unknown[]][]): Promise<string[]> {
  return Promise.all(
    conns.map(async (conn, i) => {
      try {
        await conn.query(calls[i][0], calls[i][1]);
        await conn.query("commit");
        return "ok";
      } catch (error) {
        await conn.query("rollback");
        const e = error as { code?: string; message?: string };
        // a deadlock or serialization failure is a bug in the lock order: report it as such
        return e.code === "40P01" || e.code === "40001" ? `DB_${e.code}` : (e.message ?? "unknown");
      }
    }),
  );
}

async function closeAll(conns: pg.Client[]) {
  await Promise.all(conns.map((c) => c.end().catch(() => undefined)));
}

/** Removes everything `m` made, including the append-only log rows and ledger entries (triggers off for those two). */
async function cleanup(m: Made) {
  const s = setup;
  await s.query("rollback").catch(() => undefined);
  if (m.users.length > 0) {
    const customers = (await s.query<{ id: string }>("select id from public.customers where user_id = any ($1)", [m.users])).rows.map((r) => r.id);
    await s.query("set session_replication_role = replica");
    await s.query(
      `delete from public.activity_log where actor_id = any ($1) or entity_id = any ($3)
         or entity_id in (select id::text from public.orders where customer_id = any ($2))
         or entity_id in (select id::text from public.payments where customer_id = any ($2))`,
      [m.users, customers, [...m.users, ...customers]],
    );
    await s.query("delete from public.payments where customer_id = any ($1)", [customers]);
    await s.query("set session_replication_role = origin");
    await s.query("delete from public.orders where customer_id = any ($1)", [customers]);
    await s.query("delete from public.credit_accounts where customer_id = any ($1)", [customers]);
    await s.query("delete from public.customers where id = any ($1)", [customers]);
    await s.query("delete from auth.users where id = any ($1)", [m.users]);
  }
  await s.query("delete from public.daily_counters where day = $1", [DAY]);
  if (m.categoryId) {
    await s.query("delete from public.menu_items where category_id = $1", [m.categoryId]);
    await s.query("delete from public.categories where id = $1", [m.categoryId]);
  }
}

/** Balance from credit_summary vs. a direct sum over the ledger (§8.3 formula). */
async function balances(customer: string): Promise<{ summary: string; ledger: string }> {
  const { rows } = await setup.query<{ summary: string; ledger: string }>(
    `select (select balance from public.credit_figures($1)) ::text as summary,
            coalesce(sum(case kind when 'credit_charge' then amount when 'credit_payment' then -amount
                                   when 'credit_adjustment' then amount else 0 end), 0)::numeric(10,2)::text as ledger
     from public.payments where customer_id = $1 and voided_at is null`,
    [customer],
  );
  return rows[0];
}

const VOID = "select public.void_payment($1, $2)";
const CREDIT_PAY = "select public.record_credit_payment($1, $2, 'cash'::public.payment_method, null, $3, null)";
const HAND_OVER = "select public.staff_hand_over($1, 'ready'::public.order_status, $2::public.payment_method, $3, $4, $5, null)";
const SET_ROLE = "select public.admin_set_role($1, $2::public.app_role)";
const SET_STATUS = "select public.staff_set_order_status($1, $2::public.order_status, $3::public.order_status)";
const PAY = "select public.record_order_payment($1, $2::public.payment_method, 110, $3, $4, null)";

describe("race (a): a credit payment and a void of the charge on the same account (NFR-03, BR-4)", () => {
  it(`gives one of the two one-after-the-other results, ${ROUNDS} rounds, and the balance always equals the ledger`, async () => {
    const m = made();
    try {
      await setup.query("begin");
      const admin = await user(m, "admin", "admin");
      const staff = await user(m, "staff", "staff");
      const dishId = await dish(m);
      const rounds: { customer: string; charge: string }[] = [];
      for (let i = 0; i < ROUNDS; i++) {
        const customer = await customerOf(await user(m, `owes-${i}`));
        await setup.query("insert into public.credit_accounts (customer_id, credit_limit, status) values ($1, 500, 'active')", [customer]);
        const orderId = await order(customer, dishId, "completed");
        const charge = await setup.query<{ id: string }>(
          "insert into public.payments (order_id, customer_id, kind, method, amount) values ($1, $2, 'credit_charge', 'credit', 110) returning id",
          [orderId, customer],
        );
        rounds.push({ customer, charge: charge.rows[0].id });
      }
      await setup.query("commit");

      const seen = new Set<string>();
      for (const r of rounds) {
        const conns = await sessions([admin, staff]);
        try {
          const results = await race(conns, [
            [VOID, [r.charge, "Wrong account"]],
            [CREDIT_PAY, [r.customer, "110", "110"]],
          ]);
          const b = await balances(r.customer);
          // payment first: both work and the balance is -110 (a refund case, D-73);
          // void first: the balance is 0, so the payment is too large
          if (results[1] === "ok") {
            expect(results).toEqual(["ok", "ok"]);
            expect(b).toEqual({ summary: "-110.00", ledger: "-110.00" });
          } else {
            expect(results).toEqual(["ok", "CREDIT_PAYMENT_TOO_LARGE:0.00"]);
            expect(b).toEqual({ summary: "0.00", ledger: "0.00" });
          }
          seen.add(results.join(","));
        } finally {
          await closeAll(conns);
        }
      }
      if (process.env.RACE_VERBOSE) writeFileSync("/tmp/can2go-race-a.txt", [...seen].join("\n"));
      expect(seen.size).toBeGreaterThan(0);
    } finally {
      await cleanup(m);
    }
  });
});

describe("race (b): two hand-overs charging the same account at once (NFR-03, BR-4)", () => {
  it(`₱200 limit, two ready ₱110 orders charged at the same moment -> exactly one charged, ${ROUNDS} rounds`, async () => {
    const m = made();
    try {
      await setup.query("begin");
      const staff1 = await user(m, "staff1", "staff");
      const staff2 = await user(m, "staff2", "staff");
      const dishId = await dish(m);
      const rounds: { customer: string; orders: string[] }[] = [];
      for (let i = 0; i < ROUNDS; i++) {
        const customer = await customerOf(await user(m, `faculty-${i}`));
        await setup.query("insert into public.credit_accounts (customer_id, credit_limit, status) values ($1, 200, 'active')", [customer]);
        rounds.push({ customer, orders: [await order(customer, dishId, "ready"), await order(customer, dishId, "ready")] });
      }
      await setup.query("commit");

      for (const r of rounds) {
        const conns = await sessions([staff1, staff2]);
        try {
          const results = await race(conns, [
            [HAND_OVER, [r.orders[0], "credit", null, null, null]],
            [HAND_OVER, [r.orders[1], "credit", null, null, null]],
          ]);
          expect([...results].sort()).toEqual(["NOT_ENOUGH_CREDIT:90.00", "ok"]);
          expect(await balances(r.customer)).toEqual({ summary: "110.00", ledger: "110.00" });
          // the hand-over is all or nothing: the refused order is still Ready and unsettled
          const statuses = await setup.query<{ status: string; settled: boolean }>(
            "select status::text, public.order_is_settled(id) as settled from public.orders where id = any ($1) order by status",
            [r.orders],
          );
          expect(statuses.rows).toEqual([
            { status: "completed", settled: true },
            { status: "ready", settled: false },
          ]);
        } finally {
          await closeAll(conns);
        }
      }
    } finally {
      await cleanup(m);
    }
  });
});

describe("race (c): two admins demoting each other at once (BR-5, backlog)", () => {
  it(`with only the two of them: exactly one change wins and one active admin is left, ${ROUNDS} rounds`, async () => {
    const m = made();
    // other active admins in the database would change the outcome: this test needs exactly two
    const others = await setup.query<{ n: number }>("select count(*)::int as n from public.profiles where role = 'admin' and is_active");
    expect(others.rows[0].n).toBe(0);
    try {
      await setup.query("begin");
      const a = await user(m, "owner-a", "admin");
      const b = await user(m, "owner-b", "admin");
      await setup.query("commit");
      for (let i = 0; i < ROUNDS; i++) {
        const conns = await sessions([a, b]);
        try {
          const results = await race(conns, [
            [SET_ROLE, [b, "staff"]],
            [SET_ROLE, [a, "staff"]],
          ]);
          // the loser either lost the role first (ADMIN_ONLY) or would leave no admin (LAST_ADMIN)
          expect(results.filter((r) => r === "ok")).toHaveLength(1);
          expect(results.filter((r) => r !== "ok").every((r) => r === "ADMIN_ONLY" || r === "LAST_ADMIN")).toBe(true);
          const left = await setup.query<{ n: number }>("select count(*)::int as n from public.profiles where id = any ($1) and role = 'admin'", [[a, b]]);
          expect(left.rows[0].n).toBe(1);
        } finally {
          await closeAll(conns);
        }
        await setup.query("update public.profiles set role = 'admin' where id = any ($1)", [[a, b]]);
      }
    } finally {
      await cleanup(m);
    }
  });

  it(`with a third admin: the second change is refused (ADMIN_ONLY) because its caller was just demoted, ${ROUNDS} rounds`, async () => {
    const m = made();
    try {
      await setup.query("begin");
      const a = await user(m, "owner-a", "admin");
      const b = await user(m, "owner-b", "admin");
      const c = await user(m, "owner-c", "admin");
      await setup.query("commit");
      for (let i = 0; i < ROUNDS; i++) {
        const conns = await sessions([a, b]);
        try {
          const results = await race(conns, [
            [SET_ROLE, [b, "staff"]],
            [SET_ROLE, [a, "staff"]],
          ]);
          expect([...results].sort()).toEqual(["ADMIN_ONLY", "ok"]);
          const left = await setup.query<{ n: number }>("select count(*)::int as n from public.profiles where id = any ($1) and role = 'admin'", [
            [a, b, c],
          ]);
          expect(left.rows[0].n).toBe(2);
        } finally {
          await closeAll(conns);
        }
        await setup.query("update public.profiles set role = 'admin' where id = any ($1)", [[a, b]]);
      }
    } finally {
      await cleanup(m);
    }
  });
});

describe("race (d): two staff tapping Start preparing on the same order (BR-3, §8.2)", () => {
  it(`exactly one moves it; the other gets STALE_STATUS:processing, ${ROUNDS} rounds`, async () => {
    const m = made();
    try {
      await setup.query("begin");
      const staff1 = await user(m, "cook1", "staff");
      const staff2 = await user(m, "cook2", "staff");
      const customer = await customerOf(await user(m, "student"));
      const dishId = await dish(m);
      const orders: string[] = [];
      for (let i = 0; i < ROUNDS; i++) orders.push(await order(customer, dishId, "pending"));
      await setup.query("commit");
      for (const id of orders) {
        const conns = await sessions([staff1, staff2]);
        try {
          const results = await race(conns, [
            [SET_STATUS, [id, "pending", "processing"]],
            [SET_STATUS, [id, "pending", "processing"]],
          ]);
          expect([...results].sort()).toEqual(["STALE_STATUS:processing", "ok"]);
          const notes = await setup.query<{ n: number }>(
            "select count(*)::int as n from public.notifications where order_id = $1 and kind = 'order_preparing'",
            [id],
          );
          expect(notes.rows[0].n).toBe(1);
        } finally {
          await closeAll(conns);
        }
      }
    } finally {
      await cleanup(m);
    }
  });
});

describe("race (e): two payments for the same order at once (BR-4, §5.7 one settlement per order)", () => {
  it(`exactly one settles it; the other gets ALREADY_SETTLED, ${ROUNDS} rounds`, async () => {
    const m = made();
    try {
      await setup.query("begin");
      const staff1 = await user(m, "cashier1", "staff");
      const staff2 = await user(m, "cashier2", "staff");
      const customer = await customerOf(await user(m, "student"));
      const dishId = await dish(m);
      const orders: string[] = [];
      for (let i = 0; i < ROUNDS; i++) orders.push(await order(customer, dishId, "ready"));
      await setup.query("commit");
      for (const id of orders) {
        const conns = await sessions([staff1, staff2]);
        try {
          const results = await race(conns, [
            [PAY, [id, "cash", null, "200"]],
            [PAY, [id, "gcash", "GC-123456", null]],
          ]);
          expect([...results].sort()).toEqual(["ALREADY_SETTLED", "ok"]);
          const entries = await setup.query<{ n: number }>("select count(*)::int as n from public.payments where order_id = $1", [id]);
          expect(entries.rows[0].n).toBe(1);
        } finally {
          await closeAll(conns);
        }
      }
    } finally {
      await cleanup(m);
    }
  });
});
