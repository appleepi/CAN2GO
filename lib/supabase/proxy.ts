/**
 * Supabase session refresh for proxy.ts (the Next.js 16 request interceptor).
 *
 * Follows the @supabase/ssr server-client contract: read every cookie from the
 * request, and on a token refresh write the new cookies to BOTH the request
 * (so the page rendering after the proxy sees them) and the response (so the
 * browser stores them), plus the no-cache headers the library passes.
 *
 * Fails soft: without a configured backend, or when Supabase can't be reached,
 * the request continues as signed out, and for /staff that means 403 (fail closed).
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { AccessViewer, AppRole } from "@/lib/auth/access";
import { getSupabasePublicEnv } from "@/lib/env";

export type ProxySession = {
  /** the response to continue with; carries refreshed auth cookies */
  response: NextResponse;
  /** the verified user id from the JWT, or null when signed out */
  userId: string | null;
  /** reads the signed-in user's role and active flag from the database (profiles) */
  loadViewer: () => Promise<AccessViewer>;
};

export async function updateSession(request: NextRequest): Promise<ProxySession> {
  let response = NextResponse.next({ request });
  const env = getSupabasePublicEnv();
  if (!env) return { response, userId: null, loadViewer: async () => null };

  const supabase = createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  // getClaims() verifies the JWT (and refreshes an expired session through the
  // cookies above). Don't run other code between creating the client and this.
  let userId: string | null = null;
  try {
    const { data } = await supabase.auth.getClaims();
    userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  } catch {
    userId = null;
  }

  return {
    // a getter: setAll() above may replace the response after a token refresh
    get response() {
      return response;
    },
    userId,
    loadViewer: async () => {
      if (!userId) return null;
      try {
        // RLS lets a user read their own profile row.
        const { data, error } = await supabase
          .from("profiles")
          .select("role, is_active")
          .eq("id", userId)
          .maybeSingle<{ role: AppRole; is_active: boolean }>();
        if (error || !data) return { role: null, isActive: false };
        return { role: data.role, isActive: data.is_active };
      } catch {
        // fail closed: a signed-in user we can't look up gets no staff access
        return { role: null, isActive: false };
      }
    },
  };
}
