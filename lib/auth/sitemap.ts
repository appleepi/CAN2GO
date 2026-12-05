/**
 * The staff routes of plan §6, with example values for the dynamic segments.
 * Only tests use this list: the unit test of decideStaffAccess and the e2e
 * 403 sweep. Many of these pages arrive in later phases; the guard covers them
 * already (proxy.ts refuses before routing).
 */

/** §6 "Staff /staff": staff and admin. */
export const STAFF_ROUTES = [
  "/staff",
  "/staff/orders",
  "/staff/orders/C2G-7KQ2MD",
  "/staff/orders/C2G-7KQ2MD/receipt",
  "/staff/menu",
  "/staff/payments",
  "/staff/customers",
  "/staff/customers/3f0c1a7e-0000-4000-8000-000000000001",
  "/staff/reports",
  "/staff/reports/sales",
  "/staff/reports/top-dishes",
  "/staff/reports/orders",
  "/staff/reports/payments",
  "/staff/reports/credit",
] as const;

/** §6 "Route handlers": the report CSVs (staff and admin), answered with a plain-text 403. */
export const STAFF_API_ROUTES = [
  "/api/reports/sales.csv",
  "/api/reports/top-dishes.csv",
  "/api/reports/orders.csv",
  "/api/reports/payments.csv",
  "/api/reports/credit.csv",
  "/api/reports/sales.csv?from=2026-11-30&to=2026-12-05",
] as const;

/** §6 "Admin only": staff get 403. */
export const ADMIN_ROUTES = [
  "/staff/menu/new",
  "/staff/menu/3f0c1a7e-0000-4000-8000-000000000002",
  "/staff/menu/categories",
  "/staff/settings",
  "/staff/users",
  "/staff/activity",
  "/staff/data",
] as const;
