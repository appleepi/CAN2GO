/**
 * Fixture data for the /dev/ui gallery and screens (development only).
 * Fictional people, @example.com emails and 0917-000-00xx numbers (DEMO).
 */
import type { CustomerDetail, CustomerRow, MyAccount, UserRow } from "@/lib/data/types";

export const FIXTURE_ACCOUNT: MyAccount = {
  fullName: "Ana Reyes",
  email: "ana.reyes@example.com",
  mobile: "+639170000001",
  customerType: "student",
  studentNo: "2026-00001",
  consentAt: "2026-11-26T01:12:00Z",
  noticeVersion: "v1",
};

export const FIXTURE_ADMIN_ID = "00000000-0000-4000-8000-0000000000a1";

export const FIXTURE_USERS: UserRow[] = [
  { id: FIXTURE_ADMIN_ID, fullName: "Demo Owner", email: "owner@example.com", role: "admin", isActive: true, createdAt: "2026-11-20T00:00:00Z" },
  { id: "00000000-0000-4000-8000-0000000000b1", fullName: "Kent Cruz", email: "kent.cruz@example.com", role: "staff", isActive: true, createdAt: "2026-11-21T00:00:00Z" },
  { id: "00000000-0000-4000-8000-0000000000b2", fullName: "Rosa Lim", email: "rosa.lim@example.com", role: "staff", isActive: false, createdAt: "2026-11-21T00:00:00Z" },
  { id: "00000000-0000-4000-8000-0000000000c1", fullName: "Ana Reyes", email: "ana.reyes@example.com", role: "customer", isActive: true, createdAt: "2026-11-26T00:00:00Z" },
  { id: "00000000-0000-4000-8000-0000000000c2", fullName: "Ben Santos", email: "ben.santos@example.com", role: "customer", isActive: true, createdAt: "2026-11-26T00:00:00Z" },
];

export const FIXTURE_CUSTOMERS: CustomerRow[] = [
  { id: "00000000-0000-4000-8000-0000000000d1", fullName: "Ana Reyes", email: "ana.reyes@example.com", mobile: "+639170000001", customerType: "student", studentNo: "2026-00001", hasAccount: true, isDemo: false },
  { id: "00000000-0000-4000-8000-0000000000d2", fullName: "Ben Santos", email: "ben.santos@example.com", mobile: null, customerType: "visitor", studentNo: null, hasAccount: true, isDemo: false },
  { id: "00000000-0000-4000-8000-0000000000d3", fullName: "Cora Villanueva", email: null, mobile: "+639170000003", customerType: "employee", studentNo: null, hasAccount: false, isDemo: true },
  { id: "00000000-0000-4000-8000-0000000000d4", fullName: "Dino Magbanua", email: "dino.magbanua@example.com", mobile: "+639170000004", customerType: "student", studentNo: "2025-01234", hasAccount: true, isDemo: false },
];

export const FIXTURE_CUSTOMER_DETAIL: CustomerDetail = {
  ...FIXTURE_CUSTOMERS[0],
  accountRole: "customer",
  accountActive: true,
  consentAt: "2026-11-26T01:12:00Z",
  noticeVersion: "v1",
  createdAt: "2026-11-26T01:12:00Z",
  note: "Usually pays by GCash. No peanuts.",
  noteUpdatedAt: "2026-11-26T05:40:00Z",
  anonymizedAt: null,
};
