"use server";
/**
 * Credit, void and deletion-request Server Actions (§5.1, §5.7, §12 layer 2).
 * Each one re-checks access with the same pure function as proxy.ts, validates
 * with zod and calls a role-checked SQL function, which decides everything
 * that matters (the balance, the available credit, who may void what).
 *
 *   customerCreditAction       the hand-over and credit-payment dialogs read a summary -> credit_summary
 *   findCustomersAction        the credit-payment form's customer search     -> search_customers
 *   recordCreditPaymentAction  Record credit payment (/staff/payments)       -> record_credit_payment
 *   voidPaymentAction          Void, with a reason                           -> void_payment
 *   setCreditAccountAction     admin: limit and status                       -> admin_set_credit_account
 *   creditAdjustmentAction     admin: ± with a note                          -> admin_credit_adjustment
 *   anonymizeCustomerAction    admin: a deletion request                     -> admin_anonymize_customer
 */
import { refresh } from "next/cache";
import { toCreditSummary, type CreditSummaryRow } from "@/lib/credit/rows";
import type { CreditSummary } from "@/lib/credit/types";
import { getStaffAccess } from "@/lib/data/viewer";
import { SYSTEM_NOT_SET_UP } from "@/lib/errors";
import { staffErrorMessage, isStaleError } from "@/lib/orders/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { z } from "@/lib/zod";
import {
  adjustmentSchema,
  anonymizeSchema,
  creditAccountSchema,
  creditPaymentSchema,
  customerQuerySchema,
  voidSchema,
} from "@/lib/validation/credit";
import type { StaffActionResult } from "./board";

const NO_ACCESS: StaffActionResult = { ok: false, message: "Sign in with a staff account to do that." };
const ADMIN_ONLY: StaffActionResult = { ok: false, message: "Only the owner (admin) can do that." };
const OFFLINE: StaffActionResult = { ok: false, message: "We couldn't reach the canteen's system. Check your connection and try again." };

type Server = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/** The staff member's Supabase client (admin only with `admin`), or the result to send back instead. */
async function staffClient(admin = false): Promise<{ supabase: Server; refused?: undefined } | { supabase?: undefined; refused: StaffActionResult }> {
  // /staff/payments and /staff/customers are staff routes; admin-only actions check the role too
  const access = await getStaffAccess(admin ? "/staff/customers" : "/staff/payments");
  if (!access.ok) return { refused: NO_ACCESS };
  if (admin && access.viewer.role !== "admin") return { refused: ADMIN_ONLY };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { refused: { ok: false, message: SYSTEM_NOT_SET_UP } };
  return { supabase };
}

function invalidInput(issues: { path: PropertyKey[]; message: string }[]): StaffActionResult {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) fieldErrors[String(issue.path[issue.path.length - 1] ?? "form")] ??= issue.message;
  return { ok: false, message: Object.values(fieldErrors)[0] ?? "Check the form and try again.", fieldErrors };
}

function failure(error: { code?: string; message?: string }): StaffActionResult {
  const stale = isStaleError(error);
  if (stale) refresh();
  return { ok: false, message: staffErrorMessage(error, "page"), stale };
}

export type CreditLookup = { ok: true; summary: CreditSummary | null } | { ok: false; message: string };

/**
 * One customer's credit summary for a dialog. With `orderId`, the available
 * credit leaves that order's own reservation out (it is the order being charged).
 */
export async function customerCreditAction(customerId: unknown, orderId: unknown = null): Promise<CreditLookup> {
  const ids = z.object({ customerId: z.uuid(), orderId: z.uuid().nullable() }).safeParse({ customerId, orderId });
  if (!ids.success) return { ok: false, message: "Something went wrong. Reload the page." };
  const client = await staffClient();
  if (!client.supabase) return { ok: false, message: client.refused.message };
  try {
    const { data, error } = await client.supabase.rpc("credit_summary", { p_customer_id: ids.data.customerId, p_exclude_order: ids.data.orderId });
    if (error || !Array.isArray(data)) return { ok: false, message: staffErrorMessage(error) };
    const row = data[0] as CreditSummaryRow | undefined;
    return { ok: true, summary: row ? toCreditSummary(row) : null };
  } catch {
    return { ok: false, message: OFFLINE.message };
  }
}

export type FoundCustomer = { id: string; fullName: string; detail: string };

/** The credit-payment form: customers by name, email, mobile or student number (up to 8). */
export async function findCustomersAction(query: unknown): Promise<{ ok: true; customers: FoundCustomer[] } | { ok: false; message: string }> {
  const parsed = customerQuerySchema.safeParse(query);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Type a name." };
  const client = await staffClient();
  if (!client.supabase) return { ok: false, message: client.refused.message };
  try {
    const { data, error } = await client.supabase.rpc("search_customers", { p_query: parsed.data, p_limit: 8 });
    if (error || !Array.isArray(data)) return { ok: false, message: staffErrorMessage(error) };
    return {
      ok: true,
      customers: data.map((r: { id: string; full_name: string; student_no: string | null; email: string | null }) => ({
        id: r.id,
        fullName: r.full_name,
        detail: r.student_no ?? r.email ?? "",
      })),
    };
  } catch {
    return { ok: false, message: OFFLINE.message };
  }
}

/** Record credit payment: 0 < amount <= the balance (SQL decides). */
export async function recordCreditPaymentAction(input: unknown): Promise<StaffActionResult> {
  const parsed = creditPaymentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const client = await staffClient();
  if (!client.supabase) return client.refused;
  const p = parsed.data;
  try {
    const { data, error } = await client.supabase.rpc("record_credit_payment", {
      p_customer_id: p.customerId,
      p_amount: p.amount,
      p_method: p.method,
      p_reference_no: p.reference,
      p_cash_received: p.cashReceived,
      p_note: p.note,
    });
    if (error) return failure(error);
    refresh();
    const row = (data ?? {}) as { change_due?: number | string | null };
    const change = row.change_due === null || row.change_due === undefined ? null : Number(row.change_due).toFixed(2);
    return { ok: true, message: "Credit payment recorded.", changeDue: change };
  } catch {
    return OFFLINE;
  }
}

/** Void an entry with a reason (staff: own entries the same day; admins: any). */
export async function voidPaymentAction(input: unknown): Promise<StaffActionResult> {
  const parsed = voidSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const client = await staffClient();
  if (!client.supabase) return client.refused;
  try {
    const { data, error } = await client.supabase.rpc("void_payment", { p_payment_id: parsed.data.paymentId, p_reason: parsed.data.reason });
    if (error) return failure(error);
    refresh();
    const settled = (data as { kind?: string } | null)?.kind;
    return {
      ok: true,
      message: settled === "order_payment" || settled === "credit_charge" ? "Entry voided. The order is unpaid again." : "Entry voided.",
    };
  } catch {
    return OFFLINE;
  }
}

/** Admin: set the limit and status (creates the account the first time). */
export async function setCreditAccountAction(input: unknown): Promise<StaffActionResult> {
  const parsed = creditAccountSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const client = await staffClient(true);
  if (!client.supabase) return client.refused;
  try {
    const { error } = await client.supabase.rpc("admin_set_credit_account", {
      p_customer_id: parsed.data.customerId,
      p_limit: parsed.data.limit,
      p_status: parsed.data.status,
    });
    if (error) return failure(error);
    refresh();
    return { ok: true, message: "Credit account saved." };
  } catch {
    return OFFLINE;
  }
}

/** Admin: an adjustment (plus or minus) with a note. */
export async function creditAdjustmentAction(input: unknown): Promise<StaffActionResult> {
  const parsed = adjustmentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const client = await staffClient(true);
  if (!client.supabase) return client.refused;
  try {
    const { error } = await client.supabase.rpc("admin_credit_adjustment", {
      p_customer_id: parsed.data.customerId,
      p_amount: parsed.data.amount,
      p_note: parsed.data.note,
    });
    if (error) return failure(error);
    refresh();
    return { ok: true, message: "Adjustment recorded." };
  } catch {
    return OFFLINE;
  }
}

/** Admin: anonymize the customer (a deletion request, §5.1). */
export async function anonymizeCustomerAction(input: unknown): Promise<StaffActionResult> {
  const parsed = anonymizeSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const client = await staffClient(true);
  if (!client.supabase) return client.refused;
  try {
    const { error } = await client.supabase.rpc("admin_anonymize_customer", { p_customer_id: parsed.data.customerId });
    if (error) return failure(error);
    refresh();
    return { ok: true, message: "The customer's details were deleted. Now delete their sign-in in the Supabase dashboard (Authentication, Users)." };
  } catch {
    return OFFLINE;
  }
}
