"use server";
/**
 * /notifications: Mark all as read (§5.6). Only read_at changes, through
 * mark_all_notifications_read() (runs as the customer: the read_at column
 * grant and RLS apply).
 */
import { refresh } from "next/cache";
import { getViewer } from "@/lib/data/viewer";
import { friendlyDbError, SYSTEM_NOT_SET_UP } from "@/lib/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type MarkReadResult = { ok: true } | { ok: false; message: string };

export async function markAllReadAction(): Promise<MarkReadResult> {
  const viewer = await getViewer();
  if (!viewer) return { ok: false, message: "Your session has ended. Sign in again." };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, message: SYSTEM_NOT_SET_UP };
  try {
    const { error } = await supabase.rpc("mark_all_notifications_read");
    if (error) return { ok: false, message: friendlyDbError(error) };
  } catch {
    return { ok: false, message: "We couldn't reach the canteen. Check your connection and try again." };
  }
  refresh();
  return { ok: true };
}
