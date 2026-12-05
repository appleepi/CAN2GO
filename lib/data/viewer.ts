import "server-only";
import { forbidden } from "next/navigation";
import { cache } from "react";
import { decideStaffAccess, effectiveRole, type AppRole, type ForbiddenReason } from "@/lib/auth/access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** The signed-in user as the server sees it. Role and status come from profiles. */
export type Viewer = {
  userId: string;
  email: string | null;
  fullName: string;
  role: AppRole | null;
  isActive: boolean;
};

/**
 * Reads the session (cookies) and the user's profile, once per request.
 * Returns null when signed out, when the backend isn't configured, or when
 * Supabase can't be reached (fail soft; for /staff that means 403).
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    const userId = claims?.sub;
    if (error || !claims || typeof userId !== "string") return null;

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, full_name, is_active")
      .eq("id", userId)
      .maybeSingle<{ role: AppRole; full_name: string; is_active: boolean }>();

    return {
      userId,
      email: typeof claims.email === "string" ? claims.email : null,
      fullName: profile?.full_name ?? "",
      role: profile?.role ?? null,
      isActive: profile?.is_active ?? false,
    };
  } catch {
    return null;
  }
});

/** Active staff or admin, as `decideStaffAccess` allowed it. */
export type StaffViewer = Viewer & { role: "staff" | "admin" };

export type StaffAccess = { ok: true; viewer: StaffViewer } | { ok: false; reason: ForbiddenReason };

/**
 * The server-side re-check for a staff page or Server Action (§12 layer 2).
 * `route` is the page's own path, e.g. "/staff/users".
 */
export async function getStaffAccess(route: string): Promise<StaffAccess> {
  const viewer = await getViewer();
  const decision = decideStaffAccess(viewer, route);
  if (!decision.allowed) return { ok: false, reason: decision.reason };
  const role = effectiveRole(viewer);
  if (!viewer || (role !== "staff" && role !== "admin")) return { ok: false, reason: "signed-out" };
  return { ok: true, viewer: { ...viewer, role } };
}

/**
 * For staff pages and the staff layout: returns the viewer, or answers
 * HTTP 403 with forbidden() (rendered by app/forbidden.tsx).
 */
export async function requireStaff(route: string): Promise<StaffViewer> {
  const access = await getStaffAccess(route);
  if (!access.ok) forbidden();
  return access.viewer;
}
