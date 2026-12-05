"use server";
/**
 * Order board and staff order page Server Actions (§5.5, §5.7, §12 layer 2).
 * Each one re-checks access for /staff (staff and admin) with the same pure
 * function as proxy.ts, validates with zod and calls a role-checked SQL
 * function, which checks the role a third time and decides everything that
 * matters: the status machine, the expected status, the total, "settled".
 *
 *   setOrderStatusAction  Start preparing, Mark ready  -> staff_set_order_status
 *   cancelOrderAction     Cancel order (with a reason)  -> staff_cancel_order
 *   handOverAction        Hand over (+ the payment)     -> staff_hand_over (one transaction)
 *   recordPaymentAction   Record payment (paid early)   -> record_order_payment, or
 *                         Charge to account             -> charge_order_to_credit (Phase 5)
 */
import { refresh } from "next/cache";
import { getStaffAccess } from "@/lib/data/viewer";
import { SYSTEM_NOT_SET_UP } from "@/lib/errors";
import { isStaleError, staffErrorMessage } from "@/lib/orders/errors";
import { formatPickupNo } from "@/lib/orders/status";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cancelSchema, handOverSchema, recordPaymentSchema, setStatusSchema } from "@/lib/validation/board";

export type StaffActionResult =
  | {
      ok: true;
      message: string;
      changeDue?: string | null;
      /** after a hand-over: the order code, for the "Print receipt" link */
      receiptCode?: string;
    }
  | {
      ok: false;
      message: string;
      /** what the screen shows is out of date: reload the order(s) */
      stale?: boolean;
      /** field messages from zod, for the dialogs */
      fieldErrors?: Record<string, string>;
    };

type Where = "board" | "page";

const NO_ACCESS: StaffActionResult = { ok: false, message: "Sign in with a staff account to do that." };
const OFFLINE: StaffActionResult = { ok: false, message: "We couldn't reach the canteen's system. Check your connection and try again." };

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[issue.path.length - 1] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

function invalidInput(issues: { path: PropertyKey[]; message: string }[]): StaffActionResult {
  const errors = fieldErrors(issues);
  return { ok: false, message: Object.values(errors)[0] ?? "Check the form and try again.", fieldErrors: errors };
}

type Server = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/** The staff member's Supabase client, or the result to send back instead. */
async function staffClient(): Promise<{ supabase: Server; refused?: undefined } | { supabase?: undefined; refused: StaffActionResult }> {
  const access = await getStaffAccess("/staff");
  if (!access.ok) return { refused: NO_ACCESS };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { refused: { ok: false, message: SYSTEM_NOT_SET_UP } };
  return { supabase };
}

function failure(error: { code?: string; message?: string }, where: Where): StaffActionResult {
  const stale = isStaleError(error);
  if (stale) refresh();
  return { ok: false, message: staffErrorMessage(error, where), stale };
}

const pickup = (n: unknown) => (typeof n === "number" ? `#${formatPickupNo(n)}` : "The order");

/** Start preparing (pending -> processing) or Mark ready (processing -> ready). */
export async function setOrderStatusAction(input: unknown, where: Where = "board"): Promise<StaffActionResult> {
  const parsed = setStatusSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const client = await staffClient();
  if (!client.supabase) return client.refused;
  try {
    const { data, error } = await client.supabase.rpc("staff_set_order_status", {
      p_order_id: parsed.data.orderId,
      p_expected: parsed.data.expected,
      p_new: parsed.data.next,
    });
    if (error) return failure(error, where);
    refresh();
    const no = pickup((data as { pickup_no?: unknown } | null)?.pickup_no);
    return { ok: true, message: parsed.data.next === "processing" ? `${no} is being prepared.` : `${no} is ready. The customer was notified.` };
  } catch {
    return OFFLINE;
  }
}

/** Cancel order with a reason (servings go back when it was still Placed). */
export async function cancelOrderAction(input: unknown, where: Where = "board"): Promise<StaffActionResult> {
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const client = await staffClient();
  if (!client.supabase) return client.refused;
  try {
    const { data, error } = await client.supabase.rpc("staff_cancel_order", {
      p_order_id: parsed.data.orderId,
      p_expected: parsed.data.expected,
      p_reason: parsed.data.reason,
      p_note: parsed.data.note || null,
    });
    if (error) return failure(error, where);
    refresh();
    return { ok: true, message: `${pickup((data as { pickup_no?: unknown } | null)?.pickup_no)} was cancelled. The customer was notified.` };
  } catch {
    return OFFLINE;
  }
}

/** Hand over: records the payment when the order isn't paid yet, then completes it, in one transaction. */
export async function handOverAction(input: unknown, where: Where = "board"): Promise<StaffActionResult> {
  const parsed = handOverSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const client = await staffClient();
  if (!client.supabase) return client.refused;
  const p = parsed.data.payment;
  try {
    const { data, error } = await client.supabase.rpc("staff_hand_over", {
      p_order_id: parsed.data.orderId,
      p_expected: parsed.data.expected,
      p_method: p?.method ?? null,
      p_amount: p?.amount ?? null,
      p_reference_no: p?.reference ?? null,
      p_cash_received: p?.cashReceived ?? null,
      p_note: p?.note ?? null,
    });
    if (error) return failure(error, where);
    refresh();
    const result = (data ?? {}) as { change_due?: number | string | null; code?: unknown };
    const change = result.change_due === null || result.change_due === undefined ? null : Number(result.change_due).toFixed(2);
    return {
      ok: true,
      message: p?.method === "credit" ? "Charged to the account and handed over." : "Handed over. The order is picked up.",
      changeDue: change,
      receiptCode: typeof result.code === "string" ? result.code : undefined,
    };
  } catch {
    return OFFLINE;
  }
}

/** Record payment before pickup (e.g. paid in advance at the counter). */
export async function recordPaymentAction(input: unknown, where: Where = "board"): Promise<StaffActionResult> {
  const parsed = recordPaymentSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const client = await staffClient();
  if (!client.supabase) return client.refused;
  const p = parsed.data.payment;
  try {
    if (p.method === "credit") {
      const { error } = await client.supabase.rpc("charge_order_to_credit", { p_order_id: parsed.data.orderId, p_note: p.note });
      if (error) return failure(error, where);
      refresh();
      return { ok: true, message: "Charged to the customer's account." };
    }
    const { data, error } = await client.supabase.rpc("record_order_payment", {
      p_order_id: parsed.data.orderId,
      p_method: p.method,
      p_amount: p.amount,
      p_reference_no: p.reference,
      p_cash_received: p.cashReceived,
      p_note: p.note,
    });
    if (error) return failure(error, where);
    refresh();
    const row = (data ?? {}) as { change_due?: number | string | null };
    const change = row.change_due === null || row.change_due === undefined ? null : Number(row.change_due).toFixed(2);
    return { ok: true, message: "Payment recorded.", changeDue: change };
  } catch {
    return OFFLINE;
  }
}
