/**
 * The fallback 403 page (D-17): rendered when a staff page's own check calls
 * forbidden() (§12 layer 2). Normally proxy.ts has already refused the request
 * and shown app/access-denied/forbidden.tsx, which knows who is signed in.
 *
 * Kept static and cheap: Next.js renders a root forbidden.tsx with every route.
 */
import type { Metadata } from "next";
import { ForbiddenView } from "@/components/auth/forbidden-view";
import { CustomerShell } from "@/components/shell/customer-shell";

export const metadata: Metadata = { title: "Access denied", robots: { index: false, follow: false } };

export default function Forbidden() {
  return (
    <CustomerShell viewer={null}>
      <ForbiddenView reason="generic" from="/staff" />
    </CustomerShell>
  );
}
