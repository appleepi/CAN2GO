/** /notifications (§5.6, §6): the customer's notifications, with Mark all as read. Signed-in users only. */
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NotificationsView } from "@/components/notifications/notifications-view";
import { CustomerPage } from "@/components/shell/customer-page";
import { Notice } from "@/components/ui/notice";
import { markAllReadAction } from "@/lib/actions/notifications";
import { loadMyNotifications } from "@/lib/data/notifications";
import { getViewer } from "@/lib/data/viewer";

export const metadata: Metadata = { title: "Notifications", robots: { index: false, follow: false } };

export default async function NotificationsPage() {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent("/notifications")}`);
  const loaded = await loadMyNotifications();

  return (
    <CustomerPage>
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
        <h1 className="font-display text-3xl font-extrabold">Notifications</h1>
        {loaded.ok ? (
          <NotificationsView notifications={loaded.data} markAllRead={markAllReadAction} now={new Date().toISOString()} />
        ) : (
          <Notice tone="error" className="mt-6">
            Your notifications didn&apos;t load. Check your connection, then reload the page.
          </Notice>
        )}
      </div>
    </CustomerPage>
  );
}
