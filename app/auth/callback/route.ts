/**
 * Auth email links land here: sign-up confirmation and password reset (§5.1).
 * The installed @supabase/ssr names no path, so this follows Supabase's SSR
 * guide (D-20). Both link styles Supabase can send are accepted:
 *   ?code=...                        PKCE, the @supabase/ssr default
 *                                    (with ?sb_flow_id=... when it adds one)
 *   ?token_hash=...&type=recovery    custom email templates
 * Then it redirects to ?next= (same-site paths only).
 */
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/next-path";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const OTP_TYPES: EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const flowId = params.get("sb_flow_id");
  const tokenHash = params.get("token_hash");
  const type = OTP_TYPES.find((t) => t === params.get("type"));
  const next = safeNextPath(params.get("next"), type === "recovery" ? "/reset-password" : "/");

  const failed = NextResponse.redirect(new URL("/login?error=link", request.url));
  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed;

  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
      if (!error) return NextResponse.redirect(new URL(next, request.url));
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
      if (!error) return NextResponse.redirect(new URL(next, request.url));
    }
  } catch {
    // fall through to the error redirect
  }
  return failed;
}
