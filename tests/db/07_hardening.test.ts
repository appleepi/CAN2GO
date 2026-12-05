/**
 * Phase 7 database tests: the RLS and privilege audit (NFR-02, BR-5, plan §12),
 * clearing demo data (/staff/data, §6, D-88), the activity log viewer
 * (/staff/activity, §9, incl. report.run rows) and the admin re-check after the
 * lock in admin_set_role / admin_set_active (the race itself is in 08_races).
 *
 * The audit tests read the system catalogs and fail when a public table has RLS
 * off, anon has any table privilege, an API role can write a table directly
 * beyond the column allowlist, a function has no fixed search_path, or an API
 * role can execute a function outside the allowlists below. Adding a name to an
 * allowlist is a security decision: say why in docs/DECISIONS.md.
 * `npm run audit:rls` prints the same facts for a person to read.
 *
 * Every other test runs in one transaction that is rolled back.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, actAsServiceRole, actAsSuperuser, connect, createUser, sqlError, withRollback, type SignupMeta } from "./helpers";

const SEED_SQL = readFileSync(path.join(__dirname, "../../supabase/seed.sql"), "utf8");
const MENU_SEED_SQL = SEED_SQL.split("-- ==== DEMO CUSTOMERS AND ORDERS (Phase 3) ====")[0];

let client: pg.Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.end();
});

/** Every table in public (13 since Phase 5). A new table must be added here on purpose. */
const TABLES = [
  "activity_log", "categories", "credit_accounts", "customer_notes", "customers", "daily_counters",
  "menu_items", "notifications", "order_items", "orders", "payments", "profiles", "settings",
];

/**
 * The only direct writes an API role has: a signed-in user editing their own
 * name and contact details, and marking their own notifications read. RLS
 * limits each to the user's own row; guard triggers protect the rest (§9 rule 4).
 */
const AUTHENTICATED_COLUMN_WRITES = [
  "customers.full_name:UPDATE",
  "customers.mobile:UPDATE",
  "customers.student_no:UPDATE",
  "notifications.read_at:UPDATE",
  "profiles.full_name:UPDATE",
];

/**
 * Functions anonymous visitors may call: the public menu and canteen status
 * (no customer data), "now"/"today", pure formatting helpers, and the role
 * helpers that RLS policies call for every role (§9 rule 2).
 */
const ANON_FUNCTIONS = [
  "cancel_reason_text", "canteen_info", "canteen_now", "canteen_status", "canteen_today", "current_app_role",
  "current_customer_id", "dish_availability", "is_admin", "is_staff", "like_pattern", "menu_categories",
  "menu_list", "normalize_ph_mobile",
];

/** Functions signed-in users may call (besides ANON_FUNCTIONS). Each checks the caller inside. */
const AUTHENTICATED_FUNCTIONS = [
  "admin_activity_log", "admin_anonymize_customer", "admin_credit_adjustment", "admin_demo_data_summary",
  "admin_list_users", "admin_save_category", "admin_save_dish", "admin_save_settings", "admin_set_active",
  "admin_set_credit_account", "admin_set_role", "can_void_payment", "cancel_my_order", "charge_order_to_credit",
  "clear_demo_data", "credit_history", "credit_summary", "customer_unpaid_orders", "mark_all_notifications_read",
  "my_orders", "order_payment_status", "own_account_status", "place_order", "record_credit_payment", "record_order_payment", "report_credit",
  "report_orders", "report_payments", "report_sales", "report_top_dishes", "require_active_account", "search_customers",
  "set_dish_availability", "set_ordering_paused", "staff_cancel_order", "staff_customer_detail",
  "staff_dashboard", "staff_hand_over", "staff_menu_list", "staff_order_detail", "staff_orders",
  "staff_payment_entries", "staff_payment_totals", "staff_set_customer_note", "staff_set_order_status",
  "update_my_profile", "void_payment",
];

/** Internal helpers and trigger functions: no API role may call them. */
const INTERNAL_FUNCTIONS = [
  "activity_log_append_only", "credit_accounts_guard", "credit_available", "credit_balances", "credit_figures",
  "customers_guard", "demo_data_caller_ok", "handle_new_user", "log_report_run", "menu_tables_guard",
  "minutes_1", "new_order_code", "notifications_guard", "order_is_settled", "order_tables_guard", "orders_guard",
  "orders_notify", "payments_guard", "payments_notify", "peso_text", "profiles_guard", "report_check",
  "return_order_servings",
];

const USER_FUNCTIONS_SQL = `
  select distinct p.proname::text as name, p.oid
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  left join pg_depend d on d.objid = p.oid and d.deptype = 'e'
  where n.nspname = 'public' and d.objid is null`;

describe("RLS and privilege audit (NFR-02, BR-5, §12)", () => {
  it("has exactly the known tables in public, every one with RLS enabled", async () => {
    const { rows } = await client.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`,
    );
    expect(rows.map((r) => r.relname)).toEqual(TABLES);
    expect(rows.filter((r) => !r.relrowsecurity).map((r) => r.relname)).toEqual([]);
  });

  it("has at least one policy on every table an API role can read", async () => {
    const { rows } = await client.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p')
         and (has_table_privilege('authenticated', c.oid, 'select') or has_table_privilege('anon', c.oid, 'select')
              or has_any_column_privilege('authenticated', c.oid, 'select'))
         and not exists (select 1 from pg_policy p where p.polrelid = c.oid)`,
    );
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it("has no views in public (a view would bypass RLS unless security_invoker)", async () => {
    const { rows } = await client.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('v', 'm')`,
    );
    expect(rows).toEqual([]);
  });

  it("gives anon no privilege on any table or column (the public menu goes through functions)", async () => {
    const tables = await client.query(
      `select table_name, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon', 'PUBLIC')`,
    );
    expect(tables.rows).toEqual([]);
    const columns = await client.query(
      `select table_name, column_name, privilege_type from information_schema.column_privileges
       where table_schema = 'public' and grantee in ('anon', 'PUBLIC')`,
    );
    expect(columns.rows).toEqual([]);
  });

  it("gives authenticated SELECT on tables and only the allowlisted column UPDATEs; no INSERT, DELETE or TRUNCATE anywhere", async () => {
    const tables = await client.query<{ privilege_type: string }>(
      `select distinct privilege_type::text from information_schema.role_table_grants
       where table_schema = 'public' and grantee = 'authenticated'`,
    );
    expect(tables.rows.map((r) => r.privilege_type)).toEqual(["SELECT"]);
    const writes = await client.query<{ w: string }>(
      `select table_name || '.' || column_name || ':' || privilege_type as w from information_schema.column_privileges
       where table_schema = 'public' and grantee = 'authenticated' and privilege_type <> 'SELECT' order by 1`,
    );
    expect(writes.rows.map((r) => r.w)).toEqual(AUTHENTICATED_COLUMN_WRITES);
    for (const table of TABLES) {
      for (const priv of ["INSERT", "DELETE", "TRUNCATE"]) {
        const { rows } = await client.query<{ ok: boolean }>("select has_table_privilege('authenticated', $1, $2) as ok", [
          `public.${table}`,
          priv,
        ]);
        expect(rows[0].ok, `${priv} on ${table}`).toBe(false);
      }
    }
  });

  it("gives every function in public a fixed search_path", async () => {
    const { rows } = await client.query<{ name: string }>(
      `select f.name from (${USER_FUNCTIONS_SQL}) f join pg_proc p on p.oid = f.oid
       where not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`,
    );
    expect(rows.map((r) => r.name)).toEqual([]);
  });

  it("lets anon execute only the allowlisted public functions", async () => {
    const { rows } = await client.query<{ name: string }>(
      `select distinct name from (${USER_FUNCTIONS_SQL}) f where has_function_privilege('anon', f.oid, 'execute') order by 1`,
    );
    expect(rows.map((r) => r.name)).toEqual(ANON_FUNCTIONS);
  });

  it("lets authenticated execute only the allowlisted functions (each checks the caller)", async () => {
    const { rows } = await client.query<{ name: string }>(
      `select distinct name from (${USER_FUNCTIONS_SQL}) f
       where has_function_privilege('authenticated', f.oid, 'execute') and not has_function_privilege('anon', f.oid, 'execute')
       order by 1`,
    );
    expect(rows.map((r) => r.name)).toEqual(AUTHENTICATED_FUNCTIONS);
  });

  it("keeps internal helpers and trigger functions away from every API role", async () => {
    const { rows } = await client.query<{ name: string; api: boolean }>(
      `select distinct name, (has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute')) as api
       from (${USER_FUNCTIONS_SQL}) f where not has_function_privilege('authenticated', f.oid, 'execute') order by 1`,
    );
    expect(rows.map((r) => r.name)).toEqual(INTERNAL_FUNCTIONS);
  });

  it("puts only orders and notifications in the Realtime publication (§8.4; payments stay out, D-57)", async () => {
    const { rows } = await client.query<{ tablename: string }>(
      "select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' order by 1",
    );
    expect(rows.map((r) => r.tablename)).toEqual(["notifications", "orders"]);
  });

  it("keeps menu-photos as the only bucket, public to read and written by admins only (§9 rule 5)", async () => {
    const buckets = await client.query("select id, public from storage.buckets order by id");
    expect(buckets.rows).toEqual([{ id: "menu-photos", public: true }]);
    const { rows } = await client.query<{ policyname: string; cmd: string; roles: string; expr: string }>(
      `select policyname::text, cmd::text, roles::text, coalesce(qual, '') || ' ' || coalesce(with_check, '') as expr
       from pg_policies where schemaname = 'storage' and tablename = 'objects' order by policyname`,
    );
    const writes = rows.filter((r) => r.cmd !== "SELECT");
    expect(writes.map((r) => r.cmd).sort()).toEqual(["DELETE", "INSERT", "UPDATE"]);
    for (const w of writes) {
      expect(w.roles).toBe("{authenticated}");
      expect(w.expr).toContain("is_admin()");
      expect(w.expr).toContain("menu-photos");
    }
  });
});

// Shared fixtures for the admin tools ------------------------------------------------------------

function signup(name: string): SignupMeta {
  return { full_name: name, customer_type: "student", privacy_consent: true, privacy_notice_version: "v1" };
}

type Cast = { admin: string; staff: string; customer: string };

async function cast(c: pg.Client): Promise<Cast> {
  return {
    admin: await createUser(c, { email: "owner@example.com", meta: signup("Demo Owner"), role: "admin" }),
    staff: await createUser(c, { email: "crew@example.com", meta: signup("Kent Cruz"), role: "staff" }),
    customer: await createUser(c, { email: "ana@example.com", meta: signup("Ana Reyes") }),
  };
}

/** A REAL (not demo) picked-up order for `userId`'s customer, with one line of `dishName`, paid in cash. */
async function realPaidOrder(c: pg.Client, userId: string, dishName: string) {
  const { rows } = await c.query<{ id: string; customer_id: string }>(
    `with cust as (select id from public.customers where user_id = $1),
          dish as (select id, name, price from public.menu_items where name = $2),
          n as (insert into public.daily_counters as d (day, last_pickup_no) values (public.canteen_today(), 1)
                on conflict (day) do update set last_pickup_no = d.last_pickup_no + 1 returning last_pickup_no)
     insert into public.orders (code, order_day, pickup_no, customer_id, status, total, client_request_id,
                                placed_at, accepted_at, ready_at, completed_at)
     select public.new_order_code(), public.canteen_today(), n.last_pickup_no, cust.id, 'completed', dish.price,
            gen_random_uuid(), now(), now(), now(), now()
     from cust, dish, n
     returning id, customer_id`,
    [userId, dishName],
  );
  const order = rows[0];
  await c.query(
    `insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity)
     select $1, id, name, price, 1 from public.menu_items where name = $2`,
    [order.id, dishName],
  );
  await c.query(
    `insert into public.payments (order_id, customer_id, kind, method, amount, cash_received)
     select id, customer_id, 'order_payment', 'cash', total, total from public.orders where id = $1`,
    [order.id],
  );
  return order;
}

type ClearResult = {
  deleted: Record<string, number>;
  kept: Record<string, number>;
  photo_paths: string[];
};

async function demoCounts(c: pg.Client) {
  const { rows } = await c.query<{ s: Record<string, number> }>("select public.admin_demo_data_summary() as s");
  return rows[0].s;
}

// clear_demo_data (/staff/data, D-88) ------------------------------------------------------------

describe("clear_demo_data (/staff/data, §6, §9 seed note, D-88)", () => {
  it("is for admins (and the secret key / a direct SQL session): staff, customers and anon are refused", async () => {
    await withRollback(client, async (c) => {
      const who = await cast(c);
      for (const id of [who.staff, who.customer]) {
        await actAs(c, id);
        expect(await sqlError(c, "select public.clear_demo_data()")).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });
        expect(await sqlError(c, "select public.admin_demo_data_summary()")).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });
      }
      await actAs(c, null);
      expect((await sqlError(c, "select public.clear_demo_data()"))?.code).toBe("42501");
      expect((await sqlError(c, "select public.admin_demo_data_summary()"))?.code).toBe("42501");
      // the secret key (service_role claims) is allowed
      await actAsServiceRole(c);
      const { rows } = await c.query<{ r: ClearResult }>("select public.clear_demo_data() as r");
      expect(rows[0].r.deleted.orders).toBe(0);
    });
  });

  it("removes every demo row of the full seed in a safe order, logs demo.clear, and the seed loads again afterwards", async () => {
    await withRollback(client, async (c) => {
      await c.query(SEED_SQL);
      const who = await cast(c);
      await actAs(c, who.admin);
      const before = await demoCounts(c);
      expect(before).toMatchObject({ categories: 7, dishes: 32, customers: 12, credit_accounts: 3 });
      expect(before.orders).toBeGreaterThan(80);
      expect(before.payments).toBeGreaterThan(70);

      const { rows } = await c.query<{ r: ClearResult }>("select public.clear_demo_data() as r");
      const r = rows[0].r;
      expect(r.deleted).toEqual({
        categories: 7, dishes: 32, customers: 12, credit_accounts: 3, orders: before.orders, payments: before.payments,
      });
      expect(r.kept).toEqual({ customers: 0, dishes: 0, categories: 0 });
      expect(r.photo_paths).toEqual([]);
      expect(await demoCounts(c)).toEqual({ categories: 0, dishes: 0, customers: 0, credit_accounts: 0, orders: 0, payments: 0 });

      await actAsSuperuser(c);
      const left = await c.query(
        `select (select count(*) from public.order_items)::int as lines, (select count(*) from public.notifications)::int as notes,
                (select count(*) from public.daily_counters)::int as counters, (select count(*) from public.settings)::int as settings`,
      );
      expect(left.rows[0]).toEqual({ lines: 0, notes: 0, counters: 0, settings: 1 });
      const log = await c.query("select actor_id, details from public.activity_log where action = 'demo.clear'");
      expect(log.rows).toHaveLength(1);
      expect(log.rows[0].actor_id).toBe(who.admin);
      expect(log.rows[0].details.deleted.dishes).toBe(32);

      // a second run finds nothing; the seed can be loaded again
      await actAs(c, who.admin);
      const again = await c.query<{ r: ClearResult }>("select public.clear_demo_data() as r");
      expect(Object.values(again.rows[0].r.deleted).every((n) => n === 0)).toBe(true);
      await actAsSuperuser(c);
      await c.query(SEED_SQL);
      await actAs(c, who.admin);
      expect((await demoCounts(c)).dishes).toBe(32);
    });
  });

  it("keeps anything real: a demo dish a real order used stays (with its category), the real order and its payment stay", async () => {
    await withRollback(client, async (c) => {
      await c.query(SEED_SQL);
      const who = await cast(c);
      const real = await realPaidOrder(c, who.customer, "Leche flan");
      // a real (staff-added) dish in a demo category keeps that category too
      await c.query(
        `insert into public.menu_items (category_id, name, price)
         select id, 'Buko pandan (real)', 30 from public.categories where name = 'Drinks'`,
      );

      await actAs(c, who.admin);
      const { rows } = await c.query<{ r: ClearResult }>("select public.clear_demo_data() as r");
      expect(rows[0].r.kept).toEqual({ customers: 0, dishes: 1, categories: 2 });
      expect(rows[0].r.deleted.dishes).toBe(31);
      expect(rows[0].r.deleted.categories).toBe(5);

      await actAsSuperuser(c);
      const left = await c.query(
        `select (select string_agg(name, ', ' order by name) from public.menu_items) as dishes,
                (select string_agg(name, ', ' order by name) from public.categories) as categories,
                (select count(*) from public.orders where id = $1)::int as order_kept,
                (select count(*) from public.order_items where order_id = $1)::int as lines_kept,
                (select count(*) from public.payments where order_id = $1)::int as payment_kept,
                (select count(*) from public.daily_counters)::int as counters`,
        [real.id],
      );
      expect(left.rows[0]).toEqual({
        dishes: "Buko pandan (real), Leche flan",
        categories: "Desserts, Drinks",
        order_kept: 1,
        lines_kept: 1,
        payment_kept: 1,
        counters: 1,
      });
    });
  });

  it("takes a staff member's practice payment on a demo order with the order (it is part of the demo)", async () => {
    await withRollback(client, async (c) => {
      await c.query(SEED_SQL);
      const who = await cast(c);
      // a placed demo order of today, settled by staff through the normal RPC (a non-demo ledger row)
      const { rows: orders } = await c.query<{ id: string; total: string }>(
        `select o.id, o.total from public.orders o where o.is_demo and o.status = 'pending'
           and not exists (select 1 from public.payments p where p.order_id = o.id) limit 1`,
      );
      await c.query("select set_config('app.now_override', $1, true)", [
        (await c.query("select (canteen_today() + time '11:30')::text || '+08' as t")).rows[0].t,
      ]);
      await actAs(c, who.staff);
      await c.query("select public.record_order_payment($1, 'cash', $2, null, $2, null)", [orders[0].id, orders[0].total]);
      await actAsSuperuser(c);
      const practice = await c.query<{ id: string; is_demo: boolean }>("select id, is_demo from public.payments where order_id = $1", [
        orders[0].id,
      ]);
      expect(practice.rows[0].is_demo).toBe(false);

      await actAs(c, who.admin);
      await c.query("select public.clear_demo_data()");
      await actAsSuperuser(c);
      expect((await c.query("select count(*)::int as n from public.payments where id = $1", [practice.rows[0].id])).rows[0].n).toBe(0);
    });
  });

  it("does not open the ledger: real entries stay undeletable, even with the clearing flag set by hand", async () => {
    await withRollback(client, async (c) => {
      await c.query(MENU_SEED_SQL);
      const who = await cast(c);
      const real = await realPaidOrder(c, who.customer, "Leche flan");
      await c.query("select set_config('can2go.clearing_demo', 'on', true)");
      expect(await sqlError(c, "delete from public.payments where order_id = $1", [real.id])).toMatchObject({
        code: "42501",
        message: "PAYMENTS_APPEND_ONLY",
      });
      // API roles are refused before the flag is looked at
      await actAs(c, who.admin);
      expect((await sqlError(c, "delete from public.payments where order_id = $1", [real.id]))?.code).toBe("42501");
    });
  });
});

// admin_activity_log (/staff/activity) ----------------------------------------------------------

type LogRow = {
  id: string;
  actor_name: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  subject: string | null;
  details: Record<string, unknown>;
  total_count: string;
};

const LOG = "select * from public.admin_activity_log($1, $2::date, $3::date, $4, $5)";

describe("admin_activity_log (/staff/activity, §9; backlog: report.run rows)", () => {
  it("is admin only", async () => {
    await withRollback(client, async (c) => {
      const who = await cast(c);
      await actAs(c, who.staff);
      expect(await sqlError(c, LOG, [null, null, null, 50, 0])).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });
      await actAs(c, who.customer);
      expect(await sqlError(c, LOG, [null, null, null, 50, 0])).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });
      await actAs(c, null);
      expect((await sqlError(c, LOG, [null, null, null, 50, 0]))?.code).toBe("42501");
    });
  });

  it("lists who ran which report for which range (report.run), with the staff member's name", async () => {
    await withRollback(client, async (c) => {
      const who = await cast(c);
      await actAs(c, who.staff);
      await c.query("select * from public.report_sales('2026-11-23', '2026-11-29')");
      await c.query("select * from public.report_credit()");
      await actAs(c, who.admin);
      const today = (await c.query<{ d: string }>("select ((now() at time zone 'Asia/Manila')::date)::text as d")).rows[0].d;
      const { rows } = await c.query<LogRow>(LOG, ["report.run", today, today, 50, 0]);
      expect(rows.map((r) => [r.actor_name, r.subject, r.details])).toEqual([
        ["Kent Cruz", "credit", { from: null, to: null }],
        ["Kent Cruz", "sales", { from: "2026-11-23", to: "2026-11-29" }],
      ]);
      expect(rows.every((r) => r.total_count === "2")).toBe(true);
    });
  });

  it("names what each entry is about: the order code, dish, category, customer or account", async () => {
    await withRollback(client, async (c) => {
      await c.query(MENU_SEED_SQL);
      const who = await cast(c);
      const dish = (await c.query("select id from public.menu_items where name = 'Leche flan'")).rows[0].id;
      const customer = (await c.query("select id from public.customers where user_id = $1", [who.customer])).rows[0].id;
      await actAs(c, who.staff);
      await c.query("select public.set_dish_availability($1, false, null)", [dish]);
      await c.query("select public.staff_set_customer_note($1, 'Pays on Fridays')", [customer]);
      await actAs(c, who.admin);
      await c.query("select public.admin_set_role($1, 'admin')", [who.staff]);
      const { rows } = await c.query<LogRow>(LOG, [null, null, null, 10, 0]);
      expect(rows.map((r) => [r.action, r.subject])).toEqual([
        ["user.set_role", "Kent Cruz"],
        ["customer.note_saved", "Ana Reyes"],
        ["dish.set_availability", "Leche flan"],
      ]);
      // the log itself keeps IDs only (D-24); the note text is never in it
      expect(JSON.stringify(rows)).not.toContain("Pays on Fridays");
    });
  });

  it("filters by Manila day and pages newest first, with the total for the pager", async () => {
    await withRollback(client, async (c) => {
      const who = await cast(c);
      // 7 rows today, 1 row yesterday (Manila)
      await c.query(
        `insert into public.activity_log (action, entity, entity_id, created_at)
         select 'test.row', 'test', g::text, now() from generate_series(1, 7) g`,
      );
      await c.query(
        "insert into public.activity_log (action, entity, entity_id, created_at) values ('test.row', 'test', 'old', now() - interval '1 day')",
      );
      await actAs(c, who.admin);
      const today = (await c.query<{ d: string }>("select ((now() at time zone 'Asia/Manila')::date)::text as d")).rows[0].d;
      const page2 = await c.query<LogRow>(LOG, ["test.row", today, today, 3, 3]);
      expect(page2.rows.map((r) => r.entity_id)).toEqual(["4", "3", "2"]);
      expect(page2.rows[0].total_count).toBe("7");
      const all = await c.query<LogRow>(LOG, ["test.row", null, null, 50, 0]);
      expect(all.rows).toHaveLength(8);
      expect(all.rows.at(-1)?.entity_id).toBe("old");
      expect(await sqlError(c, LOG, [null, today, "2000-01-01", 50, 0])).toMatchObject({ code: "22023", message: "INVALID_RANGE" });
    });
  });
});

// admin_set_role / admin_set_active: the role is checked again after the lock ------------------------

describe("admin_set_role / admin_set_active re-check the caller after locking the admins (race in 08_races)", () => {
  it("an admin who was demoted earlier in the same session gets ADMIN_ONLY; the last admin is still protected", async () => {
    await withRollback(client, async (c) => {
      const who = await cast(c);
      const second = await createUser(c, { email: "second@example.com", meta: signup("Second Owner"), role: "admin" });
      await actAs(c, who.admin);
      await c.query("select public.admin_set_role($1, 'staff')", [second]);
      await actAs(c, second);
      expect(await sqlError(c, "select public.admin_set_role($1, 'staff')", [who.admin])).toMatchObject({ message: "ADMIN_ONLY" });
      expect(await sqlError(c, "select public.admin_set_active($1, false)", [who.admin])).toMatchObject({ message: "ADMIN_ONLY" });
      await actAs(c, who.admin);
      expect(await sqlError(c, "select public.admin_set_role($1, 'staff')", [who.admin])).toMatchObject({ message: "LAST_ADMIN" });
    });
  });
});
