/**
 * The staff area (§6, §12). proxy.ts has already answered 403 to anyone who
 * isn't active staff or admin; this layout checks again on the server with the
 * same pure function. Each page checks its own route too (a layout check alone
 * doesn't protect pages in the App Router) and renders the staff shell.
 */
import type { Metadata } from "next";
import { requireStaff } from "@/lib/data/viewer";

export const metadata: Metadata = {
  title: { default: "Staff", template: "%s | CAN2GO staff" },
  robots: { index: false, follow: false },
};

export default async function StaffLayout({ children }: LayoutProps<"/staff">) {
  await requireStaff("/staff");
  return children;
}
