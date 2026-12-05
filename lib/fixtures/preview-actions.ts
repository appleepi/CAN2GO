"use server";
/**
 * No-op form actions for the /dev/ui gallery and screens (development only):
 * the forms render and submit, and nothing is saved.
 */
import type { FormState } from "@/lib/forms";

export async function previewAction(): Promise<FormState> {
  if (process.env.NODE_ENV === "production") return { status: "error", message: "Not available." };
  return { status: "success", message: "Preview only: nothing was saved." };
}

/** /dev/ui checkout: Place order does nothing and says so. */
export async function previewPlaceOrder(): Promise<{ ok: false; key: string; message: string }> {
  return { ok: false, key: "PREVIEW", message: "Preview only: no order was placed." };
}

/** /dev/ui order page: Cancel order does nothing and says so. */
export async function previewCancelOrder(): Promise<{ ok: false; message: string }> {
  return { ok: false, message: "Preview only: the order wasn't cancelled." };
}

/** /dev/ui board and staff order page: every action does nothing and says so. */
export async function previewStaffAction(): Promise<{ ok: false; message: string }> {
  return { ok: false, message: "Preview only: nothing was saved." };
}

/** /dev/ui notifications: Mark all as read does nothing and says so. */
export async function previewMarkAllRead(): Promise<{ ok: false; message: string }> {
  return { ok: false, message: "Preview only: nothing was marked." };
}

/** /dev/ui hand-over: the customer's credit for the order (fixture). */
export async function previewHandOverCredit() {
  const { FIXTURE_HANDOVER_CREDIT } = await import("./credit");
  return { ok: true as const, summary: FIXTURE_HANDOVER_CREDIT };
}

/** /dev/ui credit payment: the customer search finds Ana. */
export async function previewFindCustomers() {
  const { FIXTURE_FOUND_CUSTOMER } = await import("./credit");
  return { ok: true as const, customers: [FIXTURE_FOUND_CUSTOMER] };
}

/** /dev/ui credit payment: Ana's account (fixture). */
export async function previewCustomerCredit() {
  const { FIXTURE_CREDIT_SUMMARY } = await import("./credit");
  return { ok: true as const, summary: FIXTURE_CREDIT_SUMMARY };
}
