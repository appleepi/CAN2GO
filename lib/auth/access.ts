/**
 * Who may open which staff page (NFR-02, BR-5; plan §3, §6, §12).
 *
 * ONE pure function decides: `decideStaffAccess(viewer, pathname)`. It is
 * called by proxy.ts (HTTP 403 before any page renders), the /staff layout,
 * every /staff page and every staff Server Action. The database (RLS and
 * role-checked functions) is the last layer.
 *
 * The viewer's role always comes from the database (profiles), never from the
 * request or the browser. An inactive account counts as "no role".
 */

export type AppRole = "customer" | "staff" | "admin";

/** What the server knows about the signed-in user; null = signed out. */
export type AccessViewer = { role: AppRole | null; isActive: boolean } | null;

/** public: not a staff route · staff: active staff and admins · admin: active admins only */
export type RouteClass = "public" | "staff" | "admin";

/** Why a request was refused; the 403 page words its message from this. */
export type ForbiddenReason = "signed-out" | "not-staff" | "admin-only";

export type AccessDecision = { allowed: true } | { allowed: false; reason: ForbiddenReason };

/**
 * Admin-only staff routes (§6). Everything else under /staff is for staff.
 *   "/staff/users"  matches /staff/users and everything below it
 *   "/staff/menu/*" matches only what is BELOW /staff/menu: the new-dish form,
 *                   dish edit (/staff/menu/<id>) and categories. The list
 *                   /staff/menu itself (the availability panel) is for staff.
 */
export const ADMIN_ONLY_ROUTES = [
  "/staff/menu/*",
  "/staff/settings",
  "/staff/users",
  "/staff/activity",
  "/staff/data",
] as const;

/**
 * Cleans a request path before classifying it, so encoded or oddly spelled
 * paths ("/%73taff", "//staff/", "/STAFF", "/x/../staff") can't slip past.
 * Anything that looks like a staff path is treated as one (fail closed).
 */
export function normalizePath(pathname: string): string {
  let path = pathname;
  // Decode repeatedly (double encoding), a few times at most.
  for (let i = 0; i < 3; i++) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(path);
    } catch {
      break;
    }
    if (decoded === path) break;
    path = decoded;
  }
  path = path.replace(/\\/g, "/").toLowerCase();
  // Resolve "", "." and ".." segments.
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment);
  }
  return `/${segments.join("/")}`;
}

function matchesRoute(path: string, route: string): boolean {
  if (route.endsWith("/*")) return path.startsWith(route.slice(0, -1));
  return path === route || path.startsWith(`${route}/`);
}

/**
 * API routes guarded exactly like staff pages: the report CSV downloads
 * (/api/reports/<type>.csv, §6). Staff and admin; everyone else gets 403.
 */
export const STAFF_API_ROUTES = ["/api/reports"] as const;

/** An API path (the proxy answers a plain-text 403 there, never the 403 page). */
export function isApiPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return path === "/api" || path.startsWith("/api/");
}

export function classifyRoute(pathname: string): RouteClass {
  const path = normalizePath(pathname);
  if (STAFF_API_ROUTES.some((route) => matchesRoute(path, route))) return "staff";
  if (path !== "/staff" && !path.startsWith("/staff/")) return "public";
  return ADMIN_ONLY_ROUTES.some((route) => matchesRoute(path, route)) ? "admin" : "staff";
}

/** The role that counts: none at all for an inactive account. */
export function effectiveRole(viewer: AccessViewer): AppRole | null {
  return viewer && viewer.isActive ? viewer.role : null;
}

export function decideStaffAccess(viewer: AccessViewer, pathname: string): AccessDecision {
  const routeClass = classifyRoute(pathname);
  if (routeClass === "public") return { allowed: true };
  if (!viewer) return { allowed: false, reason: "signed-out" };

  const role = effectiveRole(viewer);
  if (role !== "staff" && role !== "admin") return { allowed: false, reason: "not-staff" };
  if (routeClass === "admin" && role !== "admin") return { allowed: false, reason: "admin-only" };
  return { allowed: true };
}

/** The reason to show when a request was refused but the path isn't known (the 403 page). */
export function reasonFor(viewer: AccessViewer): ForbiddenReason {
  if (!viewer) return "signed-out";
  const role = effectiveRole(viewer);
  return role === "staff" || role === "admin" ? "admin-only" : "not-staff";
}
