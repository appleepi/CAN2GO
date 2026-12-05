/**
 * The HTTP 403 page for refused /staff requests (NFR-02, BR-5, §12; D-17).
 * proxy.ts rewrites them to /access-denied, whose page calls forbidden(), so
 * Next.js renders this file with status 403.
 *
 * It works out the reason from the signed-in user: signed out, not staff, or
 * staff on an admin-only page. The "Sign in" link returns to the page that was
 * asked for (passed by proxy.ts in a request header, made safe here).
 *
 * It lives in this segment, not in app/, on purpose: Next.js renders every
 * forbidden.tsx with each route below it, and this one reads the session.
 * app/forbidden.tsx is the static fallback for the staff pages' own checks.
 */
import type { Metadata } from "next";
import { headers } from "next/headers";
import { ForbiddenView } from "@/components/auth/forbidden-view";
import { CustomerShell } from "@/components/shell/customer-shell";
import { toCustomerViewer } from "@/components/shell/customer-page";
import { reasonFor } from "@/lib/auth/access";
import { DENIED_FROM_HEADER } from "@/lib/auth/denied";
import { safeNextPath } from "@/lib/auth/next-path";
import { getViewer } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "Access denied", robots: { index: false, follow: false } };

export default async function Forbidden() {
  const viewer = await getViewer();
  const asked = (await headers()).get(DENIED_FROM_HEADER);
  const from = safeNextPath(asked, "/staff");
  return (
    <CustomerShell viewer={toCustomerViewer(viewer)}>
      <ForbiddenView reason={reasonFor(viewer)} from={from.startsWith("/access-denied") ? "/staff" : from} />
    </CustomerShell>
  );
}
