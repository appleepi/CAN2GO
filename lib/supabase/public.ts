import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicEnv } from "@/lib/env";

/**
 * Supabase client for PUBLIC reads on the server (the menu, the canteen status).
 * It uses the publishable key and no session cookies, so it acts as the
 * anonymous visitor: RLS and the SECURITY DEFINER read functions (`menu_list`,
 * `canteen_status`, plan §9 rule 2) decide what comes back.
 *
 * Returns null when the backend isn't configured.
 */
export function createSupabasePublicClient() {
  const env = getSupabasePublicEnv();
  if (!env) return null;
  return createClient(env.url, env.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
