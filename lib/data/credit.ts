import "server-only";
import {
  toCreditEntry,
  toCreditSummary,
  toLedgerEntry,
  toLedgerTotal,
  toUnpaidOrder,
  type CreditEntryRow,
  type CreditSummaryRow,
  type LedgerEntryRow,
  type LedgerTotalRow,
  type UnpaidOrderRow,
} from "@/lib/credit/rows";
import type { CreditEntry, CreditSummary, LedgerEntry, LedgerTotal, UnpaidOrder } from "@/lib/credit/types";
import { money } from "@/lib/data/order-rows";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Loaded } from "./types";

/**
 * Page data for credit accounts and the ledger (§5.7). Reads as the signed-in
 * user: credit_summary(), credit_history() and customer_unpaid_orders() let
 * customers read only their own account and staff anyone's, so the staff
 * customer page and /account use the SAME three functions. Never throws: no backend -> "not_configured", any
 * error -> "unavailable".
 */

/** unpaid: picked-up orders whose settlement was voided (D-101), not part of the balance */
export type CreditData = { summary: CreditSummary; history: CreditEntry[]; unpaid: UnpaidOrder[] };

async function loadCredit(customerId: string | null): Promise<Loaded<CreditData | null>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const [summary, history, unpaid] = await Promise.all([
      supabase.rpc("credit_summary", { p_customer_id: customerId }),
      supabase.rpc("credit_history", { p_customer_id: customerId, p_limit: 100 }),
      supabase.rpc("customer_unpaid_orders", { p_customer_id: customerId }),
    ]);
    if (summary.error || history.error || unpaid.error || !Array.isArray(summary.data) || !Array.isArray(history.data) || !Array.isArray(unpaid.data)) {
      return { ok: false, reason: "unavailable" };
    }
    const row = summary.data[0] as CreditSummaryRow | undefined;
    if (!row) return { ok: true, data: null };
    return {
      ok: true,
      data: {
        summary: toCreditSummary(row),
        history: (history.data as CreditEntryRow[]).map(toCreditEntry),
        unpaid: (unpaid.data as UnpaidOrderRow[]).map(toUnpaidOrder),
      },
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** /account and /checkout: the signed-in customer's own account (null: no customer record). */
export function loadMyCredit(): Promise<Loaded<CreditData | null>> {
  return loadCredit(null);
}

/** /staff/customers/[id]: one customer's account, plus the default limit for a new one (admin form). */
export async function loadCustomerCredit(customerId: string): Promise<Loaded<(CreditData & { defaultLimit: string }) | null>> {
  const loaded = await loadCredit(customerId);
  if (!loaded.ok || !loaded.data) return loaded as Loaded<null>;
  let defaultLimit = "0.00";
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = (await supabase?.from("settings").select("default_credit_limit").maybeSingle()) ?? { data: null };
    if (data?.default_credit_limit !== undefined && data?.default_credit_limit !== null) defaultLimit = money(data.default_credit_limit);
  } catch {
    // the form then starts at ₱0.00 (the DEMO default)
  }
  return { ok: true, data: { ...loaded.data, defaultLimit } };
}

export type PaymentsDay = { day: string; entries: LedgerEntry[]; totals: LedgerTotal[] };

/** /staff/payments: one Manila day of the ledger and its totals (voided entries left out of the totals). */
export async function loadPaymentsDay(day: string): Promise<Loaded<PaymentsDay>> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, reason: "not_configured" };
  try {
    const [entries, totals] = await Promise.all([
      supabase.rpc("staff_payment_entries", { p_day: day }),
      supabase.rpc("staff_payment_totals", { p_day: day }),
    ]);
    if (entries.error || totals.error || !Array.isArray(entries.data) || !Array.isArray(totals.data)) {
      return { ok: false, reason: "unavailable" };
    }
    return {
      ok: true,
      data: {
        day,
        entries: (entries.data as LedgerEntryRow[]).map(toLedgerEntry),
        totals: (totals.data as LedgerTotalRow[]).map(toLedgerTotal),
      },
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
