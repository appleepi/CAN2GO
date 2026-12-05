"use client";
/**
 * /notifications (§5.6): the customer's messages, newest first, unread ones
 * marked, each linking to its order; Mark all as read (only read_at changes).
 */
import { Bell, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import type { MarkReadResult } from "@/lib/actions/notifications";
import { cx } from "@/lib/cx";
import { notificationHref, type AppNotification } from "@/lib/notifications/live";
import { formatDate, formatTime, manilaDay } from "@/lib/time";

type Props = {
  notifications: AppNotification[];
  markAllRead: () => Promise<MarkReadResult>;
  /** the server's time, to word "Today" */
  now: string;
};

export function NotificationsView({ notifications, markAllRead, now }: Props) {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unread = notifications.filter((n) => !n.readAt).length;

  async function onMarkAll() {
    setSending(true);
    setError(null);
    let result: MarkReadResult;
    try {
      result = await markAllRead();
    } catch {
      result = { ok: false, message: "We couldn't reach the canteen. Check your connection and try again." };
    }
    setSending(false);
    if (result.ok) router.refresh();
    else setError(result.message);
  }

  if (notifications.length === 0) {
    return (
      <div data-testid="notifications-empty" className="mt-6 rounded-xl bg-paper px-5 py-10 text-center shadow-1 ring-1 ring-line">
        <Bell aria-hidden className="mx-auto size-8 text-muted" />
        <p className="mt-3 font-semibold">No notifications yet.</p>
        <p className="mt-1 text-muted">When you place an order, we&apos;ll tell you here when it&apos;s being prepared and when it&apos;s ready.</p>
      </div>
    );
  }

  const today = manilaDay(now);
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted" data-testid="unread-summary">
          {unread === 0 ? "All read." : unread === 1 ? "1 unread" : `${unread} unread`}
        </p>
        <Button variant="secondary" onClick={() => void onMarkAll()} disabled={sending || unread === 0}>
          {sending ? "Marking…" : "Mark all as read"}
        </Button>
      </div>
      {error && (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      )}
      <ul data-testid="notifications" className="mt-3 divide-y divide-line rounded-xl bg-paper shadow-1 ring-1 ring-line">
        {notifications.map((n) => (
          <li key={n.id}>
            <Link href={notificationHref(n)} data-unread={!n.readAt || undefined} className="flex items-start gap-3 px-4 py-3.5 hover:bg-canvas">
              <span aria-hidden className={cx("mt-2 size-2.5 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-red")} />
              <span className="min-w-0 flex-1">
                <span className={cx("block", !n.readAt && "font-semibold")}>
                  {n.title}
                  {!n.readAt && <span className="sr-only"> (unread)</span>}
                </span>
                <span className="block text-muted">{n.body}</span>
                <span className="mt-0.5 block text-sm text-muted">
                  {manilaDay(n.createdAt) === today ? "Today" : formatDate(n.createdAt)}, {formatTime(n.createdAt)}
                </span>
              </span>
              <ChevronRight aria-hidden className="mt-1 size-5 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
