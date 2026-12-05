/**
 * Helpers for database tests against the local Postgres 16 cluster
 * (scripts/db/local.sh). Every helper runs its callback inside a transaction
 * and rolls it back, so tests never leave data behind.
 */
import pg from "pg";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres@/can2go_test?host=/tmp/can2go-pg&port=54331";

/** Postgres roles a request can run as on Supabase. */
export type DbRole = "anon" | "authenticated" | "service_role";

const DB_ROLES: readonly DbRole[] = ["anon", "authenticated", "service_role"];

/** Opens a new connection as the database superuser. Close it with `client.end()`. */
export async function connect(): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  return client;
}

/** Runs `fn` in a transaction as the superuser, then rolls everything back. */
export async function withRollback<T>(
  client: pg.Client,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  await client.query("begin");
  try {
    return await fn(client);
  } finally {
    await client.query("rollback");
  }
}

/**
 * Runs `fn` as a signed-in user, the way Supabase does for a request with a JWT:
 * `SET LOCAL ROLE <role>` plus `request.jwt.claims` = { sub: userId, role }.
 * `auth.uid()` then returns `userId`. Everything is rolled back afterwards.
 *
 * `role` is the Postgres role, normally "authenticated". The app role
 * (customer / staff / admin) lives in `profiles` and is set up by the test itself.
 */
export async function asUser<T>(
  client: pg.Client,
  userId: string,
  role: DbRole,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  return withRollback(client, async () => {
    await switchRole(client, role, { sub: userId, role });
    return fn(client);
  });
}

/** Runs `fn` as an anonymous visitor (role `anon`, no user id), then rolls back. */
export async function asAnon<T>(
  client: pg.Client,
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  return withRollback(client, async () => {
    await switchRole(client, "anon", { role: "anon" });
    return fn(client);
  });
}

async function switchRole(client: pg.Client, role: DbRole, claims: Record<string, string>) {
  // Role names can't be query parameters, so only allow the known ones.
  if (!DB_ROLES.includes(role)) {
    throw new Error(`Unknown database role: ${role}`);
  }
  await client.query(`set local role ${role}`);
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify(claims),
  ]);
}

/**
 * Runs a statement that is expected to fail and returns its SQLSTATE code
 * (e.g. "23P01" for an exclusion violation, "42501" for a permission error).
 * Uses a savepoint, so the surrounding transaction stays usable afterwards.
 * Returns null when the statement unexpectedly succeeds.
 */
export async function sqlErrorCode(
  client: pg.Client,
  sql: string,
  params: unknown[] = [],
): Promise<string | null> {
  await client.query("savepoint expect_error");
  try {
    await client.query(sql, params);
    await client.query("release savepoint expect_error");
    return null;
  } catch (error) {
    await client.query("rollback to savepoint expect_error");
    return (error as { code?: string }).code ?? "unknown";
  }
}

/**
 * Inside a transaction you already opened (e.g. with `withRollback`), switch to
 * acting as a signed-in user (`userId`) or as an anonymous visitor (`null`).
 * Call `actAsSuperuser` to go back and set up more data in the same transaction.
 */
export async function actAs(client: pg.Client, userId: string | null) {
  await client.query("reset role");
  if (userId === null) {
    await switchRole(client, "anon", { role: "anon" });
  } else {
    await switchRole(client, "authenticated", { sub: userId, role: "authenticated" });
  }
}

/** Back to the database superuser (no JWT claims) inside the current transaction. */
export async function actAsSuperuser(client: pg.Client) {
  await client.query("reset role");
  await client.query("select set_config('request.jwt.claims', '', true)");
}

/** Back to the secret-key role (service_role), as scripts like make-admin run. */
export async function actAsServiceRole(client: pg.Client) {
  await client.query("reset role");
  await switchRole(client, "service_role", { role: "service_role" });
}

/** The sign-up metadata the register form sends (lib/actions/auth.ts). */
export type SignupMeta = {
  full_name?: string;
  customer_type?: string;
  mobile?: string | null;
  student_no?: string | null;
  privacy_consent?: unknown;
  privacy_notice_version?: string;
  [key: string]: unknown;
};

export type NewUser = {
  email: string;
  meta: SignupMeta;
  /** set after sign-up, as an admin (or make-admin) would */
  role?: "customer" | "staff" | "admin";
  isActive?: boolean;
};

/**
 * Creates an auth user the way Supabase Auth does (an insert into auth.users,
 * which fires the sign-up trigger), then optionally sets the role and the
 * active flag. Run it as the superuser. Returns the user id.
 */
export async function createUser(client: pg.Client, user: NewUser): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [user.email, JSON.stringify(user.meta)],
  );
  const id = rows[0].id;
  if (user.role || user.isActive === false) {
    await client.query("update public.profiles set role = coalesce($2, role), is_active = $3 where id = $1", [
      id,
      user.role ?? null,
      user.isActive ?? true,
    ]);
  }
  return id;
}

/** Runs a statement expected to fail and returns its SQLSTATE and message (null if it succeeds). */
export async function sqlError(
  client: pg.Client,
  sql: string,
  params: unknown[] = [],
): Promise<{ code: string; message: string } | null> {
  await client.query("savepoint expect_error");
  try {
    await client.query(sql, params);
    await client.query("release savepoint expect_error");
    return null;
  } catch (error) {
    await client.query("rollback to savepoint expect_error");
    const e = error as { code?: string; message?: string };
    return { code: e.code ?? "unknown", message: e.message ?? "" };
  }
}
