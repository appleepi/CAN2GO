// @ts-check
/**
 * NFR-01 (database part, plan §13 Phase 7): menu_list() and place_order()
 * latency with 50 concurrent clients and ~300 dishes, on the LOCAL test DB.
 *
 *   npm run perf:db          (resets the local test DB with the seed, then runs this and reports.mjs)
 *   node scripts/perf/menu-order.mjs [--dishes 300] [--clients 50] [--menu 2000] [--orders 1000]
 *
 * 1. Fills the menu up to --dishes (the 32 seed dishes + generated ones, all is_demo).
 * 2. menu_list: --menu calls as the anonymous visitor (role anon), a mix of no
 *    filter, a category and a search, spread over --clients connections.
 * 3. place_order: --orders calls, each by a different signed-in customer (so the
 *    "3 orders in progress" limit never trips), 1–3 lines of random uncounted dishes; half
 *    of them include the same counted dish ("Extra rice"), so the row lock on a
 *    popular dish is part of the timing. Every order also takes the day's
 *    pickup-number counter, which all orders share.
 * Prints p50 / p95 / p99 / max per function and exits 1 if a p95 reaches 2 s.
 * The page's end-to-end time needs a deployed app (not measured here).
 */
import { randomUUID } from "node:crypto";
import { PINNED_NOW, TARGET_MS, arg, connect, runConcurrently, summary } from "./lib.mjs";

const DISHES = arg("dishes", 300);
const CLIENTS = arg("clients", 50);
const MENU_CALLS = arg("menu", 2000);
const ORDER_CALLS = arg("orders", 1000);

const pick = (list) => list[Math.floor(Math.random() * list.length)];

const admin = await connect();
const seeded = (await admin.query("select count(*)::int as n from public.menu_items")).rows[0].n;
if (seeded === 0) {
  console.error("No dishes: run `npm run db:local -- reset --seed` first (npm run perf:db does it for you).");
  process.exit(1);
}

// 1. ~300 dishes, spread over the seed's categories; uncounted servings, some featured.
await admin.query(
  `insert into public.menu_items (category_id, name, description, price, is_featured, sort_order, is_demo)
   select (select id from public.categories order by sort_order offset (g % 7) limit 1),
          'Perf dish ' || g,
          case when g % 3 = 0 then 'Generated for the NFR-01 timing, with rice and egg' end,
          20 + (g % 12) * 5, g % 40 = 0, 100 + g, true
   from generate_series(1, greatest($1::int - $2::int, 0)) g`,
  [DISHES, seeded],
);
// the popular dish: counted, with plenty left, so every order that has it locks its row
await admin.query("update public.menu_items set servings_left = 9999, is_available = true where name = 'Extra rice'");
await admin.query("update public.settings set ordering_paused = false");
const dishes = (await admin.query("select id from public.menu_items where is_active and is_available and servings_left is null")).rows.map((r) => r.id);
const extraRice = (await admin.query("select id from public.menu_items where name = 'Extra rice'")).rows[0].id;
const categories = (await admin.query("select slug from public.categories")).rows.map((r) => r.slug);

// One signed-in customer per order (the sign-up trigger makes the profile and customer).
const users = (
  await admin.query(
    `insert into auth.users (email, raw_user_meta_data)
     select 'perf-' || g || '-' || $2 || '@example.com',
            jsonb_build_object('full_name', 'Perf Customer ' || g, 'customer_type', 'student',
                               'privacy_consent', true, 'privacy_notice_version', 'v1')
     from generate_series(1, $1::int) g returning id`,
    [ORDER_CALLS, Date.now()],
  )
).rows.map((r) => r.id);
await admin.query("analyze");
const total = (await admin.query("select count(*)::int as n from public.menu_items")).rows[0].n;
await admin.end();

const conns = await Promise.all(
  Array.from({ length: CLIENTS }, async () => {
    const c = await connect();
    await c.query("select set_config('app.now_override', $1, false)", [PINNED_NOW]);
    return c;
  }),
);

// 2. menu_list as the anonymous visitor
for (const c of conns) {
  await c.query("set role anon");
  await c.query("select set_config('request.jwt.claims', '{\"role\":\"anon\"}', false)");
}
const SEARCHES = ["adobo", "rice", "perf dish 1", "egg", "turon", "iced"];
const menu = await runConcurrently(conns, MENU_CALLS, async (c) => {
  const r = Math.random();
  const params = r < 0.5 ? [null, null] : r < 0.8 ? [null, pick(categories)] : [pick(SEARCHES), null];
  await c.query("select * from public.menu_list($1, $2)", params);
});

// 3. place_order, each call by its own customer
for (const c of conns) await c.query("reset role");
const order = await runConcurrently(conns, ORDER_CALLS, async (c, i) => {
  const lineCount = 1 + Math.floor(Math.random() * 3);
  const chosen = new Set(Math.random() < 0.5 ? [extraRice] : []);
  while (chosen.size < lineCount) chosen.add(pick(dishes));
  const lines = [...chosen].map((id) => ({ dish_id: id, quantity: 1 + Math.floor(Math.random() * 2) }));
  await c.query("begin");
  try {
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: users[i], role: "authenticated" })]);
    await c.query("select * from public.place_order($1::jsonb, null, 'counter', null, $2::uuid)", [JSON.stringify(lines), randomUUID()]);
    await c.query("commit");
  } catch (error) {
    await c.query("rollback");
    throw error;
  }
});
await Promise.all(conns.map((c) => c.end()));

const m = summary(menu.times);
const o = summary(order.times);
console.log(`NFR-01 (local Postgres 16): ${total} dishes, ${CLIENTS} concurrent clients`);
console.log(`  menu_list    ${menu.times.length} calls: ${m.text}`);
console.log(`  place_order  ${order.times.length} calls: ${o.text}`);
const errors = [...menu.errors, ...order.errors];
if (errors.length > 0) {
  console.log(`  ${errors.length} calls failed, e.g. ${errors[0]}`);
  process.exit(1);
}
console.log(`  target: p95 under ${TARGET_MS} ms for both -> ${m.p95 < TARGET_MS && o.p95 < TARGET_MS ? "PASS" : "FAIL"}`);
if (m.p95 >= TARGET_MS || o.p95 >= TARGET_MS) process.exit(1);
