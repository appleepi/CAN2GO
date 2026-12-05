/**
 * Plain data shapes for the account and customer pages. The loaders in
 * lib/data/ produce them from database rows; the presentational components
 * take them as props, so /dev/ui can feed them fixtures.
 */
import type { AppRole } from "@/lib/auth/access";
import type { CustomerType } from "@/lib/validation/accounts";

/** /account: the signed-in user's own record. */
export type MyAccount = {
  fullName: string;
  email: string;
  /** +639XXXXXXXXX or null */
  mobile: string | null;
  customerType: CustomerType;
  studentNo: string | null;
  /** ISO time of the privacy consent, and the notice version */
  consentAt: string | null;
  noticeVersion: string | null;
};

/** One account on /staff/users. */
export type UserRow = {
  id: string;
  fullName: string;
  email: string;
  role: AppRole;
  isActive: boolean;
  createdAt: string;
};

/** One customer on /staff/customers. */
export type CustomerRow = {
  id: string;
  fullName: string;
  email: string | null;
  mobile: string | null;
  customerType: CustomerType;
  studentNo: string | null;
  hasAccount: boolean;
  isDemo: boolean;
};

/** /staff/customers/[id]. */
export type CustomerDetail = CustomerRow & {
  accountRole: AppRole | null;
  accountActive: boolean | null;
  consentAt: string | null;
  noticeVersion: string | null;
  createdAt: string;
  note: string | null;
  noteUpdatedAt: string | null;
  /** set when the record was anonymized (a deletion request, §5.1) */
  anonymizedAt: string | null;
};

/** What a loader returns: the data, or why there is none (the page fails soft). */
export type Loaded<T> = { ok: true; data: T } | { ok: false; reason: "not_configured" | "unavailable" };
