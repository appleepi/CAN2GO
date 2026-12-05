"use server";
/**
 * Admin Server Actions for /staff/data (plan §3, §6, §12 layer 2): re-check
 * access with the same pure function as proxy.ts (getStaffAccess on an
 * admin-only route), validate with zod, then call clear_demo_data(), which
 * checks the admin role a third time and removes only demo rows (D-88).
 *
 * Photos of deleted demo dishes are removed from the menu-photos bucket with
 * the admin's own session (the storage policies let admins delete there). If
 * that fails, the rows are already gone; the message says so.
 */
import { refresh } from "next/cache";
import { countsText } from "@/lib/activity/labels";
import { getStaffAccess } from "@/lib/data/viewer";
import { BACKEND_UNAVAILABLE, friendlyDbError } from "@/lib/errors";
import { failed, formObject, invalid, succeeded, type FormState } from "@/lib/forms";
import { MENU_PHOTOS_BUCKET } from "@/lib/images/bucket";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { clearDemoSchema } from "@/lib/validation/admin";

type ClearResult = {
  deleted?: Record<string, number>;
  kept?: Record<string, number>;
  photo_paths?: unknown[];
};

export async function clearDemoDataAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const access = await getStaffAccess("/staff/data");
  if (!access.ok) return failed("Only the owner (admin) can clear demo data.");

  const values = formObject(formData);
  const parsed = clearDemoSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(BACKEND_UNAVAILABLE);
  const { data, error } = await supabase.rpc("clear_demo_data");
  if (error) return failed(friendlyDbError(error));

  const result = (data ?? {}) as ClearResult;
  const paths = (result.photo_paths ?? []).filter((p): p is string => typeof p === "string");
  let photoNote = "";
  if (paths.length > 0) {
    const { error: removeError } = await supabase.storage.from(MENU_PHOTOS_BUCKET).remove(paths);
    photoNote = removeError ? " The demo dishes' photo files couldn't be removed; delete them in Supabase Storage (menu-photos)." : "";
  }

  refresh();
  const deleted = countsText(result.deleted);
  const kept = countsText(result.kept);
  return succeeded(
    (deleted ? `Demo data cleared: ${deleted}.` : "There was no demo data to clear.") +
      (kept ? ` Kept ${kept} that real orders use.` : "") +
      photoNote,
  );
}
