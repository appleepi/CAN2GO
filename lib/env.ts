/**
 * The one place that reads environment variables for the app (plan §10).
 *
 * Without a real backend (missing or placeholder values) the Supabase client
 * factories return null and pages show friendly empty or error states instead
 * of crashing: the app builds and runs with placeholder env values.
 *
 * Key names: Supabase calls the browser-safe key the "publishable key"
 * (sb_publishable_...) and the server-only key the "secret key" (sb_secret_...).
 * Older projects call them the "anon" key and the "service_role" key; either
 * works, put it in the variable with the new name.
 *
 * SUPABASE_SECRET_KEY is deliberately NOT read here: only server-side scripts
 * in scripts/ use it (plan §12), never app code.
 */

export type SupabasePublicEnv = {
  url: string;
  publishableKey: string;
};

/** Empty values and obvious placeholders ("placeholder-...", "your-...", "<...>") don't count. */
export function isPlaceholder(value: string | undefined | null): boolean {
  if (!value) return true;
  const v = value.trim().toLowerCase();
  return v === "" || v.includes("placeholder") || v.startsWith("your-") || v.startsWith("<");
}

/** Pure check of a URL + key pair; returns null unless both look real. */
export function parseSupabasePublicEnv(
  url: string | undefined | null,
  publishableKey: string | undefined | null,
): SupabasePublicEnv | null {
  if (!url || !publishableKey || isPlaceholder(url) || isPlaceholder(publishableKey)) return null;
  if (!URL.canParse(url)) return null;
  const { protocol } = new URL(url);
  if (protocol !== "https:" && protocol !== "http:") return null;
  return { url, publishableKey };
}

/** The public Supabase settings, or null when no backend is configured. */
export function getSupabasePublicEnv(): SupabasePublicEnv | null {
  // Written out in full so Next.js can inline them into the browser bundle.
  return parseSupabasePublicEnv(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

/** True when real Supabase settings are present. */
export function isBackendConfigured(): boolean {
  return getSupabasePublicEnv() !== null;
}

/**
 * The public site URL (auth email links, receipts), without a trailing slash.
 * Null when it isn't set to a valid http(s) URL.
 */
export function getSiteUrl(): string | null {
  const value = process.env.NEXT_PUBLIC_SITE_URL;
  if (isPlaceholder(value) || !URL.canParse(value!)) return null;
  const u = new URL(value!);
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  return u.origin;
}
