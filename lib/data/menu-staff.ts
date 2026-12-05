import "server-only";
import { toGlyphKey } from "@/lib/menu/glyphs";
import type { AvailabilityState, GlyphKey } from "@/lib/menu/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { MENU_PHOTOS_BUCKET, priceString } from "./menu";
import type { Loaded } from "./types";

/**
 * Page data for the staff menu screens (§5.2, §5.9): the availability panel,
 * the admin dish form, categories and settings. Every loader reads as the
 * signed-in user, so RLS and the role checks in SQL apply. Never throws.
 */

export type StaffDish = {
  id: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  categoryIcon: GlyphKey;
  categoryActive: boolean;
  name: string;
  price: string;
  thumbUrl: string | null;
  isAvailable: boolean;
  servingsLeft: number | null;
  availability: AvailabilityState;
  isFeatured: boolean;
  isActive: boolean;
};

export type StaffCategory = {
  id: string;
  name: string;
  slug: string;
  icon: GlyphKey;
  sortOrder: number;
  isActive: boolean;
  dishCount: number;
};

/** The dish form's values (admin). */
export type DishEdit = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: string;
  photoPath: string | null;
  thumbPath: string | null;
  photoUrl: string | null;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
};

/** The settings form's values (admin). Times as "HH:MM". */
export type SettingsEdit = {
  canteenName: string;
  pickupCounter: string;
  openDays: number[];
  openTime: string;
  closeTime: string;
  orderingPaused: boolean;
  pauseMessage: string | null;
  maxActiveOrders: number;
  maxLinesPerOrder: number;
  maxQtyPerDish: number;
  pickupSlotMinutes: number;
  minLeadMinutes: number;
  lowStockThreshold: number;
  defaultCreditLimit: string;
  privacyContact: string;
};

type Server = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

function publicUrl(supabase: Server, path: string | null): string | null {
  return path ? supabase.storage.from(MENU_PHOTOS_BUCKET).getPublicUrl(path).data.publicUrl : null;
}

/** "07:00:00" -> "07:00". */
const hhmm = (t: string) => t.slice(0, 5);

/** /staff/menu: every dish (hidden ones too), optionally one category. */
export async function loadStaffMenu(category: string | null): Promise<Loaded<{ dishes: StaffDish[]; categories: StaffCategory[] }>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const [dishes, categories] = await Promise.all([
      supabase.rpc("staff_menu_list", { p_category: category }),
      loadCategoriesWith(supabase),
    ]);
    if (dishes.error || !Array.isArray(dishes.data) || !categories) return { ok: false, reason: "unavailable" };
    return {
      ok: true,
      data: {
        categories,
        dishes: dishes.data.map(
          (r): StaffDish => ({
            id: r.id,
            categoryId: r.category_id,
            categorySlug: r.category_slug,
            categoryName: r.category_name,
            categoryIcon: toGlyphKey(r.category_icon),
            categoryActive: r.category_active,
            name: r.name,
            price: priceString(r.price),
            thumbUrl: publicUrl(supabase, r.thumb_path),
            isAvailable: r.is_available,
            servingsLeft: r.servings_left,
            availability: r.availability,
            isFeatured: r.is_featured,
            isActive: r.is_active,
          }),
        ),
      },
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

async function loadCategoriesWith(supabase: Server): Promise<StaffCategory[] | null> {
  const [categories, dishes] = await Promise.all([
    supabase.from("categories").select("id, name, slug, icon, sort_order, is_active").order("sort_order").order("name"),
    supabase.from("menu_items").select("category_id"),
  ]);
  if (categories.error || dishes.error || !Array.isArray(categories.data) || !Array.isArray(dishes.data)) return null;
  const counts = new Map<string, number>();
  for (const d of dishes.data) counts.set(d.category_id, (counts.get(d.category_id) ?? 0) + 1);
  return categories.data.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    icon: toGlyphKey(c.icon),
    sortOrder: c.sort_order,
    isActive: c.is_active,
    dishCount: counts.get(c.id) ?? 0,
  }));
}

/** /staff/menu/categories and the dish form's category list (admin). */
export async function loadCategories(): Promise<Loaded<StaffCategory[]>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const categories = await loadCategoriesWith(supabase);
    return categories ? { ok: true, data: categories } : { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** /staff/menu/[id] (admin). `data` is null when there is no such dish. */
export async function loadDish(id: string): Promise<Loaded<DishEdit | null>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: true, data: null };
  try {
    const { data, error } = await supabase
      .from("menu_items")
      .select("id, category_id, name, description, price, photo_path, thumb_path, is_featured, is_active, sort_order")
      .eq("id", id)
      .maybeSingle();
    if (error) return { ok: false, reason: "unavailable" };
    if (!data) return { ok: true, data: null };
    return {
      ok: true,
      data: {
        id: data.id,
        categoryId: data.category_id,
        name: data.name,
        description: data.description,
        price: priceString(data.price),
        photoPath: data.photo_path,
        thumbPath: data.thumb_path,
        photoUrl: publicUrl(supabase, data.photo_path),
        isFeatured: data.is_featured,
        isActive: data.is_active,
        sortOrder: data.sort_order,
      },
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** /staff/settings (admin; staff can read the row too, RLS). */
export async function loadSettings(): Promise<Loaded<SettingsEdit>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.from("settings").select("*").maybeSingle();
    if (error || !data) return { ok: false, reason: "unavailable" };
    return {
      ok: true,
      data: {
        canteenName: data.canteen_name,
        pickupCounter: data.pickup_counter,
        openDays: data.open_days,
        openTime: hhmm(data.open_time),
        closeTime: hhmm(data.close_time),
        orderingPaused: data.ordering_paused,
        pauseMessage: data.pause_message,
        maxActiveOrders: data.max_active_orders,
        maxLinesPerOrder: data.max_lines_per_order,
        maxQtyPerDish: data.max_qty_per_dish,
        pickupSlotMinutes: data.pickup_slot_minutes,
        minLeadMinutes: data.min_lead_minutes,
        lowStockThreshold: data.low_stock_threshold,
        defaultCreditLimit: priceString(data.default_credit_limit),
        privacyContact: data.privacy_contact,
      },
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
