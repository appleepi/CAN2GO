// @ts-check
/**
 * Report timing over a year of orders (plan §13 Phase 7, backlog from Phase 6),
 * on the LOCAL test DB only.
 *
 *   npm run perf:db          (resets the local test DB with the seed, then menu-order.mjs and this)
 *   node scripts/perf/reports.mjs [--per-day 120] [--clients 10] [--runs 30]
 *
 * 1. Generates a year of history before the seed's 14 days: every canteen day
 *    (Mon–Sat) has --per-day orders (≈ 90% picked up and settled by cash, GCash,
 *    Maya, bank, other or a credit charge; the rest cancelled with a reason),
 *    1–3 lines each, plus a credit payment from each credit customer every
 *    Friday. All rows are is_demo, written directly as the seed does.
 * 2. Times staff_dashboard() and the five reports over the whole year
 *    (the longest range a report allows: 365 days ending today), --runs times
 *    each over --clients concurrent staff sessions.
 * Prints p50 / p95 per function. Reports have no NFR target of their own;
 * the plan asks for the figures to be recorded (docs/TEST_CASES.md).
 */
import { arg, connect, runConcurrently, summary } from "./lib.mjs";

const PER_DAY = arg("per-day", 120);
const CLIENTS = arg("clients", 10);
const RUNS = arg("runs", 30);

const db = await connect();
if ((await db.query("select count(*)::int as n from public.menu_items")).rows[0].n === 0) {
  console.error("No dishes: run `npm run db:local -- reset --seed` first (npm run perf:db does it for you).");
  process.exit(1);
}

const started = performance.now();
await db.query("begin");
// a pool of 300 demo customers without sign-ins (no notifications), 3 of them with credit accounts
await db.query(`
  insert into public.customers (full_name, email, customer_type, is_demo)
  select 'Perf customer ' || g, 'perf.customer.' || g || '@example.com', 'student', true
  from generate_series(1, 300) g
  on conflict do nothing`);
await db.query(`
  insert into public.credit_accounts (customer_id, credit_limit, status, is_demo)
  select id, 99999, 'active', true from public.customers
  where email in ('perf.customer.1@example.com', 'perf.customer.2@example.com', 'perf.customer.3@example.com')
  on conflict do nothing`);

// the orders: one row per (day, n), with the basket chosen first so the total can be computed
await db.query(`
  create temporary table perf_orders on commit drop as
  with base as (
    select d::date as day, n, row_number() over (order by d, n) as r
    from generate_series(public.canteen_today() - 380, public.canteen_today() - 15, interval '1 day') d
    cross join generate_series(1, $1::int) n
    where extract(isodow from d) <> 7
  )
  select gen_random_uuid() as id, day, n,
         -- a unique code per generated order: its row number written with the code alphabet
         (select 'C2G-' || string_agg(substr('23456789ABCDEFGHJKMNPQRSTUVWXYZ', (((400000000 + r) / (31 ^ k)::bigint) % 31)::int + 1, 1), '' order by k desc)
          from generate_series(0, 5) k) as code,
         (select id from public.customers where email = 'perf.customer.' || (1 + (n * 7 + extract(doy from day)::int) % 300) || '@example.com') as customer_id,
         ((day + time '07:00') + make_interval(mins => (n * 599) % 590)) at time zone 'Asia/Manila' as placed_at,
         case when (n + extract(doy from day)::int) % 11 = 0 then 'cancelled' else 'completed' end as status,
         (array['cash','gcash','cash','maya','cash','bank','gcash','other','cash','credit'])[1 + (n * 3 + extract(doy from day)::int) % 10] as method,
         1 + (n % 4) as accept_mins, 4 + (n * 5) % 14 as prep_mins, 1 + (n * 3) % 9 as wait_mins
  from base`, [PER_DAY]);
// skip the rare code the seed already used
await db.query("delete from perf_orders where code in (select code from public.orders)");
await db.query(`
  create temporary table perf_lines on commit drop as
  with dishes as (select array_agg(id order by id) as ids from public.menu_items where is_active)
  select o.id as order_id, m.id as dish_id, m.name, m.price, 1 + (o.n + k) % 2 as qty
  from perf_orders o
  cross join generate_series(1, 1 + o.n % 3) k
  cross join dishes
  join public.menu_items m on m.id = dishes.ids[1 + abs(hashtext(o.id::text || ':' || k)) % cardinality(dishes.ids)]`);
await db.query("delete from perf_lines a using perf_lines b where a.order_id = b.order_id and a.dish_id = b.dish_id and a.ctid > b.ctid");

await db.query(`
  insert into public.daily_counters (day, last_pickup_no)
  select day, max(n) from perf_orders group by day
  on conflict (day) do update set last_pickup_no = greatest(public.daily_counters.last_pickup_no, excluded.last_pickup_no)`);

await db.query(`
  insert into public.orders (id, code, order_day, pickup_no, customer_id, status, payment_preference, total, client_request_id,
                             placed_at, accepted_at, ready_at, completed_at, cancelled_at, cancel_reason, is_demo)
  select o.id, o.code, o.day, o.n, o.customer_id, o.status::public.order_status,
         'counter', t.total, gen_random_uuid(), o.placed_at,
         o.placed_at + make_interval(mins => o.accept_mins),
         case when o.status = 'completed' then o.placed_at + make_interval(mins => o.accept_mins + o.prep_mins) end,
         case when o.status = 'completed' then o.placed_at + make_interval(mins => o.accept_mins + o.prep_mins + o.wait_mins) end,
         case when o.status = 'cancelled' then o.placed_at + make_interval(mins => o.accept_mins + 2) end,
         case when o.status = 'cancelled' then (array['sold_out','customer_request','not_picked_up','canteen_closing'])[1 + o.n % 4]::public.cancel_reason end,
         true
  from perf_orders o
  join (select order_id, sum(price * qty) as total from perf_lines group by order_id) t on t.order_id = o.id`);
await db.query(`
  insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity)
  select order_id, dish_id, name, price, qty from perf_lines`);

// one settlement per picked-up order; credit charges only for the 3 credit customers (others pay cash)
await db.query(`
  insert into public.payments (order_id, customer_id, kind, method, reference_no, amount, cash_received, recorded_at, is_demo)
  select o.id, o.customer_id,
         (case when m.method = 'credit' then 'credit_charge' else 'order_payment' end)::public.payment_kind,
         m.method::public.payment_method,
         case when m.method not in ('cash', 'credit') then 'PERF-' || substr(md5(o.id::text), 1, 8) end,
         o.total,
         case when m.method = 'cash' then ceil(o.total / 100) * 100 end,
         o.completed_at, true
  from public.orders o
  join perf_orders p on p.id = o.id
  cross join lateral (
    select case when p.method = 'credit' and o.customer_id not in (select customer_id from public.credit_accounts) then 'cash' else p.method end as method
  ) m
  where o.status = 'completed'`);
// every Friday at 4:30 PM each credit customer pays ₱500 toward the balance
await db.query(`
  insert into public.payments (customer_id, kind, method, amount, cash_received, recorded_at, is_demo)
  select a.customer_id, 'credit_payment', 'cash', 500, 500, (d::date + time '16:30') at time zone 'Asia/Manila', true
  from public.credit_accounts a
  join public.customers c on c.id = a.customer_id and c.email like 'perf.customer.%'
  cross join generate_series(public.canteen_today() - 380, public.canteen_today() - 15, interval '1 day') d
  where extract(isodow from d) = 5`);
await db.query("commit");
await db.query("analyze");

const counts = (
  await db.query(`select (select count(*) from public.orders)::int as orders, (select count(*) from public.order_items)::int as lines,
                         (select count(*) from public.payments)::int as payments, (select count(*) from public.activity_log)::int as log`)
).rows[0];
const today = (await db.query("select public.canteen_today()::text as d")).rows[0].d;
const from = (await db.query("select (public.canteen_today() - 364)::text as d")).rows[0].d;
// a staff member to run the reports as
const staffId = (
  await db.query(
    `insert into auth.users (email, raw_user_meta_data)
     values ('perf-staff-' || $1 || '@example.com', '{"full_name":"Perf Staff","customer_type":"employee","privacy_consent":true,"privacy_notice_version":"v1"}')
     returning id`,
    [Date.now()],
  )
).rows[0].id;
await db.query("update public.profiles set role = 'staff' where id = $1", [staffId]);
await db.end();
console.log(
  `Report timing (local Postgres 16): ${counts.orders} orders, ${counts.lines} lines, ${counts.payments} ledger entries, ${counts.log} log rows ` +
    `(generated in ${((performance.now() - started) / 1000).toFixed(1)} s); range ${from} to ${today}; ${CLIENTS} concurrent staff sessions, ${RUNS} runs each`,
);

const conns = await Promise.all(
  Array.from({ length: CLIENTS }, async () => {
    const c = await connect();
    await c.query("set role authenticated");
    await c.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: staffId, role: "authenticated" })]);
    return c;
  }),
);

const CALLS = [
  ["staff_dashboard", "select public.staff_dashboard()", []],
  ["report_sales", "select public.report_sales($1, $2)", [from, today]],
  ["report_top_dishes", "select public.report_top_dishes($1, $2)", [from, today]],
  ["report_orders", "select public.report_orders($1, $2)", [from, today]],
  ["report_payments", "select public.report_payments($1, $2)", [from, today]],
  ["report_credit", "select public.report_credit()", []],
];
let failed = false;
for (const [name, sql, params] of CALLS) {
  const run = await runConcurrently(conns, RUNS, (c) => c.query(sql, params));
  const s = summary(run.times);
  console.log(`  ${name.padEnd(18)} ${s.text}${run.errors.length ? `  (${run.errors.length} failed: ${run.errors[0]})` : ""}`);
  if (run.errors.length) failed = true;
}
await Promise.all(conns.map((c) => c.end()));
if (failed) process.exit(1);
