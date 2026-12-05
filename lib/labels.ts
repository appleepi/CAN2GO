import type { AppRole } from "@/lib/auth/access";

/** The words people see for each app role (§3). */
export const ROLE_LABEL: Record<AppRole, string> = {
  customer: "Customer",
  staff: "Staff",
  admin: "Admin (owner)",
};
