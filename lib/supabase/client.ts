import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicEnv } from "@/lib/env";

/**
 * Supabase client for Client Components (runs in the browser): Realtime
 * subscriptions and the auth forms. Uses only the publishable key; RLS
 * decides what the user may see.
 *
 * Returns null when the backend isn't configured: callers fall back to
 * polling or a friendly state.
 */
export function createSupabaseBrowserClient() {
  const env = getSupabasePublicEnv();
  if (!env) return null;
  return createBrowserClient(env.url, env.publishableKey);
}
