import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CustomerDetail, CustomerRow, Loaded, MyAccount, UserRow } from "./types";

/**
 * Page data for the account and customer pages (§5.1). Every loader reads as
 * the signed-in user, so RLS and the role checks in the SQL functions apply.
 * They never throw: no backend -> "not_configured", any error -> "unavailable".
 */

type CustomerDbRow = {
  id: string;
  full_name: string;
  email: string | null;
  mobile: string | null;
  customer_type: CustomerRow["customerType"];
  student_no: string | null;
  has_account: boolean;
  is_demo: boolean;
};

function toCustomerRow(r: CustomerDbRow): CustomerRow {
  return {
    id: r.id,
    fullName: r.full_name,
    email: r.email,
    mobile: r.mobile,
    customerType: r.customer_type,
    studentNo: r.student_no,
    hasAccount: r.has_account,
    isDemo: r.is_demo,
  };
}

/** The signed-in user's own customer record, for /account. */
export async function loadMyAccount(userId: string): Promise<Loaded<MyAccount | null>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase
      .from("customers")
      .select("full_name, email, mobile, customer_type, student_no, privacy_consent_at, privacy_notice_version")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return { ok: false, reason: "unavailable" };
    if (!data) return { ok: true, data: null };
    return {
      ok: true,
      data: {
        fullName: data.full_name,
        email: data.email ?? "",
        mobile: data.mobile,
        customerType: data.customer_type,
        studentNo: data.student_no,
        consentAt: data.privacy_consent_at,
        noticeVersion: data.privacy_notice_version,
      },
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** Every account for /staff/users (admin only; admin_list_users checks). */
export async function loadUsers(query: string): Promise<Loaded<UserRow[]>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.rpc("admin_list_users", { p_query: query, p_limit: 200 });
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    return {
      ok: true,
      data: data.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        email: r.email ?? "",
        role: r.role,
        isActive: r.is_active,
        createdAt: r.created_at,
      })),
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** Customer search for /staff/customers (staff and admin; search_customers checks). */
export async function searchCustomers(query: string): Promise<Loaded<CustomerRow[]>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.rpc("search_customers", { p_query: query, p_limit: 50 });
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    return { ok: true, data: (data as CustomerDbRow[]).map(toCustomerRow) };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** One customer for /staff/customers/[id]; data is null when there is no such customer. */
export async function loadCustomer(id: string): Promise<Loaded<CustomerDetail | null>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const { data, error } = await supabase.rpc("staff_customer_detail", { p_customer_id: id });
    if (error || !Array.isArray(data)) return { ok: false, reason: "unavailable" };
    const r = data[0];
    if (!r) return { ok: true, data: null };
    return {
      ok: true,
      data: {
        ...toCustomerRow(r as CustomerDbRow),
        accountRole: r.account_role,
        accountActive: r.account_active,
        consentAt: r.privacy_consent_at,
        noticeVersion: r.privacy_notice_version,
        createdAt: r.created_at,
        note: r.note,
        noteUpdatedAt: r.note_updated_at,
        anonymizedAt: r.anonymized_at ?? null,
      },
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
