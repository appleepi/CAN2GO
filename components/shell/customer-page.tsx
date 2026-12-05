/**
 * The customer shell with the signed-in user filled in from the session
 * (lib/data/viewer.ts). Pages use this; the gallery uses CustomerShell with
 * fixtures. Without a backend the viewer is always null (signed out).
 */
import type { ComponentProps } from "react";
import { CustomerShell, type CustomerViewer } from "@/components/shell/customer-shell";
import { effectiveRole } from "@/lib/auth/access";
import { loadUnreadCount } from "@/lib/data/notifications";
import { getViewer, type Viewer } from "@/lib/data/viewer";
import { firstName } from "@/lib/names";

export function toCustomerViewer(viewer: Viewer | null): CustomerViewer {
  if (!viewer) return null;
  const role = effectiveRole(viewer);
  return { firstName: firstName(viewer.fullName, viewer.email ?? "your account"), isStaff: role === "staff" || role === "admin" };
}

type Props = Omit<ComponentProps<typeof CustomerShell>, "viewer">;

/** The shell with the signed-in user and the bell (unread count, live from here on). */
export async function CustomerPage(props: Props) {
  const viewer = await getViewer();
  const base = toCustomerViewer(viewer);
  const shellViewer =
    viewer && base ? { ...base, unread: (await loadUnreadCount()) ?? 0, userId: viewer.userId, since: new Date().toISOString() } : base;
  return <CustomerShell viewer={shellViewer} {...props} />;
}
