"use server";
/**
 * Staff Server Actions (§3, §5.1, §12 layer 2). Each one re-checks access with
 * the same pure function as proxy.ts (decideStaffAccess, via getStaffAccess)
 * for the page it belongs to, validates with zod, and calls a role-checked SQL
 * function, which checks the role a third time.
 *
 *   /staff/users      (admin): change role, deactivate / reactivate
 *   /staff/customers  (staff): save the staff note on a customer
 */
import { refresh } from "next/cache";
import { getStaffAccess } from "@/lib/data/viewer";
import { BACKEND_UNAVAILABLE, friendlyDbError, GENERIC_ERROR } from "@/lib/errors";
import { failed, formObject, invalid, succeeded, type FormState } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { customerNoteSchema, setActiveSchema, setRoleSchema } from "@/lib/validation/accounts";

const NO_ACCESS: Record<string, string> = {
  "/staff/users": "Only the owner (admin) can manage users.",
  "/staff/customers": "Sign in with a staff account to do that.",
};

async function checkAccess(route: "/staff/users" | "/staff/customers"): Promise<FormState | null> {
  const access = await getStaffAccess(route);
  return access.ok ? null : failed(NO_ACCESS[route]);
}

export async function setRoleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const refused = await checkAccess("/staff/users");
  if (refused) return refused;

  const parsed = setRoleSchema.safeParse(formObject(formData));
  if (!parsed.success) return failed("Choose a role.");

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(BACKEND_UNAVAILABLE);
  const { error } = await supabase.rpc("admin_set_role", { p_user_id: parsed.data.userId, p_role: parsed.data.role });
  if (error) return failed(friendlyDbError(error));

  refresh();
  return succeeded("Role changed.");
}

export async function setActiveAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const refused = await checkAccess("/staff/users");
  if (refused) return refused;

  const parsed = setActiveSchema.safeParse(formObject(formData));
  if (!parsed.success) return failed(GENERIC_ERROR);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(BACKEND_UNAVAILABLE);
  const { error } = await supabase.rpc("admin_set_active", { p_user_id: parsed.data.userId, p_active: parsed.data.active });
  if (error) return failed(friendlyDbError(error));

  refresh();
  return succeeded(parsed.data.active ? "Account reactivated." : "Account deactivated.");
}

export async function saveCustomerNoteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const refused = await checkAccess("/staff/customers");
  if (refused) return refused;

  const values = formObject(formData);
  const parsed = customerNoteSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(BACKEND_UNAVAILABLE, values);
  const { error } = await supabase.rpc("staff_set_customer_note", {
    p_customer_id: parsed.data.customerId,
    p_note: parsed.data.note,
  });
  if (error) return failed(friendlyDbError(error), values);

  refresh();
  return succeeded(parsed.data.note ? "Note saved." : "Note removed.");
}
