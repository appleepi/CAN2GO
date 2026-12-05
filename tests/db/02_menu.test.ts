/**
 * Phase 2 database tests: categories, menu_items, settings, the public read
 * functions (menu_list, menu_categories, canteen_status, canteen_info), the
 * staff and admin RPCs, "now" pinning and the menu-photos storage policies.
 * FR-01, US-01, BR-1 (sold-out dishes can't be ordered; availability states),
 * NFR-02 (RLS and role-checked writes); plan §5.2, §5.9, §9, §12.
 *
 * Every test runs in one transaction that is rolled back. Tests that need the
 * menu load supabase/seed.sql inside that transaction first.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  TEST_DATABASE_URL,
  actAs,
  actAsSuperuser,
  connect,
  createUser,
  sqlError,
  withRollback,
  type SignupMeta,
} from "./helpers";

const SEED_SQL = readFileSync(path.join(__dirname, "../../supabase/seed.sql"), "utf8");

let client: pg.Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.end();
});

function signup(name: string): SignupMeta {
  return { full_name: name, customer_type: "employee", privacy_consent: true, privacy_notice_version: "v1" };
}

type Cast = { admin: string; staff: string; inactiveStaff: string; customer: string };

/** One user of each kind. Run as the superuser. */
async function cast(c: pg.Client): Promise<Cast> {
  return {
    admin: await createUser(c, { email: "owner@example.com", meta: signup("Demo Owner"), role: "admin" }),
    staff: await createUser(c, { email: "crew@example.com", meta: signup("Demo Crew"), role: "staff" }),
    inactiveStaff: await createUser(c, {
      email: "former@example.com",
      meta: signup("Former Crew"),
      role: "staff",
      isActive: false,
    }),
    customer: await createUser(c, { email: "ana@example.com", meta: signup("Ana Reyes") }),
  };
}

async function seed(c: pg.Client) {
  await c.query(SEED_SQL);
}

async function dishId(c: pg.Client, name: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>("select id from public.menu_items where name = $1", [name]);
  if (!rows[0]) throw new Error(`no dish ${name}`);
  return rows[0].id;
}

async function categoryId(c: pg.Client, slug: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>("select id from public.categories where slug = $1", [slug]);
  return rows[0].id;
}

type MenuRow = {
  id: string;
  category_slug: string;
  category_name: string;
  name: string;
  price: string;
  availability: string;
  servings_left: number | null;
  is_featured: boolean;
  sort_order: number;
};

async function menuList(c: pg.Client, search: string | null = null, category: string | null = null): Promise<MenuRow[]> {
  const { rows } = await c.query<MenuRow>("select * from public.menu_list($1, $2)", [search, category]);
  return rows;
}

/** Pins canteen_now() for the rest of the transaction. Always give the +08 offset. */
async function pinNow(c: pg.Client, at: string) {
  await c.query("select set_config('app.now_override', $1, true)", [at]);
}

type Status = { state: string; now_at: Date; closes_at: Date | null; opens_at: Date | null; pause_message: string | null };

async function status(c: pg.Client): Promise<Status> {
  return (await c.query<Status>("select * from public.canteen_status()")).rows[0];
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

// ---------------------------------------------------------------------------------------------

describe("tables: RLS on, no API writes (§9, NFR-02)", () => {
  it("has RLS enabled on categories, menu_items and settings", async () => {
    const { rows } = await client.query(
      `select relname, relrowsecurity from pg_class
        where relnamespace = 'public'::regnamespace and relname in ('categories', 'menu_items', 'settings')
        order by relname`,
    );
    expect(rows).toEqual([
      { relname: "categories", relrowsecurity: true },
      { relname: "menu_items", relrowsecurity: true },
      { relname: "settings", relrowsecurity: true },
    ]);
  });

  it("grants the API roles no insert, update or delete, and anon not even select", async () => {
    for (const table of ["categories", "menu_items", "settings"]) {
      const { rows } = await client.query(
        `select r.role, p.priv, has_table_privilege(r.role, $1, p.priv) as ok
           from (values ('anon'), ('authenticated')) r(role),
                (values ('select'), ('insert'), ('update'), ('delete')) p(priv)`,
        [`public.${table}`],
      );
      for (const row of rows) {
        const expected = row.role === "authenticated" && row.priv === "select";
        expect(row.ok, `${row.role} ${row.priv} on ${table}`).toBe(expected);
      }
    }
  });

  it("anonymous visitors can't read the tables; customers see no rows; staff and admins see everything", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);

      await actAs(c, null);
      for (const table of ["categories", "menu_items", "settings"]) {
        expect((await sqlError(c, `select * from public.${table}`))?.code, table).toBe("42501");
      }

      const counts = async () => ({
        categories: Number((await c.query("select count(*) n from public.categories")).rows[0].n),
        menu_items: Number((await c.query("select count(*) n from public.menu_items")).rows[0].n),
        settings: Number((await c.query("select count(*) n from public.settings")).rows[0].n),
      });
      await actAs(c, who.customer);
      expect(await counts()).toEqual({ categories: 0, menu_items: 0, settings: 0 });
      await actAs(c, who.inactiveStaff);
      expect(await counts()).toEqual({ categories: 0, menu_items: 0, settings: 0 });
      await actAs(c, who.staff);
      expect(await counts()).toEqual({ categories: 7, menu_items: 32, settings: 1 });
      await actAs(c, who.admin);
      expect(await counts()).toEqual({ categories: 7, menu_items: 32, settings: 1 });
    });
  });

  it("refuses direct writes from every API role, admins included", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);
      const adobo = await dishId(c, "Chicken adobo with rice");
      const rice = await categoryId(c, "rice-meals");
      for (const user of [null, who.customer, who.staff, who.admin]) {
        await actAs(c, user);
        const label = user ?? "anon";
        expect((await sqlError(c, "update public.menu_items set price = 1 where id = $1", [adobo]))?.code, label).toBe("42501");
        expect((await sqlError(c, "update public.menu_items set is_available = false where id = $1", [adobo]))?.code, label).toBe("42501");
        expect(
          (await sqlError(c, "insert into public.menu_items (category_id, name, price) values ($1, 'Free lunch', 1)", [rice]))?.code,
          label,
        ).toBe("42501");
        expect((await sqlError(c, "delete from public.menu_items where id = $1", [adobo]))?.code, label).toBe("42501");
        expect((await sqlError(c, "update public.categories set name = 'X' where id = $1", [rice]))?.code, label).toBe("42501");
        expect((await sqlError(c, "update public.settings set ordering_paused = true"))?.code, label).toBe("42501");
      }
      await actAsSuperuser(c);
      const row = await c.query("select price, is_available from public.menu_items where id = $1", [adobo]);
      expect(row.rows[0]).toEqual({ price: "75.00", is_available: true });
    });
  });

  it("the guard trigger refuses API roles even when a grant is too wide (backstop, D-22)", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);
      const adobo = await dishId(c, "Chicken adobo with rice");
      // widen on purpose, inside the rolled-back transaction
      await c.query("grant update on public.menu_items, public.settings to authenticated");
      await c.query("create policy test_wide on public.menu_items for update to authenticated using (true)");
      await c.query("create policy test_wide on public.settings for update to authenticated using (true)");
      await actAs(c, who.staff);
      const price = await sqlError(c, "update public.menu_items set price = 1 where id = $1", [adobo]);
      expect(price).toMatchObject({ code: "42501", message: "PROTECTED_COLUMN" });
      const paused = await sqlError(c, "update public.settings set default_credit_limit = 5000");
      expect(paused).toMatchObject({ code: "42501", message: "PROTECTED_COLUMN" });
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("seed (plan §9): settings, 7 categories, 32 DEMO dishes; safe to run twice", () => {
  it("loads the DEMO rows, all is_demo, and adds nothing the second time", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const first = (
        await c.query(
          `select (select count(*) from public.categories where is_demo)::int as categories,
                  (select count(*) from public.menu_items where is_demo)::int as dishes,
                  (select count(*) from public.menu_items where not is_demo)::int as not_demo,
                  (select count(*) from public.menu_items where servings_left is not null)::int as counted,
                  (select count(*) from public.menu_items where photo_path is not null)::int as photos,
                  (select count(*) from public.menu_items where is_featured)::int as featured,
                  (select count(*) from public.settings)::int as settings`,
        )
      ).rows[0];
      expect(first).toEqual({ categories: 7, dishes: 32, not_demo: 0, counted: 3, photos: 0, featured: 4, settings: 1 });

      const cats = await c.query("select name, icon from public.categories order by sort_order");
      expect(cats.rows.map((r) => r.name)).toEqual(["Breakfast", "Rice meals", "Noodles", "Snacks", "Drinks", "Desserts", "Add-ons"]);
      expect(new Set(cats.rows.map((r) => r.icon)).size).toBe(7);

      // the §8.3 DEMO prices
      const prices = await c.query(
        `select name, price from public.menu_items
          where name in ('Chicken adobo with rice', 'Extra rice', 'Iced tea', 'Turon', 'Bottled water') order by name`,
      );
      expect(Object.fromEntries(prices.rows.map((r) => [r.name, r.price]))).toEqual({
        "Bottled water": "20.00",
        "Chicken adobo with rice": "75.00",
        "Extra rice": "15.00",
        "Iced tea": "20.00",
        Turon: "15.00",
      });

      const settings = (await c.query("select * from public.settings")).rows[0];
      expect(settings).toMatchObject({
        canteen_name: "BBC Cafeteria – CSU Main",
        pickup_counter: "Pickup counter",
        open_days: [1, 2, 3, 4, 5, 6],
        open_time: "07:00:00",
        close_time: "17:00:00",
        ordering_paused: false,
        max_active_orders: 3,
        max_lines_per_order: 15,
        max_qty_per_dish: 10,
        pickup_slot_minutes: 15,
        min_lead_minutes: 15,
        low_stock_threshold: 5,
        default_credit_limit: "0.00",
      });

      // an owner's edit survives a second run
      await c.query("update public.menu_items set price = 77 where name = 'Chicken adobo with rice'");
      await seed(c);
      const again = await c.query(
        "select (select count(*) from public.categories)::int as c, (select count(*) from public.menu_items)::int as m",
      );
      expect(again.rows[0]).toEqual({ c: 7, m: 32 });
      expect((await c.query("select price from public.menu_items where name = 'Chicken adobo with rice'")).rows[0].price).toBe("77.00");
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("menu_list(): active dishes, grouped by category, with availability (FR-01, BR-1)", () => {
  it("returns the seed menu to anonymous visitors in category, then dish order", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      await actAs(c, null);
      const rows = await menuList(c);
      expect(rows).toHaveLength(32);

      // grouped: each category appears in one run, in the categories' order
      const runs = rows.map((r) => r.category_slug).filter((slug, i, all) => i === 0 || all[i - 1] !== slug);
      expect(runs).toEqual(["breakfast", "rice-meals", "noodles", "snacks", "drinks", "desserts", "add-ons"]);
      // within a category: by sort order
      for (const slug of runs) {
        const orders = rows.filter((r) => r.category_slug === slug).map((r) => r.sort_order);
        expect(orders).toEqual([...orders].sort((a, b) => a - b));
      }
      expect(rows[0].name).toBe("Tapsilog");
      expect(rows.at(-1)!.name).toBe("Fried egg");
    });
  });

  it("marks low, sold-out and available dishes, and shows servings only when they are counted", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      await actAs(c, null);
      const byName = new Map((await menuList(c)).map((r) => [r.name, r]));
      expect(byName.get("Pork sinigang with rice")).toMatchObject({ availability: "low", servings_left: 3 });
      expect(byName.get("Beef caldereta with rice")).toMatchObject({ availability: "sold_out", servings_left: 0 });
      expect(byName.get("Leche flan")).toMatchObject({ availability: "available", servings_left: 8 });
      expect(byName.get("Chicken adobo with rice")).toMatchObject({ availability: "available", servings_left: null, price: "75.00" });
      const states = [...byName.values()].map((r) => r.availability);
      expect(states.filter((s) => s === "low")).toHaveLength(1);
      expect(states.filter((s) => s === "sold_out")).toHaveLength(1);
    });
  });

  it("follows the switch, the servings count and the threshold (at or below N is low)", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const flan = await dishId(c, "Leche flan");
      const state = async () => {
        await actAs(c, null);
        const row = (await menuList(c)).find((r) => r.id === flan)!;
        await actAsSuperuser(c);
        return row.availability;
      };
      await c.query("update public.menu_items set servings_left = 6 where id = $1", [flan]);
      expect(await state()).toBe("available");
      await c.query("update public.menu_items set servings_left = 5 where id = $1", [flan]);
      expect(await state()).toBe("low");
      await c.query("update public.menu_items set servings_left = 1 where id = $1", [flan]);
      expect(await state()).toBe("low");
      await c.query("update public.menu_items set servings_left = 0 where id = $1", [flan]);
      expect(await state()).toBe("sold_out");
      await c.query("update public.menu_items set servings_left = 20, is_available = false where id = $1", [flan]);
      expect(await state()).toBe("sold_out");
      await c.query("update public.menu_items set servings_left = null, is_available = true where id = $1", [flan]);
      expect(await state()).toBe("available");
      // the threshold comes from settings
      await c.query("update public.menu_items set servings_left = 8 where id = $1", [flan]);
      await c.query("update public.settings set low_stock_threshold = 8");
      expect(await state()).toBe("low");
      await c.query("update public.settings set low_stock_threshold = 0");
      await c.query("update public.menu_items set servings_left = 1 where id = $1", [flan]);
      expect(await state()).toBe("available");
    });
  });

  it("leaves out inactive dishes and every dish of an inactive category", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      await c.query("update public.menu_items set is_active = false where name = 'Tapsilog'");
      await c.query("update public.categories set is_active = false where slug = 'desserts'");
      await actAs(c, null);
      const rows = await menuList(c);
      expect(rows).toHaveLength(32 - 1 - 3);
      expect(rows.some((r) => r.name === "Tapsilog")).toBe(false);
      expect(rows.some((r) => r.category_slug === "desserts")).toBe(false);
      expect(await menuList(c, null, "desserts")).toEqual([]);
      const cats = await c.query("select slug from public.menu_categories()");
      expect(cats.rows.map((r) => r.slug)).toEqual(["breakfast", "rice-meals", "noodles", "snacks", "drinks", "add-ons"]);
    });
  });

  it("search matches names and descriptions case-insensitively, exactly like a direct ILIKE over the seed", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      for (const q of ["ADOBO", "adobo", "tamarind", "rice", "Rice", "egg", "sweet", "pork", "zzz"]) {
        await actAs(c, null);
        const got = (await menuList(c, q)).map((r) => r.name).sort();
        await actAsSuperuser(c);
        const want = (
          await c.query(
            "select name from public.menu_items where lower(name) like '%' || lower($1) || '%' or lower(coalesce(description, '')) like '%' || lower($1) || '%'",
            [q],
          )
        ).rows
          .map((r) => r.name)
          .sort();
        expect(got, q).toEqual(want);
      }
      await actAs(c, null);
      expect((await menuList(c, "ADOBO")).map((r) => r.name)).toEqual(["Chicken adobo with rice"]);
      // a description-only match
      expect((await menuList(c, "TAMARIND")).map((r) => r.name)).toEqual(["Pork sinigang with rice"]);
      // blank search = everything; LIKE wildcards are matched literally
      expect(await menuList(c, "   ")).toHaveLength(32);
      expect(await menuList(c, "%")).toEqual([]);
      expect(await menuList(c, "_")).toEqual([]);
    });
  });

  it("the category filter returns exactly that category's seed rows, alone or with a search", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const slugs = (await c.query("select slug from public.categories order by sort_order")).rows.map((r) => r.slug as string);
      for (const slug of slugs) {
        await actAsSuperuser(c);
        const want = (
          await c.query(
            `select m.name from public.menu_items m join public.categories c on c.id = m.category_id
              where c.slug = $1 and m.is_active order by m.sort_order`,
            [slug],
          )
        ).rows.map((r) => r.name);
        await actAs(c, null);
        const got = await menuList(c, null, slug);
        expect(got.map((r) => r.name), slug).toEqual(want);
        expect(new Set(got.map((r) => r.category_slug))).toEqual(new Set([slug]));
      }
      await actAs(c, null);
      expect((await menuList(c, null, "rice-meals")).length).toBe(8);
      expect((await menuList(c, null, "RICE-MEALS")).length).toBe(8);
      expect(await menuList(c, null, "no-such-category")).toEqual([]);
      expect((await menuList(c, "rice", "breakfast")).map((r) => r.name)).toEqual(["Tapsilog", "Longsilog", "Tocilog", "Hotsilog", "Champorado"]);
      expect((await menuList(c, "egg", "add-ons")).map((r) => r.name)).toEqual(["Fried egg"]);
    });
  });

  it("exposes no internal columns (menu_list, menu_categories, canteen_info, canteen_status)", async () => {
    const columns = async (fn: string) => {
      const { rows } = await client.query<{ names: string[]; modes: string[] }>(
        "select proargnames as names, proargmodes::text[] as modes from pg_proc where oid = $1::regprocedure",
        [fn],
      );
      const { names, modes } = rows[0];
      return names.filter((_, i) => modes[i] === "t");
    };
    expect(await columns("public.menu_list(text, text)")).toEqual([
      "id",
      "category_id",
      "category_slug",
      "category_name",
      "category_icon",
      "name",
      "description",
      "price",
      "photo_path",
      "thumb_path",
      "availability",
      "servings_left",
      "is_featured",
      "sort_order",
    ]);
    expect(await columns("public.menu_categories()")).toEqual(["id", "slug", "name", "icon", "sort_order"]);
    const info = await columns("public.canteen_info()");
    for (const internal of ["default_credit_limit", "updated_by", "updated_at", "ordering_paused", "pause_message", "id"]) {
      expect(info).not.toContain(internal);
    }
    expect(await columns("public.canteen_status()")).toEqual(["state", "now_at", "closes_at", "opens_at", "pause_message"]);

    // and the rows really don't carry them
    await withRollback(client, async (c) => {
      await seed(c);
      await actAs(c, null);
      const row = (await c.query("select * from public.menu_list() limit 1")).rows[0];
      for (const internal of ["is_available", "is_active", "is_demo", "created_at", "updated_at", "updated_by"]) {
        expect(row).not.toHaveProperty(internal);
      }
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("set_dish_availability(): staff and admin switch availability and set servings (§5.2)", () => {
  it("lets staff and admins change the switch and the servings, and logs each change", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);
      const flan = await dishId(c, "Leche flan");

      await actAs(c, who.staff);
      expect((await c.query("select public.set_dish_availability($1, false, 8) as s", [flan])).rows[0].s).toBe("sold_out");
      expect((await c.query("select public.set_dish_availability($1, true, 2) as s", [flan])).rows[0].s).toBe("low");
      await actAs(c, who.admin);
      expect((await c.query("select public.set_dish_availability($1, true, null) as s", [flan])).rows[0].s).toBe("available");
      // no change, no log row
      await c.query("select public.set_dish_availability($1, true, null)", [flan]);

      await actAsSuperuser(c);
      const dish = (await c.query("select is_available, servings_left, price, name, updated_by from public.menu_items where id = $1", [flan])).rows[0];
      expect(dish).toEqual({ is_available: true, servings_left: null, price: "30.00", name: "Leche flan", updated_by: who.admin });
      const log = await c.query(
        "select actor_id, details from public.activity_log where action = 'dish.set_availability' and entity_id = $1 order by id",
        [flan],
      );
      expect(log.rows.map((r) => r.actor_id)).toEqual([who.staff, who.staff, who.admin]);
      expect(log.rows[0].details).toEqual({
        from: { is_available: true, servings_left: 8 },
        to: { is_available: false, servings_left: 8 },
      });
    });
  });

  it("refuses customers, inactive staff and anonymous visitors, bad servings and unknown dishes", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);
      const flan = await dishId(c, "Leche flan");
      const call = "select public.set_dish_availability($1, $2, $3)";

      await actAs(c, who.customer);
      expect(await sqlError(c, call, [flan, false, null])).toMatchObject({ code: "42501", message: "STAFF_ONLY" });
      await actAs(c, who.inactiveStaff);
      expect(await sqlError(c, call, [flan, false, null])).toMatchObject({ code: "42501", message: "STAFF_ONLY" });
      await actAs(c, null);
      expect((await sqlError(c, call, [flan, false, null]))?.code).toBe("42501"); // no execute privilege

      await actAs(c, who.staff);
      expect(await sqlError(c, call, [flan, true, -1])).toMatchObject({ code: "22023", message: "INVALID_SERVINGS" });
      expect(await sqlError(c, call, [flan, true, 10000])).toMatchObject({ code: "22023", message: "INVALID_SERVINGS" });
      expect(await sqlError(c, call, [flan, null, 1])).toMatchObject({ code: "22023", message: "INVALID_AVAILABILITY" });
      expect(await sqlError(c, call, ["00000000-0000-4000-8000-000000000000", true, 1])).toMatchObject({
        code: "P0002",
        message: "DISH_NOT_FOUND",
      });
    });
  });
});

// ---------------------------------------------------------------------------------------------

const SAVE_DISH = "select public.admin_save_dish($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) as id";
const PHOTO = "dishes/3f0c1a7e-0000-4000-8000-000000000123.webp";
const THUMB = "dishes/3f0c1a7e-0000-4000-8000-000000000123-thumb.webp";

describe("admin_save_dish(): only admins create and edit dishes and prices (§3, §12)", () => {
  it("lets an admin create a dish and change its price, category, photo and visibility; both are logged", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);
      const snacks = await categoryId(c, "snacks");
      const desserts = await categoryId(c, "desserts");
      await actAs(c, who.admin);

      const id = (await c.query(SAVE_DISH, [null, snacks, "  Puto  ", " Steamed rice cake. ", "12.50", null, null, false, true, 60])).rows[0].id;
      await actAsSuperuser(c);
      expect((await c.query("select name, description, price, is_available, servings_left, is_demo from public.menu_items where id = $1", [id])).rows[0]).toEqual({
        name: "Puto",
        description: "Steamed rice cake.",
        price: "12.50",
        is_available: true,
        servings_left: null,
        is_demo: false,
      });

      await actAs(c, who.admin);
      await c.query(SAVE_DISH, [id, desserts, "Puto", "", "14.00", PHOTO, THUMB, true, false, 5]);
      await actAsSuperuser(c);
      expect(
        (await c.query("select category_id, description, price, photo_path, thumb_path, is_featured, is_active, sort_order from public.menu_items where id = $1", [id])).rows[0],
      ).toEqual({ category_id: desserts, description: null, price: "14.00", photo_path: PHOTO, thumb_path: THUMB, is_featured: true, is_active: false, sort_order: 5 });

      const log = await c.query("select action, details from public.activity_log where entity_id = $1 order by id", [id]);
      expect(log.rows).toEqual([
        { action: "dish.create", details: { price: 12.5 } },
        {
          action: "dish.update",
          details: { price: { from: 12.5, to: 14 }, category_changed: true, photo_changed: true, is_active: false },
        },
      ]);

      // a hidden dish leaves the public menu
      await actAs(c, null);
      expect((await menuList(c)).some((r) => r.id === id)).toBe(false);
    });
  });

  it("refuses staff, customers and anonymous visitors: staff can't change a price, name, category or photo by any path", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);
      const adobo = await dishId(c, "Chicken adobo with rice");
      const rice = await categoryId(c, "rice-meals");
      const snacks = await categoryId(c, "snacks");
      const edits = [
        [adobo, rice, "Chicken adobo with rice", null, "1.00", null, null, false, true, 10], // price
        [adobo, rice, "Free adobo", null, "75.00", null, null, false, true, 10], // name
        [adobo, snacks, "Chicken adobo with rice", null, "75.00", null, null, false, true, 10], // category
        [adobo, rice, "Chicken adobo with rice", null, "75.00", PHOTO, THUMB, false, true, 10], // photo
        [null, rice, "New dish", null, "10.00", null, null, false, true, 10], // create
      ];
      for (const user of [who.staff, who.customer, who.inactiveStaff]) {
        await actAs(c, user);
        for (const params of edits) {
          expect(await sqlError(c, SAVE_DISH, params)).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });
        }
        // the direct paths are closed too
        expect((await sqlError(c, "update public.menu_items set price = 1, name = 'x', photo_path = null where id = $1", [adobo]))?.code).toBe("42501");
      }
      await actAs(c, null);
      expect((await sqlError(c, SAVE_DISH, edits[0]))?.code).toBe("42501");

      // the staff RPC changes only availability and servings
      await actAs(c, who.staff);
      await c.query("select public.set_dish_availability($1, false, 4)", [adobo]);
      await actAsSuperuser(c);
      expect((await c.query("select name, price, category_id, photo_path from public.menu_items where id = $1", [adobo])).rows[0]).toEqual({
        name: "Chicken adobo with rice",
        price: "75.00",
        category_id: rice,
        photo_path: null,
      });
      expect(Number((await c.query("select count(*) n from public.menu_items")).rows[0].n)).toBe(32);
    });
  });

  it("validates the dish: name, description, price, photo pair, sort order, category, unique name", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);
      const rice = await categoryId(c, "rice-meals");
      await actAs(c, who.admin);
      const base = [null, rice, "Tortang talong", "Eggplant omelette.", "45.00", null, null, false, true, 10];
      const withValue = (i: number, v: unknown) => base.map((x, j) => (j === i ? v : x));
      const cases: [unknown[], string][] = [
        [withValue(2, "   "), "INVALID_DISH_NAME"],
        [withValue(2, "x".repeat(61)), "INVALID_DISH_NAME"],
        [withValue(3, "x".repeat(161)), "DESCRIPTION_TOO_LONG"],
        [withValue(4, "0"), "INVALID_PRICE"],
        [withValue(4, "-5"), "INVALID_PRICE"],
        [withValue(4, "10000.00"), "INVALID_PRICE"],
        [withValue(4, "12.345"), "INVALID_PRICE"],
        [withValue(4, null), "INVALID_PRICE"],
        [withValue(5, PHOTO), "INVALID_PHOTO"],
        [withValue(5, "../secret.webp").map((x, j) => (j === 6 ? "../secret-thumb.webp" : x)), "INVALID_PHOTO"],
        [withValue(5, PHOTO).map((x, j) => (j === 6 ? "dishes/3f0c1a7e-0000-4000-8000-000000000999-thumb.webp" : x)), "INVALID_PHOTO"],
        [withValue(9, -1), "INVALID_SORT_ORDER"],
        [withValue(1, "00000000-0000-4000-8000-000000000000"), "CATEGORY_NOT_FOUND"],
        [withValue(2, "chicken ADOBO with rice"), "DISH_NAME_TAKEN"],
      ];
      for (const [params, key] of cases) {
        expect((await sqlError(c, SAVE_DISH, params))?.message, key).toBe(key);
      }
      // the limits themselves are fine
      expect((await c.query(SAVE_DISH, withValue(4, "9999.99"))).rows[0].id).toBeTruthy();
      expect(
        (await sqlError(c, SAVE_DISH, ["00000000-0000-4000-8000-000000000000", rice, "Ghost", null, "1.00", null, null, false, true, 0]))?.message,
      ).toBe("DISH_NOT_FOUND");
    });
  });
});

// ---------------------------------------------------------------------------------------------

const SAVE_CATEGORY = "select public.admin_save_category($1, $2, $3, $4, $5) as id";

describe("admin_save_category(): admins add, rename, reorder and hide categories", () => {
  it("creates and updates with a slug from the name; refuses staff, duplicates and unknown glyphs", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);

      await actAs(c, who.staff);
      expect(await sqlError(c, SAVE_CATEGORY, [null, "Merienda", "snacks", 45, true])).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });

      await actAs(c, who.admin);
      const id = (await c.query(SAVE_CATEGORY, [null, "  Merienda & Kakanin ", "snacks", 45, true])).rows[0].id;
      expect(await sqlError(c, SAVE_CATEGORY, [null, "BREAKFAST", "breakfast", 1, true])).toMatchObject({ message: "CATEGORY_NAME_TAKEN" });
      expect(await sqlError(c, SAVE_CATEGORY, [null, "Soup", "pizza", 1, true])).toMatchObject({ message: "INVALID_ICON" });
      expect(await sqlError(c, SAVE_CATEGORY, [null, " ", "general", 1, true])).toMatchObject({ message: "INVALID_CATEGORY_NAME" });
      expect(await sqlError(c, SAVE_CATEGORY, [null, "!!!", "general", 1, true])).toMatchObject({ message: "INVALID_CATEGORY_NAME" });
      expect(await sqlError(c, SAVE_CATEGORY, ["00000000-0000-4000-8000-000000000000", "Gone", "general", 1, true])).toMatchObject({
        message: "CATEGORY_NOT_FOUND",
      });
      await c.query(SAVE_CATEGORY, [id, "Kakanin", "desserts", 65, false]);

      await actAsSuperuser(c);
      expect((await c.query("select name, slug, icon, sort_order, is_active from public.categories where id = $1", [id])).rows[0]).toEqual({
        name: "Kakanin",
        slug: "kakanin",
        icon: "desserts",
        sort_order: 65,
        is_active: false,
      });
      const log = await c.query("select action from public.activity_log where entity = 'category' and entity_id = $1 order by id", [id]);
      expect(log.rows.map((r) => r.action)).toEqual(["category.create", "category.update"]);
    });
  });
});

// ---------------------------------------------------------------------------------------------

const SAVE_SETTINGS = "select public.admin_save_settings($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)";
const DEMO_SETTINGS = [
  "BBC Cafeteria – CSU Main",
  "Pickup counter",
  [1, 2, 3, 4, 5, 6],
  "07:00",
  "17:00",
  3,
  15,
  10,
  15,
  15,
  5,
  "0.00",
  "the canteen operator",
];

describe("settings: admins save them; staff and admins pause online ordering (§5.9)", () => {
  it("lets an admin save the settings (days sorted, repeats dropped) and logs which ones changed", async () => {
    await withRollback(client, async (c) => {
      const who = await cast(c);
      await actAs(c, who.admin);
      const params = [...DEMO_SETTINGS];
      params[0] = " Kusina ng CSU ";
      params[2] = [6, 1, 3, 3, 5];
      params[4] = "16:30";
      params[11] = "500.00";
      await c.query(SAVE_SETTINGS, params);
      const s = (await c.query("select canteen_name, open_days, close_time, default_credit_limit, updated_by from public.settings")).rows[0];
      expect(s).toEqual({ canteen_name: "Kusina ng CSU", open_days: [1, 3, 5, 6], close_time: "16:30:00", default_credit_limit: "500.00", updated_by: who.admin });
      const log = (await c.query("select details from public.activity_log where action = 'settings.update'")).rows[0];
      expect(log.details).toEqual({ changed: ["canteen_name", "close_time", "default_credit_limit", "open_days"] });
    });
  });

  it("refuses staff and customers, bad hours and out-of-range values", async () => {
    await withRollback(client, async (c) => {
      const who = await cast(c);
      for (const user of [who.staff, who.customer]) {
        await actAs(c, user);
        expect(await sqlError(c, SAVE_SETTINGS, DEMO_SETTINGS)).toMatchObject({ code: "42501", message: "ADMIN_ONLY" });
      }
      await actAs(c, null);
      expect((await sqlError(c, SAVE_SETTINGS, DEMO_SETTINGS))?.code).toBe("42501");

      await actAs(c, who.admin);
      const withValue = (i: number, v: unknown) => DEMO_SETTINGS.map((x, j) => (j === i ? v : x));
      expect(await sqlError(c, SAVE_SETTINGS, withValue(4, "07:00"))).toMatchObject({ code: "22023", message: "INVALID_HOURS" });
      expect(await sqlError(c, SAVE_SETTINGS, withValue(3, "18:00"))).toMatchObject({ message: "INVALID_HOURS" });
      expect((await sqlError(c, SAVE_SETTINGS, withValue(2, [0, 1])))?.message).toBe("INVALID_SETTING:settings_open_days");
      expect((await sqlError(c, SAVE_SETTINGS, withValue(6, 0)))?.message).toMatch(/^INVALID_SETTING:/);
      expect((await sqlError(c, SAVE_SETTINGS, withValue(8, 7)))?.message).toMatch(/^INVALID_SETTING:/);
      expect((await sqlError(c, SAVE_SETTINGS, withValue(11, "-1")))?.message).toMatch(/^INVALID_SETTING:/);
      expect((await sqlError(c, SAVE_SETTINGS, withValue(0, "  ")))?.message).toMatch(/^INVALID_SETTING:/);
      expect((await sqlError(c, SAVE_SETTINGS, withValue(5, null)))?.message).toBe("INVALID_SETTING:max_active_orders");
    });
  });

  it("lets staff and admins pause and resume online ordering with a message; customers can't", async () => {
    await withRollback(client, async (c) => {
      const who = await cast(c);
      await pinNow(c, "2026-11-30 11:00:00+08"); // Monday, open

      await actAs(c, who.customer);
      expect(await sqlError(c, "select public.set_ordering_paused(true, 'x')")).toMatchObject({ message: "STAFF_ONLY" });
      await actAs(c, null);
      expect((await sqlError(c, "select public.set_ordering_paused(true, 'x')"))?.code).toBe("42501");

      await actAs(c, who.staff);
      await c.query("select public.set_ordering_paused(true, '  The kitchen is catching up. Back at 12:30 PM.  ')");
      expect(await status(c)).toMatchObject({ state: "paused", pause_message: "The kitchen is catching up. Back at 12:30 PM." });
      expect(await sqlError(c, "select public.set_ordering_paused(true, $1)", ["x".repeat(121)])).toMatchObject({
        message: "PAUSE_MESSAGE_TOO_LONG",
      });

      await actAs(c, who.admin);
      await c.query("select public.set_ordering_paused(false, 'ignored')");
      expect(await status(c)).toMatchObject({ state: "open", pause_message: null });
      await actAsSuperuser(c);
      expect((await c.query("select ordering_paused, pause_message from public.settings")).rows[0]).toEqual({ ordering_paused: false, pause_message: null });
      const log = await c.query("select actor_id, action from public.activity_log where entity = 'settings' order by id");
      expect(log.rows).toEqual([
        { actor_id: who.staff, action: "ordering.pause" },
        { actor_id: who.admin, action: "ordering.resume" },
      ]);
    });
  });

  it("canteen_info() gives anyone the public settings", async () => {
    await withRollback(client, async (c) => {
      await actAs(c, null);
      const info = (await c.query("select * from public.canteen_info()")).rows[0];
      expect(info).toEqual({
        canteen_name: "BBC Cafeteria – CSU Main",
        pickup_counter: "Pickup counter",
        open_days: [1, 2, 3, 4, 5, 6],
        open_time: "07:00:00",
        close_time: "17:00:00",
        max_active_orders: 3,
        max_lines_per_order: 15,
        max_qty_per_dish: 10,
        pickup_slot_minutes: 15,
        min_lead_minutes: 15,
        low_stock_threshold: 5,
        privacy_contact: "the canteen operator",
      });
    });
  });
});

// ---------------------------------------------------------------------------------------------

describe("canteen_status() at pinned times (DEMO hours Mon–Sat 7:00 AM–5:00 PM, Asia/Manila)", () => {
  // 30 Nov 2026 is a Monday; 5 Dec a Saturday; 6 Dec a Sunday.
  const cases: { at: string; label: string; state: string; closes?: string; opens?: string | null }[] = [
    { at: "2026-11-30 06:59:59+08", label: "Monday before opening", state: "closed", opens: "2026-11-30T07:00:00+08:00" },
    { at: "2026-11-30 07:00:00+08", label: "Monday at opening", state: "open", closes: "2026-11-30T17:00:00+08:00" },
    { at: "2026-11-30 12:15:00+08", label: "Monday lunch", state: "open", closes: "2026-11-30T17:00:00+08:00" },
    { at: "2026-11-30 16:59:59+08", label: "Monday just before closing", state: "open", closes: "2026-11-30T17:00:00+08:00" },
    { at: "2026-11-30 17:00:00+08", label: "Monday at closing", state: "closed", opens: "2026-12-01T07:00:00+08:00" },
    { at: "2026-11-30 22:00:00+08", label: "Monday night", state: "closed", opens: "2026-12-01T07:00:00+08:00" },
    { at: "2026-12-05 10:00:00+08", label: "Saturday morning", state: "open", closes: "2026-12-05T17:00:00+08:00" },
    { at: "2026-12-05 17:30:00+08", label: "Saturday after closing", state: "closed", opens: "2026-12-07T07:00:00+08:00" },
    { at: "2026-12-06 12:00:00+08", label: "Sunday noon", state: "closed", opens: "2026-12-07T07:00:00+08:00" },
    // the instant is UTC Monday 23:30, which is already Tuesday 7:30 AM in Manila
    { at: "2026-11-30 23:30:00+00", label: "UTC Monday night = Manila Tuesday morning", state: "open", closes: "2026-12-01T17:00:00+08:00" },
  ];

  it.each(cases)("$label ($at): $state", async ({ at, state, closes, opens }) => {
    await withRollback(client, async (c) => {
      await pinNow(c, at);
      await actAs(c, null); // anonymous visitors may ask
      const s = await status(c);
      expect(s.state).toBe(state);
      expect(iso(s.now_at)).toBe(new Date(at.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).toISOString());
      expect(iso(s.closes_at)).toBe(closes ? new Date(closes).toISOString() : null);
      expect(iso(s.opens_at)).toBe(opens ? new Date(opens).toISOString() : null);
      expect(s.pause_message).toBeNull();
    });
  });

  it("is paused (with the message) whenever ordering is paused, even outside the hours", async () => {
    await withRollback(client, async (c) => {
      await c.query("update public.settings set ordering_paused = true, pause_message = 'Closed for the foundation day.'");
      for (const at of ["2026-11-30 11:00:00+08", "2026-12-06 11:00:00+08"]) {
        await pinNow(c, at);
        expect(await status(c)).toMatchObject({ state: "paused", pause_message: "Closed for the foundation day.", closes_at: null, opens_at: null });
      }
    });
  });

  it("handles other hours and days: Sunday-only, no open days, and a missing settings row", async () => {
    await withRollback(client, async (c) => {
      await c.query("update public.settings set open_days = '{7}', open_time = '09:30', close_time = '12:00'");
      await pinNow(c, "2026-12-06 09:29:00+08");
      expect(iso((await status(c)).opens_at)).toBe(new Date("2026-12-06T09:30:00+08:00").toISOString());
      await pinNow(c, "2026-12-06 11:59:00+08");
      expect(await status(c)).toMatchObject({ state: "open" });
      await pinNow(c, "2026-12-06 12:00:00+08");
      expect(iso((await status(c)).opens_at)).toBe(new Date("2026-12-13T09:30:00+08:00").toISOString());

      await c.query("update public.settings set open_days = '{}'");
      expect(await status(c)).toMatchObject({ state: "closed", opens_at: null });

      await c.query("alter table public.settings disable trigger settings_guard");
      await c.query("delete from public.settings");
      expect(await status(c)).toMatchObject({ state: "closed", opens_at: null, closes_at: null });
    });
  });

  it("canteen_today() is the Manila date of canteen_now()", async () => {
    await withRollback(client, async (c) => {
      await pinNow(c, "2026-11-30 16:30:00+00"); // Tuesday 00:30 in Manila
      const r = (await c.query("select public.canteen_today()::text as today")).rows[0];
      expect(r.today).toBe("2026-12-01");
    });
  });
});

describe("app.now_override is ignored for API requests (session user = authenticator)", () => {
  it("can't move the canteen's clock from an anon or authenticated request", async () => {
    const existed = (await client.query("select 1 from pg_roles where rolname = 'authenticator'")).rowCount === 1;
    if (!existed) {
      // like Supabase: PostgREST logs in as authenticator, then switches to anon / authenticated
      await client.query("create role authenticator login noinherit");
      await client.query("grant anon, authenticated to authenticator");
    }
    const url = TEST_DATABASE_URL.replace(/^postgres(ql)?:\/\/postgres@/, "postgresql://authenticator@");
    expect(url).not.toBe(TEST_DATABASE_URL);
    const api = new pg.Client({ connectionString: url });
    try {
      await api.connect();
      for (const role of ["anon", "authenticated"]) {
        await api.query("begin");
        await api.query(`set local role ${role}`);
        await api.query("select set_config('app.now_override', '2001-01-01 12:00:00+08', true)");
        const r = (
          await api.query(
            `select session_user::text as s, current_user::text as u,
                    abs(extract(epoch from public.canteen_now() - now())) < 5 as real_now,
                    public.canteen_today() = (now() at time zone 'Asia/Manila')::date as real_today,
                    (select now_at from public.canteen_status()) > '2020-01-01'::timestamptz as status_real`,
          )
        ).rows[0];
        await api.query("rollback");
        expect(r).toEqual({ s: "authenticator", u: role, real_now: true, real_today: true, status_real: true });
      }
      // control: the test superuser still gets the pinned time
      await withRollback(client, async (c) => {
        await pinNow(c, "2001-01-01 12:00:00+08");
        expect((await c.query("select public.canteen_today()::text as t")).rows[0].t).toBe("2001-01-01");
      });
    } finally {
      await api.end().catch(() => undefined);
      if (!existed) await client.query("drop role authenticator");
    }
  });
});

// ---------------------------------------------------------------------------------------------

describe("menu-photos storage: public read, admin-only writes (§9 rule 5)", () => {
  const insertObject = "insert into storage.objects (bucket_id, name) values ('menu-photos', $1)";

  it("is a public bucket that takes WebP up to 5 MB", async () => {
    const { rows } = await client.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'menu-photos'");
    expect(rows).toEqual([{ public: true, file_size_limit: "5242880", allowed_mime_types: ["image/webp"] }]);
  });

  it("lets an admin upload, replace and delete; staff, customers and anonymous visitors can't", async () => {
    await withRollback(client, async (c) => {
      const who = await cast(c);
      await actAs(c, who.admin);
      await c.query(insertObject, [PHOTO]);
      await c.query(insertObject, [THUMB]);

      for (const user of [who.staff, who.customer, who.inactiveStaff, null]) {
        await actAs(c, user);
        const label = user ?? "anon";
        expect((await sqlError(c, insertObject, ["dishes/3f0c1a7e-0000-4000-8000-000000000456.webp"]))?.code, label).toBe("42501");
        // they can see the objects (public read) but not change or remove them
        expect((await c.query("select name from storage.objects where bucket_id = 'menu-photos' order by name")).rows.length, label).toBe(2);
        expect((await c.query("update storage.objects set name = 'dishes/x.webp' where bucket_id = 'menu-photos'")).rowCount, label).toBe(0);
        expect((await c.query("delete from storage.objects where bucket_id = 'menu-photos'")).rowCount, label).toBe(0);
      }

      await actAs(c, who.admin);
      expect((await c.query("update storage.objects set metadata = '{}' where bucket_id = 'menu-photos' and name = $1", [PHOTO])).rowCount).toBe(1);
      expect((await c.query("delete from storage.objects where bucket_id = 'menu-photos'")).rowCount).toBe(2);
      // the admin policy is for this bucket only
      await actAsSuperuser(c);
      await c.query("insert into storage.buckets (id, name) values ('other', 'other')");
      await actAs(c, who.admin);
      expect((await sqlError(c, "insert into storage.objects (bucket_id, name) values ('other', 'a.webp')"))?.code).toBe("42501");
    });
  });
});

describe("function privileges", () => {
  it("anonymous visitors may call the public reads but none of the staff or admin RPCs", async () => {
    const { rows } = await client.query(
      `select p.oid::regprocedure::text as fn, has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as auth
         from pg_proc p
        where p.pronamespace = 'public'::regnamespace
          and p.proname in ('menu_list', 'menu_categories', 'canteen_status', 'canteen_info', 'canteen_now', 'canteen_today',
                            'staff_menu_list', 'set_dish_availability', 'set_ordering_paused',
                            'admin_save_dish', 'admin_save_category', 'admin_save_settings', 'menu_tables_guard')`,
    );
    const byName = Object.fromEntries(rows.map((r) => [r.fn.split("(")[0].replace("public.", ""), { anon: r.anon, auth: r.auth }]));
    for (const fn of ["menu_list", "menu_categories", "canteen_status", "canteen_info", "canteen_now", "canteen_today"]) {
      expect(byName[fn], fn).toEqual({ anon: true, auth: true });
    }
    for (const fn of ["staff_menu_list", "set_dish_availability", "set_ordering_paused", "admin_save_dish", "admin_save_category", "admin_save_settings"]) {
      expect(byName[fn], fn).toEqual({ anon: false, auth: true });
    }
    expect(byName.menu_tables_guard).toEqual({ anon: false, auth: false });
  });

  it("staff_menu_list() lists hidden dishes too, for staff and admins only", async () => {
    await withRollback(client, async (c) => {
      await seed(c);
      const who = await cast(c);
      await c.query("update public.menu_items set is_active = false where name = 'Tapsilog'");
      await actAs(c, who.staff);
      const all = (await c.query("select name, is_active, availability from public.staff_menu_list()")).rows;
      expect(all).toHaveLength(32);
      expect(all.find((r) => r.name === "Tapsilog")).toMatchObject({ is_active: false });
      expect((await c.query("select * from public.staff_menu_list('drinks')")).rows).toHaveLength(5);
      await actAs(c, who.customer);
      expect(await sqlError(c, "select * from public.staff_menu_list()")).toMatchObject({ message: "STAFF_ONLY" });
    });
  });
});
