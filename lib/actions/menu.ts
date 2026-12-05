"use server";
/**
 * Menu and settings Server Actions (§5.2, §5.9, §12 layer 2). Each one
 * re-checks access with the same pure function as proxy.ts (via
 * getStaffAccess) for the page it belongs to, validates with zod, and calls a
 * role-checked SQL function, which checks the role a third time.
 *
 *   /staff/menu            (staff + admin)  set availability and servings
 *   /staff                 (staff + admin)  pause / resume online ordering
 *   /staff/menu/new, [id]  (admin)          create / edit a dish
 *   /staff/menu/categories (admin)          create / edit a category
 *   /staff/settings        (admin)          save the settings
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getStaffAccess } from "@/lib/data/viewer";
import { friendlyDbError, SYSTEM_NOT_SET_UP } from "@/lib/errors";
import { failed, formObject, invalid, succeeded, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { availabilitySchema, categorySchema, dishSchema, pauseSchema, settingsSchema } from "@/lib/validation/menu";

const NO_ACCESS = {
  staff: "Sign in with a staff account to do that.",
  admin: "Only the owner (admin) can change the menu, prices and settings.",
};

async function refused(route: string, who: keyof typeof NO_ACCESS): Promise<FormState | null> {
  const access = await getStaffAccess(route);
  return access.ok ? null : failed(NO_ACCESS[who]);
}

/** The sold-out switch and the servings field on /staff/menu. */
export async function setAvailabilityAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const denied = await refused("/staff/menu", "staff");
  if (denied) return denied;

  const values = formObject(formData);
  const parsed = availabilitySchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(SYSTEM_NOT_SET_UP, values);
  const { data, error } = await supabase.rpc("set_dish_availability", {
    p_dish_id: parsed.data.dishId,
    p_is_available: parsed.data.available,
    p_servings_left: parsed.data.servings,
  });
  if (error) return failed(friendlyDbError(error), values);

  refresh();
  return succeeded(data === "sold_out" ? "Saved. Shown as sold out." : "Saved.");
}

/** Pause or resume online ordering (staff and admin; the board switch arrives in Phase 4). */
export async function setOrderingPausedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const denied = await refused("/staff", "staff");
  if (denied) return denied;

  const values = formObject(formData);
  const parsed = pauseSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(SYSTEM_NOT_SET_UP, values);
  const { error } = await supabase.rpc("set_ordering_paused", { p_paused: parsed.data.paused, p_message: parsed.data.message });
  if (error) return failed(friendlyDbError(error), values);

  refresh();
  return succeeded(parsed.data.paused ? "Online ordering is paused." : "Online ordering is open again.");
}

/** Create (no id) or edit a dish (admin). A new dish goes back to the menu list. */
export async function saveDishAction(_prev: FormState, formData: FormData): Promise<FormState> {
  // /staff/menu/new and /staff/menu/[id] are both admin-only (one route class)
  const denied = await refused("/staff/menu/new", "admin");
  if (denied) return denied;

  const values = formObject(formData);
  const parsed = dishSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const d = parsed.data;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(SYSTEM_NOT_SET_UP, values);
  const { error } = await supabase.rpc("admin_save_dish", {
    p_id: d.id,
    p_category_id: d.categoryId,
    p_name: d.name,
    p_description: d.description,
    p_price: d.price,
    p_photo_path: d.photoPath,
    p_thumb_path: d.thumbPath,
    p_is_featured: d.featured,
    p_is_active: d.active,
    p_sort_order: d.sortOrder,
  });
  if (error) return failed(friendlyDbError(error), values);

  if (!d.id) redirect("/staff/menu");
  refresh();
  return succeeded("Changes saved.");
}

/** Create (no id) or edit a category (admin). */
export async function saveCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const denied = await refused("/staff/menu/categories", "admin");
  if (denied) return denied;

  const values = formObject(formData);
  const parsed = categorySchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const c = parsed.data;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(SYSTEM_NOT_SET_UP, values);
  const { error } = await supabase.rpc("admin_save_category", {
    p_id: c.id,
    p_name: c.name,
    p_icon: c.icon,
    p_sort_order: c.sortOrder,
    p_is_active: c.active,
  });
  if (error) return failed(friendlyDbError(error), values);

  refresh();
  return succeeded(c.id ? "Category saved." : "Category added.");
}

/** Everything on /staff/settings except the pause (admin). */
export async function saveSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const denied = await refused("/staff/settings", "admin");
  if (denied) return denied;

  const values = formObject(formData);
  const parsed = settingsSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const s = parsed.data;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(SYSTEM_NOT_SET_UP, values);
  const { error } = await supabase.rpc("admin_save_settings", {
    p_canteen_name: s.canteenName,
    p_pickup_counter: s.pickupCounter,
    p_open_days: s.openDays,
    p_open_time: s.openTime,
    p_close_time: s.closeTime,
    p_max_active_orders: s.maxActiveOrders,
    p_max_lines_per_order: s.maxLinesPerOrder,
    p_max_qty_per_dish: s.maxQtyPerDish,
    p_pickup_slot_minutes: s.pickupSlotMinutes,
    p_min_lead_minutes: s.minLeadMinutes,
    p_low_stock_threshold: s.lowStockThreshold,
    p_default_credit_limit: s.defaultCreditLimit,
    p_privacy_contact: s.privacyContact,
  });
  if (error) return failed(friendlyDbError(error), values);

  refresh();
  return succeeded("Settings saved.");
}
