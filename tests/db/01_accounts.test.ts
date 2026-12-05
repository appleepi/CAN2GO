/**
 * Phase 1 database tests: profiles, customers, customer_notes, activity_log,
 * the role helpers, the sign-up trigger and the admin and staff functions.
 * §2.2 registration, NFR-02 and BR-5 (only staff and admin reach management
 * functions; plan §3, §9, §12).
 *
 * Every test runs in one transaction that is rolled back: the fixtures are
 * created as the superuser, then `actAs` switches to the user under test.
 */
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PH_MOBILE_CASES } from "@/lib/phone.cases";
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

const NOTICE = "v1";

let client: pg.Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.end();
});

/** Registration metadata, as lib/actions/auth.ts sends it. DEMO values. */
function signup(name: string, extra: Partial<SignupMeta> = {}): SignupMeta {
  return {
    full_name: name,
    customer_type: "student",
    mobile: null,
    student_no: null,
    privacy_consent: true,
    privacy_notice_version: NOTICE,
    ...extra,
  };
}

type Cast = {
  admin: string;
  staff: string;
  inactiveStaff: string;
  customerA: string;
  customerB: string;
  /** customers.id of each account */
  cust: Record<"admin" | "staff" | "inactiveStaff" | "customerA" | "customerB", string>;
  demo: string;
};

/** One of each kind of user plus a demo customer without an account. Run as the superuser. */
async function cast(c: pg.Client): Promise<Cast> {
  const admin = await createUser(c, { email: "owner@example.com", meta: signup("Demo Owner", { customer_type: "employee" }), role: "admin" });
  const staff = await createUser(c, { email: "crew@example.com", meta: signup("Demo Crew", { customer_type: "employee" }), role: "staff" });
  const inactiveStaff = await createUser(c, {
    email: "former-crew@example.com",
    meta: signup("Former Crew", { customer_type: "employee" }),
    role: "staff",
    isActive: false,
  });
  const customerA = await createUser(c, {
    email: "ana@example.com",
    meta: signup("Ana Reyes", { mobile: "0917-000-0001", student_no: "2026-00001" }),
  });
  const customerB = await createUser(c, {
    email: "ben@example.com",
    meta: signup("Ben Santos", { customer_type: "visitor", mobile: "0917 000 0002" }),
  });
  const { rows } = await c.query<{ user_id: string; id: string }>(
    "select user_id, id from public.customers where user_id = any($1)",
    [[admin, staff, inactiveStaff, customerA, customerB]],
  );
  const byUser = new Map(rows.map((r) => [r.user_id, r.id]));
  const demo = await c.query<{ id: string }>(
    `insert into public.customers (full_name, mobile, customer_type, is_demo)
     values ('Cora Villanueva', '0917 000 0003', 'employee', true) returning id`,
  );
  return {
    admin,
    staff,
    inactiveStaff,
    customerA,
    customerB,
    cust: {
      admin: byUser.get(admin)!,
      staff: byUser.get(staff)!,
      inactiveStaff: byUser.get(inactiveStaff)!,
      customerA: byUser.get(customerA)!,
      customerB: byUser.get(customerB)!,
    },
    demo: demo.rows[0].id,
  };
}

async function count(c: pg.Client, sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await c.query<{ n: string }>(`select count(*) as n from (${sql}) t`, params);
  return Number(rows[0].n);
}

describe("normalize_ph_mobile (stored as +639XXXXXXXXX, §5.1)", () => {
  it.each(PH_MOBILE_CASES)("%j -> %j", async (input, expected) => {
    const { rows } = await client.query("select public.normalize_ph_mobile($1) as m", [input]);
    expect(rows[0].m).toBe(expected);
  });
});

describe("sign-up trigger: profile + linked customer from the metadata (§5.1, §12)", () => {
  it("creates a customer profile and a customer row with the consent time and notice version", async () => {
    await withRollback(client, async (c) => {
      const before = (await c.query<{ now: Date }>("select now() as now")).rows[0].now;
      const id = await createUser(c, {
        email: "dina@example.com",
        meta: signup("  Dina Cruz ", { mobile: "0917 000 0004", student_no: " 2026-00004 " }),
      });
      const profile = await c.query("select role, full_name, is_active from public.profiles where id = $1", [id]);
      expect(profile.rows).toEqual([{ role: "customer", full_name: "Dina Cruz", is_active: true }]);

      const customer = await c.query(
        `select full_name, email, mobile, customer_type, student_no, privacy_notice_version,
                privacy_consent_at, anonymized_at, is_demo
           from public.customers where user_id = $1`,
        [id],
      );
      expect(customer.rows).toHaveLength(1);
      const row = customer.rows[0];
      expect(row).toMatchObject({
        full_name: "Dina Cruz",
        email: "dina@example.com",
        mobile: "+639170000004",
        customer_type: "student",
        student_no: "2026-00004",
        privacy_notice_version: NOTICE,
        anonymized_at: null,
        is_demo: false,
      });
      // the consent time is the sign-up transaction's time
      expect(row.privacy_consent_at).toBeInstanceOf(Date);
      expect((row.privacy_consent_at as Date).getTime()).toBe(before.getTime());
    });
  });

  it("rejects a sign-up without consent: no auth user, profile or customer is saved", async () => {
    const bad: Array<[string, Partial<SignupMeta>]> = [
      ["consent missing", { privacy_consent: undefined }],
      ["consent false", { privacy_consent: false }],
      ["consent as the string 'true'", { privacy_consent: "true" }],
      ["notice version missing", { privacy_notice_version: undefined }],
      ["notice version blank", { privacy_notice_version: "  " }],
    ];
    await withRollback(client, async (c) => {
      for (const [label, extra] of bad) {
        const meta = JSON.stringify(signup("Eli Tan", extra));
        const error = await sqlError(c, "insert into auth.users (email, raw_user_meta_data) values ('eli@example.com', $1)", [meta]);
        expect(error, label).toMatchObject({ code: "P0001", message: "PRIVACY_CONSENT_REQUIRED" });
      }
      expect(await count(c, "select 1 from auth.users where email = 'eli@example.com'")).toBe(0);
      expect(await count(c, "select 1 from public.customers where email = 'eli@example.com'")).toBe(0);
      // an empty metadata object (e.g. a user added in the dashboard) is refused too
      const empty = await sqlError(c, "insert into auth.users (email) values ('dash@example.com')");
      expect(empty?.message).toBe("PRIVACY_CONSENT_REQUIRED");
    });
  });

  it("can't be talked into a role, and drops bad optional values instead of failing", async () => {
    await withRollback(client, async (c) => {
      const id = await createUser(c, {
        email: "fay@example.com",
        meta: signup("Fay Lim", {
          role: "admin",
          is_active: false,
          customer_type: "chef",
          mobile: "12345",
          student_no: "2026-00009",
        }),
      });
      const { rows } = await c.query(
        `select p.role, p.is_active, c.customer_type, c.mobile, c.student_no
           from public.profiles p join public.customers c on c.user_id = p.id where p.id = $1`,
        [id],
      );
      // unknown type -> visitor, so the student number isn't kept either
      expect(rows).toEqual([{ role: "customer", is_active: true, customer_type: "visitor", mobile: null, student_no: null }]);
    });
  });

  it("keeps the student number only for students, and uses the email when the name is blank", async () => {
    await withRollback(client, async (c) => {
      const id = await createUser(c, {
        email: "gio@example.com",
        meta: signup("  ", { customer_type: "employee", student_no: "2026-00010" }),
      });
      const { rows } = await c.query("select full_name, customer_type, student_no from public.customers where user_id = $1", [id]);
      expect(rows).toEqual([{ full_name: "gio", customer_type: "employee", student_no: null }]);
    });
  });
});

describe("RLS matrix: profiles, customers, customer_notes, activity_log (§9)", () => {
  const TABLES = ["profiles", "customers", "customer_notes", "activity_log"] as const;

  /** Seeds one note and one log row so every table has something to hide. */
  async function seedRows(c: pg.Client, k: Cast) {
    await c.query("insert into public.customer_notes (customer_id, note, updated_by) values ($1, 'Pays on Fridays.', $2)", [
      k.cust.customerA,
      k.staff,
    ]);
    await c.query("insert into public.activity_log (actor_id, action, entity, entity_id) values ($1, 'test.seed', 'profile', $2)", [
      k.admin,
      k.customerA,
    ]);
  }

  it("has RLS enabled on every table in public", async () => {
    const { rows } = await client.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("anonymous users read none of them", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await seedRows(c, k);
      await actAs(c, null);
      for (const table of TABLES) {
        const error = await sqlError(c, `select * from public.${table}`);
        expect(error?.code, table).toBe("42501");
      }
    });
  });

  it("customer A sees only their own profile and customer row, never B's, and no notes or log", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await seedRows(c, k);
      await actAs(c, k.customerA);
      const profiles = await c.query("select id from public.profiles");
      expect(profiles.rows).toEqual([{ id: k.customerA }]);
      const customers = await c.query("select id from public.customers");
      expect(customers.rows).toEqual([{ id: k.cust.customerA }]);
      expect(await count(c, "select 1 from public.customers where id = $1", [k.cust.customerB])).toBe(0);
      expect(await count(c, "select 1 from public.profiles where id = $1", [k.customerB])).toBe(0);
      // the staff note is about A, and A still can't read it
      expect(await count(c, "select 1 from public.customer_notes")).toBe(0);
      expect(await count(c, "select 1 from public.activity_log")).toBe(0);
    });
  });

  it("customer B can't read A either", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.customerB);
      expect(await count(c, "select 1 from public.customers where user_id = $1", [k.customerA])).toBe(0);
      expect((await c.query("select id from public.customers")).rows).toEqual([{ id: k.cust.customerB }]);
    });
  });

  it("staff read every profile, customer (demo ones too) and note, but not the activity log", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await seedRows(c, k);
      const totals = {
        profiles: await count(c, "select 1 from public.profiles"),
        customers: await count(c, "select 1 from public.customers"),
      };
      await actAs(c, k.staff);
      expect(await count(c, "select 1 from public.profiles")).toBe(totals.profiles);
      expect(await count(c, "select 1 from public.customers")).toBe(totals.customers);
      expect(await count(c, "select 1 from public.customers where id = $1", [k.demo])).toBe(1);
      expect(await count(c, "select 1 from public.customer_notes")).toBe(1);
      expect(await count(c, "select 1 from public.activity_log")).toBe(0);
    });
  });

  it("admins read all four tables", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await seedRows(c, k);
      await actAs(c, k.admin);
      expect(await count(c, "select 1 from public.customers")).toBeGreaterThanOrEqual(6);
      expect(await count(c, "select 1 from public.customer_notes")).toBe(1);
      expect(await count(c, "select 1 from public.activity_log")).toBe(1);
    });
  });

  it("an inactive staff member is treated as a customer: own rows only", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await seedRows(c, k);
      await actAs(c, k.inactiveStaff);
      const { rows } = await c.query("select public.current_app_role() as role, public.is_staff() as staff, public.is_admin() as admin");
      expect(rows[0]).toEqual({ role: null, staff: false, admin: false });
      expect((await c.query("select id from public.customers")).rows).toEqual([{ id: k.cust.inactiveStaff }]);
      expect(await count(c, "select 1 from public.customer_notes")).toBe(0);
    });
  });

  it("the role helpers answer for each role", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      const cases: Array<[string | null, { role: string | null; staff: boolean; admin: boolean }]> = [
        [null, { role: null, staff: false, admin: false }],
        [k.customerA, { role: "customer", staff: false, admin: false }],
        [k.staff, { role: "staff", staff: true, admin: false }],
        [k.admin, { role: "admin", staff: true, admin: true }],
      ];
      for (const [user, expected] of cases) {
        await actAs(c, user);
        const { rows } = await c.query("select public.current_app_role() as role, public.is_staff() as staff, public.is_admin() as admin");
        expect(rows[0], String(user)).toEqual(expected);
      }
    });
  });

  it("nobody inserts or deletes profiles, customers, notes or log rows directly", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      for (const user of [k.customerA, k.staff, k.admin]) {
        await actAs(c, user);
        expect((await sqlError(c, "insert into public.profiles (id, full_name) values (gen_random_uuid(), 'X')"))?.code).toBe("42501");
        expect((await sqlError(c, "insert into public.customers (full_name, customer_type) values ('X', 'visitor')"))?.code).toBe("42501");
        expect((await sqlError(c, "insert into public.customer_notes (customer_id, note) values ($1, 'x')", [k.cust.customerB]))?.code).toBe("42501");
        expect((await sqlError(c, "insert into public.activity_log (action, entity) values ('x', 'y')"))?.code).toBe("42501");
        expect((await sqlError(c, "delete from public.customers where id = $1", [k.cust.customerB]))?.code).toBe("42501");
        expect((await sqlError(c, "delete from public.profiles where id = $1", [k.customerB]))?.code).toBe("42501");
      }
    });
  });
});

describe("protected columns (§9 rule 4)", () => {
  it("a customer can't change their own role or active flag", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.customerA);
      for (const sql of [
        "update public.profiles set role = 'admin' where id = auth.uid()",
        "update public.profiles set role = 'staff' where id = auth.uid()",
        "update public.profiles set is_active = false where id = auth.uid()",
      ]) {
        expect((await sqlError(c, sql))?.code, sql).toBe("42501");
      }
      await actAsSuperuser(c);
      const { rows } = await c.query("select role, is_active from public.profiles where id = $1", [k.customerA]);
      expect(rows).toEqual([{ role: "customer", is_active: true }]);
    });
  });

  it("a customer can't move their customer record, or change its email, type or consent", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.customerA);
      for (const sql of [
        `update public.customers set user_id = '${k.customerB}' where user_id = auth.uid()`,
        "update public.customers set user_id = null where user_id = auth.uid()",
        "update public.customers set email = 'other@example.com' where user_id = auth.uid()",
        "update public.customers set customer_type = 'employee' where user_id = auth.uid()",
        "update public.customers set privacy_consent_at = null where user_id = auth.uid()",
        "update public.customers set is_demo = true where user_id = auth.uid()",
      ]) {
        expect((await sqlError(c, sql))?.code, sql).toBe("42501");
      }
    });
  });

  it("staff can't change roles or the active flag, or edit customer records directly", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.staff);
      expect((await sqlError(c, "update public.profiles set role = 'admin' where id = auth.uid()"))?.code).toBe("42501");
      expect((await sqlError(c, "update public.profiles set role = 'staff' where id = $1", [k.customerA]))?.code).toBe("42501");
      expect((await sqlError(c, "update public.profiles set is_active = false where id = $1", [k.customerB]))?.code).toBe("42501");
      // no update policy for other people's rows: nothing changes
      const name = await c.query("update public.customers set full_name = 'Changed' where id = $1", [k.cust.customerA]);
      expect(name.rowCount).toBe(0);
      const profile = await c.query("update public.profiles set full_name = 'Changed' where id = $1", [k.customerA]);
      expect(profile.rowCount).toBe(0);
    });
  });

  it("the guard triggers still refuse if a grant is ever too wide (backstop)", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await c.query("grant update on public.profiles, public.customers to authenticated");
      await actAs(c, k.customerA);
      expect(await sqlError(c, "update public.profiles set role = 'admin' where id = auth.uid()")).toMatchObject({
        code: "42501",
        message: "PROTECTED_COLUMN",
      });
      expect(await sqlError(c, "update public.customers set user_id = null where user_id = auth.uid()")).toMatchObject({
        code: "42501",
        message: "PROTECTED_COLUMN",
      });
      expect(await sqlError(c, "update public.customers set customer_type = 'visitor' where user_id = auth.uid()")).toMatchObject({
        message: "PROTECTED_COLUMN",
      });
    });
  });

  it("update_my_profile edits only the name, mobile and student number", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.customerA);
      await c.query("select public.update_my_profile($1, $2, $3)", ["  Ana  Marie Reyes ", "+63 917 000 0011", "2026-00011"]);
      const { rows } = await c.query(
        `select p.full_name as profile_name, c.full_name, c.mobile, c.student_no, c.email, c.customer_type, p.role
           from public.profiles p join public.customers c on c.user_id = p.id where p.id = auth.uid()`,
      );
      expect(rows).toEqual([
        {
          profile_name: "Ana  Marie Reyes",
          full_name: "Ana  Marie Reyes",
          mobile: "+639170000011",
          student_no: "2026-00011",
          email: "ana@example.com",
          customer_type: "student",
          role: "customer",
        },
      ]);
      // blank optional fields clear them
      await c.query("select public.update_my_profile('Ana Reyes', '', null)");
      const cleared = await c.query("select mobile, student_no from public.customers where user_id = auth.uid()");
      expect(cleared.rows).toEqual([{ mobile: null, student_no: null }]);
    });
  });

  it("update_my_profile checks its input and ignores a student number for non-students", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.customerA);
      expect(await sqlError(c, "select public.update_my_profile('Ana', '12345', null)")).toMatchObject({ code: "22023", message: "INVALID_MOBILE" });
      expect(await sqlError(c, "select public.update_my_profile('A', null, null)")).toMatchObject({ message: "FULL_NAME_REQUIRED" });
      expect(await sqlError(c, "select public.update_my_profile('Ana', null, 'no spaces!')")).toMatchObject({ message: "INVALID_STUDENT_NO" });

      await actAs(c, k.customerB); // a visitor
      await c.query("select public.update_my_profile('Ben Santos', null, '2026-00012')");
      const { rows } = await c.query("select student_no from public.customers where user_id = auth.uid()");
      expect(rows).toEqual([{ student_no: null }]);

      await actAs(c, null);
      expect((await sqlError(c, "select public.update_my_profile('X', null, null)"))?.code).toBe("42501");
    });
  });
});

describe("admin RPCs: roles and the active flag (§3, BR-5)", () => {
  it("are refused for customers, staff, inactive staff and anonymous users", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      for (const user of [k.customerA, k.staff, k.inactiveStaff]) {
        await actAs(c, user);
        expect(await sqlError(c, "select public.admin_set_role($1, 'admin')", [user])).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });
        expect(await sqlError(c, "select public.admin_set_active($1, false)", [k.customerB])).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });
        expect(await sqlError(c, "select * from public.admin_list_users()")).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });
      }
      await actAs(c, null);
      // anon can't even execute them
      expect((await sqlError(c, "select public.admin_set_role($1, 'admin')", [k.customerA]))?.code).toBe("42501");
      expect((await sqlError(c, "select * from public.search_customers('')"))?.code).toBe("42501");
    });
  });

  it("an admin changes a role, and the change is in the activity log (IDs, not personal data)", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.admin);
      await c.query("select public.admin_set_role($1, 'staff')", [k.customerA]);
      // the same role again is a no-op and logs nothing
      await c.query("select public.admin_set_role($1, 'staff')", [k.customerA]);
      const log = await c.query("select actor_id, action, entity, entity_id, details from public.activity_log order by id");
      expect(log.rows).toEqual([
        { actor_id: k.admin, action: "user.set_role", entity: "profile", entity_id: k.customerA, details: { from: "customer", to: "staff" } },
      ]);
      expect(JSON.stringify(log.rows)).not.toMatch(/Ana|example\.com/);

      // the new staff member can read customers now
      await actAs(c, k.customerA);
      const { rows } = await c.query("select public.is_staff() as staff");
      expect(rows[0].staff).toBe(true);
    });
  });

  it("an admin deactivates and reactivates an account; inactive staff lose access at once", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.admin);
      await c.query("select public.admin_set_active($1, false)", [k.staff]);
      await actAs(c, k.staff);
      expect((await c.query("select public.is_staff() as staff")).rows[0].staff).toBe(false);
      expect((await sqlError(c, "select * from public.search_customers('')"))?.message).toBe("STAFF_ONLY");

      await actAs(c, k.admin);
      await c.query("select public.admin_set_active($1, true)", [k.staff]);
      const log = await c.query("select action, entity_id, details from public.activity_log order by id");
      expect(log.rows).toEqual([
        { action: "user.deactivate", entity_id: k.staff, details: { role: "staff" } },
        { action: "user.reactivate", entity_id: k.staff, details: { role: "staff" } },
      ]);
    });
  });

  it("refuses an unknown account", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.admin);
      const missing = "00000000-0000-4000-8000-000000000000";
      expect(await sqlError(c, "select public.admin_set_role($1, 'staff')", [missing])).toMatchObject({ code: "P0002", message: "USER_NOT_FOUND" });
      expect(await sqlError(c, "select public.admin_set_active($1, false)", [missing])).toMatchObject({ message: "USER_NOT_FOUND" });
    });
  });

  it("admin_list_users lists every account with its email, staff and admins first", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.admin);
      const all = await c.query("select id, email, role, is_active from public.admin_list_users()");
      expect(all.rows.slice(0, 3).map((r) => r.role)).toEqual(["admin", "staff", "staff"]);
      expect(all.rows.find((r) => r.id === k.customerA)).toEqual({ id: k.customerA, email: "ana@example.com", role: "customer", is_active: true });
      const found = await c.query("select id from public.admin_list_users('BEN@')");
      expect(found.rows).toEqual([{ id: k.customerB }]);
      // LIKE wildcards are matched literally
      expect(await count(c, "select 1 from public.admin_list_users('%')")).toBe(0);
    });
  });
});

describe("the last active admin can't be demoted or deactivated (§3)", () => {
  it("refuses to demote or deactivate the only active admin, through the RPCs", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.admin);
      for (const role of ["staff", "customer"]) {
        expect(await sqlError(c, "select public.admin_set_role(auth.uid(), $1)", [role])).toMatchObject({ code: "P0001", message: "LAST_ADMIN" });
      }
      expect(await sqlError(c, "select public.admin_set_active(auth.uid(), false)")).toMatchObject({ message: "LAST_ADMIN" });
      expect(await count(c, "select 1 from public.activity_log")).toBe(0);
    });
  });

  it("refuses it for the secret key (make-admin, the dashboard) too", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAsServiceRole(c);
      expect(await sqlError(c, "update public.profiles set role = 'staff' where id = $1", [k.admin])).toMatchObject({ message: "LAST_ADMIN" });
      expect(await sqlError(c, "update public.profiles set is_active = false where id = $1", [k.admin])).toMatchObject({ message: "LAST_ADMIN" });
    });
  });

  it("allows it once there is another active admin, and an inactive admin doesn't count", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.admin);
      await c.query("select public.admin_set_role($1, 'admin')", [k.staff]);
      await c.query("select public.admin_set_active($1, false)", [k.staff]); // an inactive admin now
      expect((await sqlError(c, "select public.admin_set_role(auth.uid(), 'staff')"))?.message).toBe("LAST_ADMIN");

      await c.query("select public.admin_set_active($1, true)", [k.staff]);
      await c.query("select public.admin_set_role(auth.uid(), 'staff')"); // two active admins: allowed
      await actAs(c, k.staff);
      expect((await sqlError(c, "select public.admin_set_active(auth.uid(), false)"))?.message).toBe("LAST_ADMIN");
    });
  });
});

describe("activity_log is append-only (§9)", () => {
  it("nobody can update or delete a row, not even the superuser", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.admin);
      await c.query("select public.admin_set_role($1, 'staff')", [k.customerA]);
      expect((await sqlError(c, "update public.activity_log set action = 'x'"))?.code).toBe("42501");
      expect((await sqlError(c, "delete from public.activity_log"))?.code).toBe("42501");
      await actAsSuperuser(c);
      expect(await sqlError(c, "update public.activity_log set details = '{}'")).toMatchObject({ message: "ACTIVITY_LOG_APPEND_ONLY" });
      expect(await sqlError(c, "delete from public.activity_log")).toMatchObject({ message: "ACTIVITY_LOG_APPEND_ONLY" });
      expect(await count(c, "select 1 from public.activity_log")).toBe(1);
    });
  });
});

describe("removing an auth user (IT, in the Supabase dashboard)", () => {
  it("removes the profile, keeps the customer record without an account, and keeps the log", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.admin);
      await c.query("select public.admin_set_role($1, 'staff')", [k.customerA]);
      await actAs(c, k.customerA);
      await c.query("select public.staff_set_customer_note($1, 'Regular.')", [k.cust.customerB]);
      await actAsSuperuser(c);
      await c.query("delete from auth.users where id = $1", [k.customerA]);
      expect(await count(c, "select 1 from public.profiles where id = $1", [k.customerA])).toBe(0);
      const row = await c.query("select user_id from public.customers where id = $1", [k.cust.customerA]);
      expect(row.rows).toEqual([{ user_id: null }]);
      expect(await count(c, "select 1 from public.activity_log where actor_id = $1", [k.customerA])).toBe(1);
    });
  });
});

describe("customer records for staff (§5.1)", () => {
  it("search_customers finds by name, email, mobile (any spelling) and student number", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.staff);
      const ids = async (q: string) => (await c.query("select id from public.search_customers($1)", [q])).rows.map((r) => r.id);
      expect(await ids("ana")).toEqual([k.cust.customerA]);
      expect(await ids("BEN@EXAMPLE")).toEqual([k.cust.customerB]);
      expect(await ids("0917 000 0002")).toEqual([k.cust.customerB]);
      expect(await ids("+63 917-000-0001")).toEqual([k.cust.customerA]);
      expect(await ids("2026-0000")).toEqual([k.cust.customerA]);
      expect(await ids("Cora")).toEqual([k.demo]);
      expect(await ids("%")).toEqual([]);
      expect(await count(c, "select 1 from public.search_customers('')")).toBe(6);
      const row = (await c.query("select has_account, is_demo from public.search_customers('Cora')")).rows[0];
      expect(row).toEqual({ has_account: false, is_demo: true });
    });
  });

  it("customers can't search or open customer records", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.customerA);
      expect(await sqlError(c, "select * from public.search_customers('')")).toMatchObject({ code: "42501", message: "STAFF_ONLY" });
      expect(await sqlError(c, "select * from public.staff_customer_detail($1)", [k.cust.customerA])).toMatchObject({ message: "STAFF_ONLY" });
      expect(await sqlError(c, "select public.staff_set_customer_note($1, 'x')", [k.cust.customerA])).toMatchObject({ message: "STAFF_ONLY" });
    });
  });

  it("staff save, read and clear a note; customers never read it; the log has no note text", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.staff);
      await c.query("select public.staff_set_customer_note($1, $2)", [k.cust.customerA, "  Pays on Fridays.  "]);
      const detail = await c.query(
        "select full_name, mobile, customer_type, has_account, account_role, account_active, privacy_notice_version, note from public.staff_customer_detail($1)",
        [k.cust.customerA],
      );
      expect(detail.rows).toEqual([
        {
          full_name: "Ana Reyes",
          mobile: "+639170000001",
          customer_type: "student",
          has_account: true,
          account_role: "customer",
          account_active: true,
          privacy_notice_version: NOTICE,
          note: "Pays on Fridays.",
        },
      ]);
      const stamp = await c.query("select updated_by from public.customer_notes where customer_id = $1", [k.cust.customerA]);
      expect(stamp.rows).toEqual([{ updated_by: k.staff }]);

      await actAs(c, k.customerA);
      expect(await count(c, "select 1 from public.customer_notes")).toBe(0);

      await actAs(c, k.staff);
      expect(await sqlError(c, "select public.staff_set_customer_note($1, $2)", [k.cust.customerA, "x".repeat(1001)])).toMatchObject({
        message: "NOTE_TOO_LONG",
      });
      expect(await sqlError(c, "select public.staff_set_customer_note($1, 'x')", ["00000000-0000-4000-8000-000000000000"])).toMatchObject({
        message: "CUSTOMER_NOT_FOUND",
      });
      await c.query("select public.staff_set_customer_note($1, '   ')", [k.cust.customerA]);
      expect(await count(c, "select 1 from public.customer_notes")).toBe(0);

      await actAsSuperuser(c);
      const log = await c.query("select actor_id, action, entity_id, details from public.activity_log order by id");
      expect(log.rows).toEqual([
        { actor_id: k.staff, action: "customer.note_saved", entity_id: k.cust.customerA, details: {} },
        { actor_id: k.staff, action: "customer.note_cleared", entity_id: k.cust.customerA, details: {} },
      ]);
    });
  });

  it("a demo customer has no account, role or consent", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAs(c, k.admin);
      const { rows } = await c.query("select has_account, account_role, privacy_consent_at, note from public.staff_customer_detail($1)", [k.demo]);
      expect(rows).toEqual([{ has_account: false, account_role: null, privacy_consent_at: null, note: null }]);
    });
  });

  it("an account can't exist without consent, and a student number needs a student", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      expect((await sqlError(c, "update public.customers set privacy_consent_at = null, privacy_notice_version = null where id = $1", [k.cust.customerA]))?.code).toBe("23514");
      expect(await sqlError(c, "update public.customers set student_no = '2026-1' where id = $1", [k.cust.customerB])).toMatchObject({ message: "INVALID_STUDENT_NO" });
    });
  });
});

describe("make-admin (scripts/make-admin.mjs) runs with the secret key", () => {
  it("can promote an account and write the log row, as service_role", async () => {
    await withRollback(client, async (c) => {
      const k = await cast(c);
      await actAsServiceRole(c);
      await c.query("update public.profiles set role = 'admin', is_active = true where id = $1", [k.customerB]);
      await c.query(
        "insert into public.activity_log (actor_id, action, entity, entity_id, details) values (null, 'user.make_admin_script', 'profile', $1, $2)",
        [k.customerB, JSON.stringify({ from: "customer" })],
      );
      await actAs(c, k.customerB);
      expect((await c.query("select public.is_admin() as admin")).rows[0].admin).toBe(true);
    });
  });
});
