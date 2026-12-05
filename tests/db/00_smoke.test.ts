/**
 * Phase 0 smoke test for the local database harness (BUILD_ENV §2).
 * `npm run test:db` first recreates the database from scratch (shim, then every
 * migration, stopping at the first error), so reaching these tests already
 * proves the migrations apply cleanly. The tests then check:
 * the Supabase shim works, the extensions sit in the `extensions` schema, the
 * enums have the planned values in order (plan §5, §8, §9), the
 * `supabase_realtime` publication exists (§8.4), and the migrations stay
 * portable to a real Supabase project (no auth/storage/realtime objects).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asAnon, asUser, connect } from "./helpers";

const USER_A = "11111111-1111-4111-8111-111111111111";
const MIGRATIONS_DIR = path.join(process.cwd(), "supabase", "migrations");

let client: pg.Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.end();
});

describe("Supabase shim", () => {
  it("auth.uid() returns the simulated user", async () => {
    const row = await asUser(client, USER_A, "authenticated", async (c) => {
      const { rows } = await c.query("select auth.uid() as uid, auth.role() as role, current_user as db_user");
      return rows[0];
    });
    expect(row).toEqual({ uid: USER_A, role: "authenticated", db_user: "authenticated" });
  });

  it("an anonymous request has no user id", async () => {
    const row = await asAnon(client, async (c) => {
      const { rows } = await c.query("select auth.uid() as uid, current_user as db_user");
      return rows[0];
    });
    expect(row).toEqual({ uid: null, db_user: "anon" });
  });

  it("the role and claims are rolled back after the callback", async () => {
    await asUser(client, USER_A, "authenticated", async () => undefined);
    const { rows } = await client.query("select current_user as db_user, auth.uid() as uid");
    expect(rows[0]).toEqual({ db_user: "postgres", uid: null });
  });

  it("has the API roles, with service_role bypassing RLS", async () => {
    const { rows } = await client.query(
      "select rolname, rolbypassrls from pg_roles where rolname in ('anon','authenticated','service_role') order by rolname",
    );
    expect(rows).toEqual([
      { rolname: "anon", rolbypassrls: false },
      { rolname: "authenticated", rolbypassrls: false },
      { rolname: "service_role", rolbypassrls: true },
    ]);
  });

  it("has auth.users and the storage tables", async () => {
    const { rows } = await client.query(
      `select table_schema || '.' || table_name as name from information_schema.tables
        where (table_schema, table_name) in (('auth','users'), ('storage','buckets'), ('storage','objects'))
        order by 1`,
    );
    expect(rows.map((r) => r.name)).toEqual(["auth.users", "storage.buckets", "storage.objects"]);
  });

  it("has storage.foldername()", async () => {
    const { rows } = await client.query("select storage.foldername('a/b/c.jpg') as parts");
    expect(rows[0].parts).toEqual(["a", "b"]);
  });

  it("puts the extensions schema on the search path, as Supabase does", async () => {
    const { rows } = await client.query("show search_path");
    expect(rows[0].search_path).toContain("extensions");
  });
});

describe("realtime publication (§8.4)", () => {
  it("supabase_realtime exists, publishes exactly orders and notifications (Phase 3) and isn't FOR ALL TABLES", async () => {
    const { rows } = await client.query(
      `select p.puballtables, (select count(*)::int from pg_publication_tables t where t.pubname = p.pubname) as tables
         from pg_publication p where p.pubname = 'supabase_realtime'`,
    );
    expect(rows).toEqual([{ puballtables: false, tables: 2 }]);
  });
});

describe("extensions", () => {
  it("installs pgcrypto and pg_trgm in the extensions schema", async () => {
    const { rows } = await client.query(
      `select extname, extnamespace::regnamespace::text as schema from pg_extension
        where extname in ('pgcrypto', 'pg_trgm') order by extname`,
    );
    expect(rows).toEqual([
      { extname: "pg_trgm", schema: "extensions" },
      { extname: "pgcrypto", schema: "extensions" },
    ]);
  });

  it("gen_random_bytes() resolves without a schema prefix", async () => {
    const { rows } = await client.query("select length(gen_random_bytes(6)) as n");
    expect(rows[0].n).toBe(6);
  });
});

describe("enums (plan §5, §8, §9)", () => {
  const expected: Record<string, string[]> = {
    app_role: ["customer", "staff", "admin"],
    order_status: ["pending", "processing", "ready", "completed", "cancelled"],
    payment_kind: ["order_payment", "credit_charge", "credit_payment", "credit_adjustment"],
    payment_method: ["cash", "gcash", "maya", "bank", "other", "credit", "adjustment"],
    cancel_reason: ["customer_request", "sold_out", "not_picked_up", "canteen_closing", "other"],
    customer_type: ["student", "employee", "visitor"],
    payment_preference: ["counter", "credit"],
  };

  it("creates exactly the planned enums in public", async () => {
    const { rows } = await client.query(
      `select t.typname from pg_type t join pg_namespace n on n.oid = t.typnamespace
        where n.nspname = 'public' and t.typtype = 'e' order by 1`,
    );
    expect(rows.map((r) => r.typname)).toEqual(Object.keys(expected).sort());
  });

  for (const [name, values] of Object.entries(expected)) {
    it(`public.${name} has the planned values in order`, async () => {
      const { rows } = await client.query(
        `select e.enumlabel as value
           from pg_enum e
           join pg_type t on t.oid = e.enumtypid
           join pg_namespace n on n.oid = t.typnamespace
          where n.nspname = 'public' and t.typname = $1
          order by e.enumsortorder`,
        [name],
      );
      expect(rows.map((r) => r.value)).toEqual(values);
    });
  }

  it("the API roles can use the enum types", async () => {
    const row = await asAnon(client, async (c) => {
      const { rows } = await c.query("select 'ready'::public.order_status as status");
      return rows[0];
    });
    expect(row).toEqual({ status: "ready" });
  });
});

describe("migrations stay portable to Supabase (BUILD_ENV §3)", () => {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql"));

  it("are named YYYYMMDDHHMMSS_name.sql", () => {
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(f).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
  });

  it("never create or drop objects in the auth, storage or realtime schemas", () => {
    const forbidden = /\b(create|drop)\s+(or\s+replace\s+)?(schema|table|function|view|type|trigger)\s+(if\s+(not\s+)?exists\s+)?"?(auth|storage|realtime)\b/i;
    for (const f of files) {
      const sql = readFileSync(path.join(MIGRATIONS_DIR, f), "utf8").replace(/--.*$/gm, "");
      expect(forbidden.test(sql), `${f} touches a Supabase-managed schema`).toBe(false);
    }
  });

  it("create extensions in the extensions schema", () => {
    for (const f of files) {
      const sql = readFileSync(path.join(MIGRATIONS_DIR, f), "utf8").replace(/--.*$/gm, "");
      for (const m of sql.matchAll(/create\s+extension[^;]*;/gi)) {
        expect(m[0], f).toMatch(/with\s+schema\s+extensions/i);
      }
    }
  });
});
