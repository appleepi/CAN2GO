/**
 * decideStaffAccess: every staff route of plan §6 × every kind of viewer
 * (NFR-02, BR-5). proxy.ts, the /staff layout, each staff page and each staff
 * Server Action all call this function, so this table is the access policy.
 */
import { describe, expect, it } from "vitest";
import {
  ADMIN_ONLY_ROUTES,
  classifyRoute,
  decideStaffAccess,
  isApiPath,
  normalizePath,
  reasonFor,
  type AccessViewer,
  type RouteClass,
} from "./access";
import { ADMIN_ROUTES, STAFF_API_ROUTES, STAFF_ROUTES } from "./sitemap";

const PUBLIC_ROUTES = ["/", "/help", "/privacy", "/login", "/register", "/account", "/orders/C2G-7KQ2MD", "/staffroom", "/dev/ui"];

const VIEWERS: Record<string, AccessViewer> = {
  anonymous: null,
  "signed in, no profile": { role: null, isActive: false },
  customer: { role: "customer", isActive: true },
  "inactive staff": { role: "staff", isActive: false },
  "inactive admin": { role: "admin", isActive: false },
  staff: { role: "staff", isActive: true },
  admin: { role: "admin", isActive: true },
};

type Outcome = "allow" | "signed-out" | "not-staff" | "admin-only";

/** The expected outcome for each viewer on each kind of route. */
const EXPECTED: Record<string, Record<RouteClass, Outcome>> = {
  anonymous: { public: "allow", staff: "signed-out", admin: "signed-out" },
  "signed in, no profile": { public: "allow", staff: "not-staff", admin: "not-staff" },
  customer: { public: "allow", staff: "not-staff", admin: "not-staff" },
  "inactive staff": { public: "allow", staff: "not-staff", admin: "not-staff" },
  "inactive admin": { public: "allow", staff: "not-staff", admin: "not-staff" },
  staff: { public: "allow", staff: "allow", admin: "admin-only" },
  admin: { public: "allow", staff: "allow", admin: "allow" },
};

function outcome(viewer: AccessViewer, path: string): Outcome {
  const d = decideStaffAccess(viewer, path);
  return d.allowed ? "allow" : d.reason;
}

describe("classifyRoute (§6)", () => {
  it.each(STAFF_ROUTES)("%s is a staff route", (path) => {
    expect(classifyRoute(path)).toBe("staff");
  });
  it.each(ADMIN_ROUTES)("%s is admin only", (path) => {
    expect(classifyRoute(path)).toBe("admin");
  });
  it.each(PUBLIC_ROUTES)("%s is public", (path) => {
    expect(classifyRoute(path)).toBe("public");
  });

  it("/staff/menu itself (the availability panel) is for staff; everything below it is admin only", () => {
    expect(classifyRoute("/staff/menu")).toBe("staff");
    expect(classifyRoute("/staff/menu/")).toBe("staff");
    expect(classifyRoute("/staff/menu/new")).toBe("admin");
    expect(classifyRoute("/staff/menu/categories/edit")).toBe("admin");
    expect(classifyRoute("/staff/menus")).toBe("staff");
  });

  it("matches admin routes on whole segments", () => {
    expect(classifyRoute("/staff/users/abc")).toBe("admin");
    expect(classifyRoute("/staff/usersettings")).toBe("staff");
  });

  it("keeps one list of admin-only routes", () => {
    expect(ADMIN_ONLY_ROUTES).toEqual(["/staff/menu/*", "/staff/settings", "/staff/users", "/staff/activity", "/staff/data"]);
  });

  it.each(STAFF_API_ROUTES)("%s (a report CSV) is a staff route", (path) => {
    expect(classifyRoute(path)).toBe("staff");
  });

  it("/api/reports is guarded on whole segments and in any spelling; other API paths are public", () => {
    expect(classifyRoute("/api/reports")).toBe("staff");
    expect(classifyRoute("/API/Reports/sales.csv")).toBe("staff");
    expect(classifyRoute("/api//reports/%73ales.csv")).toBe("staff");
    expect(classifyRoute("/api/x/../reports/credit.csv")).toBe("staff");
    expect(classifyRoute("/api/reportsx")).toBe("public");
    expect(classifyRoute("/api/health")).toBe("public");
    expect(isApiPath("/api/reports/sales.csv")).toBe(true);
    expect(isApiPath("/API/reports")).toBe(true);
    expect(isApiPath("/staff/reports/sales")).toBe(false);
    expect(isApiPath("/apiary")).toBe(false);
  });

  it("an unknown /staff page is a staff route (fails closed)", () => {
    expect(classifyRoute("/staff/something-new")).toBe("staff");
  });
});

describe("normalizePath: odd spellings can't slip past", () => {
  it.each([
    ["/STAFF/Users", "/staff/users"],
    ["//staff//users/", "/staff/users"],
    ["/%73taff/users", "/staff/users"],
    ["/%2573taff/users", "/staff/users"],
    ["/staff/./users", "/staff/users"],
    ["/x/../staff/settings", "/staff/settings"],
    ["\\staff\\data", "/staff/data"],
    ["/staff/menu%2Fnew", "/staff/menu/new"],
    ["/%E0%A4%A", "/%e0%a4%a"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizePath(input)).toBe(expected);
  });

  it("classifies the odd spellings like the plain ones", () => {
    expect(classifyRoute("/STAFF")).toBe("staff");
    expect(classifyRoute("/%73taff/users")).toBe("admin");
    expect(classifyRoute("/staff/menu%2Fnew")).toBe("admin");
    expect(classifyRoute("/staff/../staff/users")).toBe("admin");
  });
});

describe("decideStaffAccess: every route × every viewer", () => {
  const routes: Array<[string, RouteClass]> = [
    ...STAFF_ROUTES.map((r) => [r, "staff"] as [string, RouteClass]),
    ...STAFF_API_ROUTES.map((r) => [r, "staff"] as [string, RouteClass]),
    ...ADMIN_ROUTES.map((r) => [r, "admin"] as [string, RouteClass]),
    ...PUBLIC_ROUTES.map((r) => [r, "public"] as [string, RouteClass]),
  ];
  for (const [name, viewer] of Object.entries(VIEWERS)) {
    describe(name, () => {
      it.each(routes)("%s", (path, routeClass) => {
        expect(outcome(viewer, path)).toBe(EXPECTED[name][routeClass]);
      });
    });
  }

  it("anonymous and customer requests to /staff and every /staff/* route are refused", () => {
    for (const path of [...STAFF_ROUTES, ...STAFF_API_ROUTES, ...ADMIN_ROUTES]) {
      expect(decideStaffAccess(VIEWERS.anonymous, path).allowed, path).toBe(false);
      expect(decideStaffAccess(VIEWERS.customer, path).allowed, path).toBe(false);
    }
  });
});

describe("reasonFor (the 403 page's message)", () => {
  it("words the reason from the viewer alone", () => {
    expect(reasonFor(VIEWERS.anonymous)).toBe("signed-out");
    expect(reasonFor(VIEWERS.customer)).toBe("not-staff");
    expect(reasonFor(VIEWERS["inactive staff"])).toBe("not-staff");
    expect(reasonFor(VIEWERS.staff)).toBe("admin-only");
    expect(reasonFor(VIEWERS.admin)).toBe("admin-only");
  });
});
