import type { UserRow } from "@/lib/data/types";

/**
 * True when this account is the only active admin. /staff/users then disables
 * "change role" and "deactivate" for it. The database refuses it anyway
 * (LAST_ADMIN, profiles_guard), so this is only a convenience.
 */
export function isLastActiveAdmin(users: Pick<UserRow, "id" | "role" | "isActive">[], userId: string): boolean {
  const activeAdmins = users.filter((u) => u.role === "admin" && u.isActive);
  return activeAdmins.length === 1 && activeAdmins[0].id === userId;
}
