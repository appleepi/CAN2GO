/**
 * Final review fixes (D-99 to D-101), migration 20261127230000_review_fixes.sql.
 *
 * 1. Available credit never goes above the limit: a negative balance (a voided
 *    charge that was already paid, D-73) adds nothing. FR-05, BR-4, §8.3.
 * 2. A deleted (anonymized) or deactivated account can't write its details
 *    back, mark notifications read, order or cancel. §5.1, §9, §12 (Data
 *    Privacy Act), NFR-02.
 * 3. customer_unpaid_orders(): picked-up orders whose settlement was voided
 *    and not collected again. FR-05, D-69.
 *
 * Every test runs in one transaction that is rolled back, with the menu seed
 * loaded inside it. "Now" is pinned: Tuesday 1 Dec 2026, 11:30 AM in Manila.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, actAsSuperuser, connect, createUser, sqlError, withRollback, type SignupMeta } from "./helpers";

const SEED_SQL = readFileSync(path.join(__dirname, "../../supabase/seed.sql"), "utf8");
const MENU_SEED_SQL = SEED_SQL.split("-- ==== DEMO CUSTOMERS AND ORDERS (Phase 3) ====")[0];
const NOW = "2026-12-01 11:30:00+08";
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

type Cast = { admin: string; staff: string; a: string; b: string };
type Order = { id: string; code: string; status: string; total: string };

const PLACE = "select * from public.place_order($1::jsonb, null, $2::public.payment_preference, null, $3::uuid)";
const SET_STATUS = "select * from public.staff_set_order_status($1, $2::public.order_status, $3::public.order_status)";
const HAND_OVER = "select public.staff_hand_over($1, $2::public.order_status, $3::public.payment_method, $4, $5, $6, $7) as result";
const PAY = "select * from public.record_order_payment($1, $2::public.payment_method, $3, $4, $5, $6)";
const CREDIT_PAY = "select * from public.record_credit_payment($1, $2, $3::public.payment_method, $4, $5, $6)";
const SET_ACCOUNT = "select * from public.admin_set_credit_account($1, $2, $3)";
const VOID = "select * from public.void_payment($1, $2)";
const SUMMARY = "select balance, reserved, available from public.credit_summary($1)";
const UNPAID = "select code, total from public.customer_unpaid_orders($1)";
const UPDATE_PROFILE = "select public.update_my_profile($1, $2, $3)";
const ANONYMIZE = "select public.admin_anonymize_customer($1)";

let dishIds = new Map<string, string>();

async function setup(c: pg.Client): Promise<Cast> {
  await c.query(MENU_SEED_SQL);
  await c.query("select set_config('app.now_override', $1, true)", [NOW]);
  const { rows } = await c.query<{ id: string; name: string }>("select id, name from public.menu_items");
  dishIds = new Map(rows.map((r) => [r.name, r.id]));
  return {
    admin: await createUser(c, { email: "owner@example.com", meta: signup("Demo Owner"), role: "admin" }),
    staff: await createUser(c, { email: "crew@example.com", meta: signup("Kent Cruz"), role: "staff" }),
    a: await createUser(c, { email: "franco@example.com", meta: signup("Franco Villanueva") }),
    b: await createUser(c, { email: "ben@example.com", meta: signup("Ben Tan") }),
  };
}

function lines(items: [string, number][]) {
  return JSON.stringify(
    items.map(([name, quantity]) => {
      const id = dishIds.get(name);
      if (!id) throw new Error(`no dish ${name}`);
      return { dish_id: id, quantity };
    }),
  );
}

async function customerId(c: pg.Client, userId: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>("select id from public.customers where user_id = $1", [userId]);
  return rows[0].id;
}

/** place_order as whoever the transaction is acting as. */
async function place(c: pg.Client, items: [string, number][], pref: "counter" | "credit" = "counter"): Promise<Order> {
  const { rows } = await c.query<Order>(PLACE, [lines(items), pref, randomUUID()]);
  return rows[0];
}

async function placeError(c: pg.Client, items: [string, number][], pref: "counter" | "credit" = "counter") {
  return sqlError(c, PLACE, [lines(items), pref, randomUUID()]);
}

/** Customer `userId` places the order; staff take it to Ready and hand it over with `method`. */
async function pickedUp(c: pg.Client, who: Cast, userId: string, items: [string, number][], method: "cash" | "credit", pref: "counter" | "credit" = "counter") {
  await actAs(c, userId);
  const o = await place(c, items, pref);
  await actAs(c, who.staff);
  await c.query(SET_STATUS, [o.id, "pending", "processing"]);
  await c.query(SET_STATUS, [o.id, "processing", "ready"]);
  await c.query(HAND_OVER, [o.id, "ready", method, method === "cash" ? o.total : null, null, method === "cash" ? o.total : null, null]);
  await actAsSuperuser(c);
  return o;
}

async function settlementOf(c: pg.Client, orderId: string): Promise<string> {
  await actAsSuperuser(c);
  const { rows } = await c.query<{ id: string }>(
    "select id from public.payments where order_id = $1 and kind in ('order_payment', 'credit_charge') and voided_at is null",
    [orderId],
  );
  return rows[0].id;
}

async function summaryAs(c: pg.Client, actor: string, customer: string | null) {
  await actAs(c, actor);
  const { rows } = await c.query(SUMMARY, [customer]);
  await actAsSuperuser(c);
  return rows[0];
}

/** A notification for the user, written as the trigger would (superuser). */
async function addNotification(c: pg.Client, userId: string) {
  await actAsSuperuser(c);
  await c.query("insert into public.notifications (user_id, kind, title, body) values ($1, 'credit_payment', 'Payment received: ₱10.00', 'Balance: ₱0.00.')", [userId]);
}

/** Direct UPDATEs a signed-in user might try through the API; returns how many rows each changed. */
async function directWrites(c: pg.Client, userId: string) {
  const customers = await c.query("update public.customers set full_name = 'Franco Back', mobile = '09170000011' where user_id = $1", [userId]);
  const profiles = await c.query("update public.profiles set full_name = 'Franco Back' where id = $1", [userId]);
  const notes = await c.query("update public.notifications set read_at = now() where user_id = $1", [userId]);
  return { customers: customers.rowCount, profiles: profiles.rowCount, notifications: notes.rowCount };
}

// 1. Available credit ------------------------------------------------------------------------------

describe("available credit = max(0, limit - max(balance, 0) - reserved) (D-99, FR-05, §8.3)", () => {
  it("credit_available: a negative balance adds nothing; reserved and a positive balance still count; suspended = 0", async () => {
    const { rows } = await client.query(
      `select public.credit_available(500, 'active', -100, 0) as refund,
              public.credit_available(500, 'active', -100, 80) as refund_reserved,
              public.credit_available(500, 'active', 100, 50) as normal,
              public.credit_available(100, 'active', 300, 0) as over,
              public.credit_available(500, 'suspended', -100, 0) as suspended`,
    );
    expect(rows[0]).toEqual({ refund: "500.00", refund_reserved: "420.00", normal: "350.00", over: "0.00", suspended: "0.00" });
  });

  it("limit ₱500, charge ₱100, credit payment ₱100, void the charge: balance -₱100.00, available ₱500.00; ₱550 refused, ₱500 accepted", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const a = await customerId(c, who.a);
      await actAs(c, who.admin);
      await c.query(SET_ACCOUNT, [a, "500.00", "active"]);

      const charged = await pickedUp(c, who, who.a, [["Iced tea", 5]], "credit", "credit");
      expect(charged.total).toBe("100.00");
      await actAs(c, who.staff);
      await c.query(CREDIT_PAY, [a, "100.00", "cash", null, null, null]);
      const charge = await settlementOf(c, charged.id);
      await actAs(c, who.staff);
      await c.query(VOID, [charge, "Charged the wrong customer"]);

      // the balance stays visible as it is (D-73); available stops at the limit
      expect(await summaryAs(c, who.admin, a)).toEqual({ balance: "-100.00", reserved: "0.00", available: "500.00" });
      expect(await summaryAs(c, who.a, null)).toEqual({ balance: "-100.00", reserved: "0.00", available: "500.00" });

      // the credit report says the same
      await actAs(c, who.admin);
      const report = (await c.query("select public.report_credit() as r")).rows[0].r;
      expect(report.rows).toHaveLength(1);
      expect(report.rows[0]).toMatchObject({ balance: -100, available: 500 });
      expect(report.totals).toMatchObject({ outstanding: 0, available: 500 });

      // place_order: ₱550 is more than the ₱500 limit
      await actAs(c, who.a);
      expect(await placeError(c, [["Chicken adobo with rice", 6], ["Iced tea", 5]], "credit")).toEqual({
        code: "P0001",
        message: "NOT_ENOUGH_CREDIT:500.00",
      });
      // exactly the limit is fine, and then nothing is left
      const big = await place(c, [["Chicken adobo with rice", 4], ["Iced tea", 10]], "credit");
      expect(big.total).toBe("500.00");
      expect(await summaryAs(c, who.a, null)).toEqual({ balance: "-100.00", reserved: "500.00", available: "0.00" });
    });
  });

  it("charging at the counter uses the same rule: a ₱550 pay-at-the-counter order can't be charged to a ₱500 account at -₱100", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const a = await customerId(c, who.a);
      await actAs(c, who.admin);
      await c.query(SET_ACCOUNT, [a, "500.00", "active"]);
      const charged = await pickedUp(c, who, who.a, [["Iced tea", 5]], "credit");
      await actAs(c, who.staff);
      await c.query(CREDIT_PAY, [a, "100.00", "cash", null, null, null]);
      const charge = await settlementOf(c, charged.id);
      await actAs(c, who.staff);
      await c.query(VOID, [charge, "Charged the wrong customer"]);

      await actAs(c, who.a);
      const o = await place(c, [["Chicken adobo with rice", 6], ["Iced tea", 5]]);
      await actAs(c, who.staff);
      await c.query(SET_STATUS, [o.id, "pending", "processing"]);
      await c.query(SET_STATUS, [o.id, "processing", "ready"]);
      expect((await sqlError(c, HAND_OVER, [o.id, "ready", "credit", null, null, null, null]))?.message).toBe("NOT_ENOUGH_CREDIT:500.00");
      expect((await sqlError(c, "select * from public.charge_order_to_credit($1, null)", [o.id]))?.message).toBe("NOT_ENOUGH_CREDIT:500.00");
      expect((await c.query("select status from public.orders where id = $1", [o.id])).rows[0].status).toBe("ready");
    });
  });
});

// 2. Deleted and deactivated accounts ------------------------------------------------------------------

describe("a deleted or deactivated account can't write its details back (D-100, §5.1, §12, NFR-02)", () => {
  it("own_account_status: active, inactive, deleted; signed-in users only", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const status = async (userId: string) => {
        await actAs(c, userId);
        const { rows } = await c.query("select public.own_account_status() as s");
        await actAsSuperuser(c);
        return rows[0].s;
      };
      expect(await status(who.a)).toBe("active");
      expect(await status(randomUUID())).toBeNull();
      await actAs(c, who.admin);
      await c.query("select public.admin_set_active($1, false)", [who.b]);
      expect(await status(who.b)).toBe("inactive");
      await actAs(c, who.admin);
      await c.query(ANONYMIZE, [await customerId(c, who.a)]);
      expect(await status(who.a)).toBe("deleted");
    });
    const { rows } = await client.query(
      `select f, r.role, has_function_privilege(r.role, f, 'execute') as ok
         from (values ('public.own_account_status()'), ('public.require_active_account()'),
                      ('public.customer_unpaid_orders(uuid)')) fn(f),
              (values ('anon'), ('authenticated'), ('public')) r(role)`,
    );
    for (const row of rows) expect(row.ok, `${row.role} ${row.f}`).toBe(row.role === "authenticated");
  });

  it("an active customer still edits their details and marks notifications read (no regression)", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await addNotification(c, who.a);
      await actAs(c, who.a);
      await c.query(UPDATE_PROFILE, ["Franco V. Villanueva", "0917 000 0012", null]);
      expect((await c.query("select public.mark_all_notifications_read() as n")).rows[0].n).toBe(1);
      expect(await directWrites(c, who.a)).toEqual({ customers: 1, profiles: 1, notifications: 1 });
      await actAsSuperuser(c);
      expect((await c.query("select full_name, mobile from public.customers where user_id = $1", [who.a])).rows[0]).toEqual({
        full_name: "Franco Back",
        mobile: "+639170000011",
      });
    });
  });

  it("after admin_anonymize_customer: update_my_profile and direct UPDATEs fail, the row still reads Deleted customer, ordering is refused", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const a = await customerId(c, who.a);
      await addNotification(c, who.a);
      await actAs(c, who.admin);
      await c.query(ANONYMIZE, [a]);

      // the old sign-in (its JWT is still valid until it expires)
      for (const reactivated of [false, true]) {
        if (reactivated) {
          // even if an admin switches the sign-in back on by mistake
          await actAs(c, who.admin);
          await c.query("select public.admin_set_active($1, true)", [who.a]);
        }
        await actAs(c, who.a);
        expect(await sqlError(c, UPDATE_PROFILE, ["Franco Villanueva", "09170000011", null])).toEqual({ code: "42501", message: "ACCOUNT_DELETED" });
        expect(await sqlError(c, "select public.mark_all_notifications_read()")).toEqual({ code: "42501", message: "ACCOUNT_DELETED" });
        expect(await directWrites(c, who.a)).toEqual({ customers: 0, profiles: 0, notifications: 0 });
        expect(await placeError(c, [["Turon", 1]])).toEqual({ code: "42501", message: "NOT_A_CUSTOMER" });
        expect(await placeError(c, [["Turon", 1]], "credit")).toEqual({ code: "42501", message: "NOT_A_CUSTOMER" });
        expect(await sqlError(c, "select * from public.cancel_my_order('C2G-AAAAAA')")).toEqual({ code: "42501", message: "NOT_A_CUSTOMER" });
        expect((await c.query("select count(*)::int as n from public.customer_unpaid_orders(null)")).rows[0].n).toBe(0);
      }

      await actAsSuperuser(c);
      expect((await c.query("select full_name, email, mobile, student_no from public.customers where id = $1", [a])).rows[0]).toEqual({
        full_name: "Deleted customer",
        email: null,
        mobile: null,
        student_no: null,
      });
      expect((await c.query("select full_name from public.profiles where id = $1", [who.a])).rows[0].full_name).toBe("Deleted customer");
      expect((await c.query("select count(*)::int as n from public.notifications where user_id = $1 and read_at is null", [who.a])).rows[0].n).toBe(1);
    });
  });

  it("a deactivated account can't update either (ACCOUNT_INACTIVE), can't order; switched back on, it can again", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await addNotification(c, who.b);
      await actAs(c, who.admin);
      await c.query("select public.admin_set_active($1, false)", [who.b]);

      await actAs(c, who.b);
      expect(await sqlError(c, UPDATE_PROFILE, ["Ben Tan Jr", null, null])).toEqual({ code: "42501", message: "ACCOUNT_INACTIVE" });
      expect(await sqlError(c, "select public.mark_all_notifications_read()")).toEqual({ code: "42501", message: "ACCOUNT_INACTIVE" });
      expect(await directWrites(c, who.b)).toEqual({ customers: 0, profiles: 0, notifications: 0 });
      expect(await placeError(c, [["Turon", 1]])).toEqual({ code: "42501", message: "NOT_A_CUSTOMER" });
      await actAsSuperuser(c);
      expect((await c.query("select full_name from public.customers where user_id = $1", [who.b])).rows[0].full_name).toBe("Ben Tan");

      await actAs(c, who.admin);
      await c.query("select public.admin_set_active($1, true)", [who.b]);
      await actAs(c, who.b);
      await c.query(UPDATE_PROFILE, ["Ben Tan Jr", null, null]);
      expect((await place(c, [["Turon", 1]])).total).toBe("15.00");
    });
  });

  it("a deactivated staff member can't edit their own profile row either", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      await actAs(c, who.admin);
      await c.query("select public.admin_set_active($1, false)", [who.staff]);
      await actAs(c, who.staff);
      expect(await sqlError(c, UPDATE_PROFILE, ["Kent Cruz", null, null])).toEqual({ code: "42501", message: "ACCOUNT_INACTIVE" });
      expect((await c.query("update public.profiles set full_name = 'Kent' where id = $1", [who.staff])).rowCount).toBe(0);
    });
  });
});

// 3. Unpaid picked-up orders -----------------------------------------------------------------------------

describe("customer_unpaid_orders: picked-up orders whose settlement was voided (D-101, FR-05, D-69)", () => {
  it("lists a voided settlement until it is collected again; staff read anyone's, customers only their own", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const a = await customerId(c, who.a);
      const b = await customerId(c, who.b);
      const paid = await pickedUp(c, who, who.a, [["Chicken adobo with rice", 1], ["Iced tea", 1]], "cash");
      const voided = await pickedUp(c, who, who.a, [["Turon", 2]], "cash");
      await actAs(c, who.a);
      await place(c, [["Turon", 1]]); // in progress: not "unpaid" in this sense
      const settlement = await settlementOf(c, voided.id);
      await actAs(c, who.staff);
      await c.query(VOID, [settlement, "Counted twice"]);

      expect((await c.query(UNPAID, [a])).rows).toEqual([{ code: voided.code, total: "30.00" }]);
      await actAs(c, who.a);
      expect((await c.query(UNPAID, [null])).rows).toEqual([{ code: voided.code, total: "30.00" }]);
      expect((await c.query(UNPAID, [a])).rows).toHaveLength(1);
      expect(await sqlError(c, UNPAID, [b])).toEqual({ code: "42501", message: "NOT_YOUR_ACCOUNT" });
      await actAs(c, who.b);
      expect((await c.query(UNPAID, [null])).rows).toEqual([]);
      expect(paid.code).not.toBe(voided.code);

      // collected again: gone from the list
      await actAs(c, who.staff);
      await c.query(PAY, [voided.id, "cash", "30.00", null, "50.00", null]);
      expect((await c.query(UNPAID, [a])).rows).toEqual([]);
    });
  });

  it("needs a signed-in caller", async () => {
    await withRollback(client, async (c) => {
      await setup(c);
      await c.query("select set_config('request.jwt.claims', '{\"role\":\"authenticated\"}', true)");
      await c.query("set local role authenticated");
      expect(await sqlError(c, UNPAID, [null])).toEqual({ code: "42501", message: "NOT_SIGNED_IN" });
    });
  });

  it("uses Manila's day for the list (order_day is kept): an order from today is listed with today's date", async () => {
    await withRollback(client, async (c) => {
      const who = await setup(c);
      const o = await pickedUp(c, who, who.a, [["Turon", 1]], "cash");
      const s = await settlementOf(c, o.id);
      await actAs(c, who.staff);
      await c.query(VOID, [s, "Wrong amount"]);
      const { rows } = await c.query("select to_char(order_day, 'YYYY-MM-DD') as d from public.customer_unpaid_orders($1)", [await customerId(c, who.a)]);
      expect(rows).toEqual([{ d: TODAY }]);
    });
  });
});
