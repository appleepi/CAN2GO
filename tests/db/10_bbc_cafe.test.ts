/**
 * BBC Cafe (D-108), migration 20261129090000_bbc_cafe_settings.sql.
 *
 * The cafe that uses CAN2GO is BBC Cafeteria – CSU Main. The settings row the
 * first menu migration created now carries its name, the column defaults do
 * too, and the migration's renames only touch the untouched demo values (an
 * admin's own name is never overwritten). Anyone can read it through
 * canteen_info() (the ticket and the receipt print it). §5.9.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { actAs, connect, withRollback } from "./helpers";

const MIGRATION = readFileSync(
  path.join(__dirname, "../../supabase/migrations/20261129090000_bbc_cafe_settings.sql"),
  "utf8",
);

let client: pg.Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.end();
});

describe("BBC Cafe settings (D-108)", () => {
  it("the settings row and canteen_info() name the cafe", async () => {
    await withRollback(client, async (c) => {
      const row = (await c.query("select canteen_name, pickup_counter from public.settings")).rows[0];
      expect(row).toEqual({ canteen_name: "BBC Cafeteria – CSU Main", pickup_counter: "Pickup counter" });
      await actAs(c, null);
      const info = (await c.query("select canteen_name, pickup_counter from public.canteen_info()")).rows[0];
      expect(info).toEqual({ canteen_name: "BBC Cafeteria – CSU Main", pickup_counter: "Pickup counter" });
    });
  });

  it("the column defaults are the cafe's", async () => {
    await withRollback(client, async (c) => {
      const defaults = (
        await c.query(
          `select column_name, column_default from information_schema.columns
            where table_schema = 'public' and table_name = 'settings'
              and column_name in ('canteen_name', 'pickup_counter') order by column_name`,
        )
      ).rows;
      expect(defaults).toEqual([
        { column_name: "canteen_name", column_default: "'BBC Cafeteria – CSU Main'::text" },
        { column_name: "pickup_counter", column_default: "'Pickup counter'::text" },
      ]);
    });
  });

  it("re-running the migration renames the old demo values but keeps a name an admin typed", async () => {
    await withRollback(client, async (c) => {
      await c.query("update public.settings set canteen_name = 'CAN2GO Demo Canteen', pickup_counter = 'Pickup counter, main canteen'");
      await c.query(MIGRATION);
      expect((await c.query("select canteen_name, pickup_counter from public.settings")).rows[0]).toEqual({
        canteen_name: "BBC Cafeteria – CSU Main",
        pickup_counter: "Pickup counter",
      });

      await c.query("update public.settings set canteen_name = 'BBC Cafe, Engineering Building', pickup_counter = 'Window 2'");
      await c.query(MIGRATION);
      expect((await c.query("select canteen_name, pickup_counter from public.settings")).rows[0]).toEqual({
        canteen_name: "BBC Cafe, Engineering Building",
        pickup_counter: "Window 2",
      });
    });
  });
});
