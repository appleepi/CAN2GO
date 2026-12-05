import "server-only";
import { connection } from "next/server";
import { toGlyphKey } from "@/lib/menu/glyphs";
import type { AvailabilityState, CanteenInfo, CanteenStatus, MenuCategory, MenuData, MenuDish } from "@/lib/menu/types";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { Loaded } from "./types";

/**
 * Today's menu and the canteen status for the home page and /cart (§5.2).
 *
 * Reads as an anonymous visitor (the public client): the SECURITY DEFINER
 * functions menu_list(), menu_categories(), canteen_status() and
 * canteen_info() return public columns only (§9 rule 2). Never throws: no
 * backend -> "not_configured", any error -> "unavailable", and the page shows
 * "The menu didn't load".
 */

type SupabasePublic = NonNullable<ReturnType<typeof createSupabasePublicClient>>;

export const MENU_PHOTOS_BUCKET = "menu-photos";

type DishRow = {
  id: string;
  category_id: string;
  category_slug: string;
  category_name: string;
  category_icon: string;
  name: string;
  description: string | null;
  price: string | number;
  photo_path: string | null;
  thumb_path: string | null;
  availability: AvailabilityState;
  servings_left: number | null;
  is_featured: boolean;
};

/** numeric arrives as a string or a number depending on the driver; always show two decimals. */
export function priceString(value: string | number): string {
  return typeof value === "number" ? value.toFixed(2) : value;
}

export function toMenuDish(r: DishRow, publicUrl: (path: string) => string): MenuDish {
  return {
    id: r.id,
    categoryId: r.category_id,
    categorySlug: r.category_slug,
    categoryName: r.category_name,
    categoryIcon: toGlyphKey(r.category_icon),
    name: r.name,
    description: r.description,
    price: priceString(r.price),
    photoUrl: r.photo_path ? publicUrl(r.photo_path) : null,
    thumbUrl: r.thumb_path ? publicUrl(r.thumb_path) : null,
    availability: r.availability,
    servingsLeft: r.servings_left,
    isFeatured: r.is_featured,
  };
}

type StatusRow = {
  state: "open" | "closed" | "paused";
  now_at: string;
  closes_at: string | null;
  opens_at: string | null;
  pause_message: string | null;
};

export function toCanteenStatus(r: StatusRow): CanteenStatus {
  if (r.state === "open" && r.closes_at) return { state: "open", now: r.now_at, closesAt: r.closes_at };
  if (r.state === "paused") return { state: "paused", now: r.now_at, message: r.pause_message };
  return { state: "closed", now: r.now_at, opensAt: r.opens_at };
}

type InfoRow = {
  canteen_name: string;
  pickup_counter: string;
  max_active_orders: number;
  pickup_slot_minutes: number;
  min_lead_minutes: number;
  max_lines_per_order: number;
  max_qty_per_dish: number;
  low_stock_threshold: number;
  privacy_contact: string;
};

export function toCanteenInfo(r: InfoRow): CanteenInfo {
  return {
    canteenName: r.canteen_name,
    pickupCounter: r.pickup_counter,
    limits: { maxLines: r.max_lines_per_order, maxQty: r.max_qty_per_dish },
    ordering: { slotMinutes: r.pickup_slot_minutes, leadMinutes: r.min_lead_minutes, maxActiveOrders: r.max_active_orders },
    lowStockThreshold: r.low_stock_threshold,
    privacyContact: r.privacy_contact,
  };
}

function publicUrlFor(supabase: SupabasePublic) {
  return (path: string) => supabase.storage.from(MENU_PHOTOS_BUCKET).getPublicUrl(path).data.publicUrl;
}

export type MenuQuery = { search?: string | null; category?: string | null };

export async function loadMenu(query: MenuQuery = {}): Promise<Loaded<MenuData>> {
  // Render at request time: availability and the status change during the day.
  await connection();
  const supabase = createSupabasePublicClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const [dishes, categories, status, info] = await Promise.all([
      supabase.rpc("menu_list", { p_search: query.search || null, p_category: query.category || null }),
      supabase.rpc("menu_categories"),
      supabase.rpc("canteen_status").single<StatusRow>(),
      supabase.rpc("canteen_info").single<InfoRow>(),
    ]);
    if (dishes.error || categories.error || status.error || info.error) return { ok: false, reason: "unavailable" };
    if (!Array.isArray(dishes.data) || !Array.isArray(categories.data)) return { ok: false, reason: "unavailable" };
    const publicUrl = publicUrlFor(supabase);
    return {
      ok: true,
      data: {
        status: toCanteenStatus(status.data),
        info: toCanteenInfo(info.data),
        categories: (categories.data as { id: string; slug: string; name: string; icon: string }[]).map(
          (c): MenuCategory => ({ id: c.id, slug: c.slug, name: c.name, icon: toGlyphKey(c.icon) }),
        ),
        dishes: (dishes.data as DishRow[]).map((r) => toMenuDish(r, publicUrl)),
      },
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** Just the public settings (e.g. /privacy's contact). Null when they can't be read. */
export async function loadCanteenInfo(): Promise<CanteenInfo | null> {
  await connection();
  const supabase = createSupabasePublicClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc("canteen_info").single<InfoRow>();
    return error || !data ? null : toCanteenInfo(data);
  } catch {
    return null;
  }
}

/** Just the canteen status (open / closed / paused, and "now"), e.g. for the board's pause switch. */
export async function loadCanteenStatus(): Promise<CanteenStatus | null> {
  await connection();
  const supabase = createSupabasePublicClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc("canteen_status").single<StatusRow>();
    return error || !data ? null : toCanteenStatus(data);
  } catch {
    return null;
  }
}
