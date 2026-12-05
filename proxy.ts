/**
 * Request interceptor. Next.js 16 renamed `middleware` to `proxy` (D-07; see
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md).
 *
 * 1. Refreshes the Supabase session cookies on page requests (nothing at all
 *    happens without a configured backend).
 * 2. The /staff guard (NFR-02, BR-5, plan §12 layer 1): every /staff and
 *    /staff/* request (and /api/reports/*, the report CSVs) from anyone who
 *    isn't active staff or admin gets HTTP 403; admin-only pages get 403 for staff. decideStaffAccess() decides;
 *    the role is read from the database, never from the request. With no
 *    backend configured nobody is signed in, so every /staff request is 403.
 *
 * The /staff layout, each staff page and each staff Server Action check again,
 * and RLS backs all of them up.
 */
import { NextResponse, type NextRequest } from "next/server";
import { classifyRoute, decideStaffAccess, isApiPath } from "@/lib/auth/access";
import { DENIED_FROM_HEADER } from "@/lib/auth/denied";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const session = await updateSession(request);
  const { pathname } = request.nextUrl;

  if (classifyRoute(pathname) === "public") return session.response;

  const viewer = await session.loadViewer();
  const decision = decideStaffAccess(viewer, pathname);
  if (decision.allowed) {
    session.response.headers.set("Cache-Control", "private, no-store");
    return session.response;
  }

  // Form posts, Server Action calls and API requests (the report CSVs) get a
  // plain-text 403: no page needed.
  if ((request.method !== "GET" && request.method !== "HEAD") || isApiPath(pathname)) {
    const refused = new NextResponse("Forbidden", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
    });
    copyCookies(session.response, refused);
    return refused;
  }

  // Page requests: show /access-denied under the same URL. That page calls
  // forbidden(), so the response keeps HTTP status 403 (D-17). The original
  // path goes along in a request header for the page's "Sign in" link.
  const headers = new Headers(request.headers);
  headers.set(DENIED_FROM_HEADER, pathname);
  const denied = NextResponse.rewrite(new URL("/access-denied", request.url), { request: { headers } });
  copyCookies(session.response, denied);
  denied.headers.set("Cache-Control", "private, no-store");
  denied.headers.set("X-Robots-Tag", "noindex");
  return denied;
}

/** Keeps any refreshed auth cookies on the response we send instead. */
function copyCookies(from: NextResponse, to: NextResponse) {
  for (const cookie of from.cookies.getAll()) to.cookies.set(cookie);
}

export const config = {
  matcher: [
    // The staff area always, whatever the path looks like (e.g. "/staff/x.png").
    "/staff",
    "/staff/:path*",
    // The report CSV downloads, guarded like the staff pages (Phase 6).
    "/api/reports",
    "/api/reports/:path*",
    // Every other path except Next.js internals and static files (session refresh).
    "/((?!_next/static|_next/image|favicon.ico|brand/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|woff2?)$).*)",
  ],
};
