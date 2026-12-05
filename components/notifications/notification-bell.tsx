"use client";
/**
 * The customer's bell (§5.6): the unread count, kept current by Realtime on
 * notifications (RLS: own rows only) with polling every 30 s and on focus as
 * the fallback (§8.4); a pop-up when a notification arrives while the app is
 * open; and, for "#047 is ready", a browser notification if the customer
 * allowed them (asked on the order page, never on a first visit).
 */
import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { BELL_POLL_MS, startLiveUpdates, type ChannelStatus } from "@/lib/orders/live-connection";
import {
  initialNotifications,
  notificationsReducer,
  toAppNotification,
  type AppNotification,
} from "@/lib/notifications/live";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { NotificationToasts } from "./notification-toasts";

const COLUMNS = "id, kind, title, body, read_at, created_at, orders(code)";

type Props = {
  unread: number;
  /** the signed-in user; without it (fixtures) the bell is static */
  userId?: string;
  /** the server's time when the page was made: only newer notifications pop up */
  since?: string;
  /** fixtures: pop-ups to show */
  previewToasts?: AppNotification[];
};

export function NotificationBell({ unread: initialUnread, userId, since, previewToasts }: Props) {
  const [state, dispatch] = useReducer(notificationsReducer, null, () => ({
    ...initialNotifications(initialUnread, since ?? new Date(0).toISOString()),
    toasts: previewToasts ?? [],
  }));
  const router = useRouter();
  const shownReady = useRef(new Set<string>());
  const dismiss = useCallback((id: string) => dispatch({ type: "dismiss", id }), []);

  // a fresh count from the server (e.g. after Mark all as read)
  useEffect(() => {
    dispatch({ type: "count", unread: initialUnread });
  }, [initialUnread]);

  useEffect(() => {
    if (!userId || !since) return;
    const supabase = createSupabaseBrowserClient();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (!supabase) return;
      try {
        const [list, count] = await Promise.all([
          supabase.from("notifications").select(COLUMNS).order("created_at", { ascending: false }).limit(10),
          supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
        ]);
        if (list.error || count.error || !Array.isArray(list.data)) return;
        const latest = list.data.map((r) => toAppNotification(r as Record<string, unknown>)).filter((n): n is AppNotification => n !== null);
        dispatch({ type: "poll", unread: count.count ?? 0, latest });
      } catch {
        // offline: the next poll tries again
      }
    };
    const pollSoon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void poll(), 300);
    };

    const stop = startLiveUpdates({
      subscribe: (onStatus) => {
        if (!supabase) return null;
        const channel = supabase
          .channel(`notifications-${userId}`)
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, pollSoon)
          .subscribe((status) => onStatus(status as ChannelStatus));
        return () => {
          void supabase.removeChannel(channel);
        };
      },
      poll: () => void poll(),
      onMode: () => undefined,
      isVisible: () => document.visibilityState === "visible",
      pollMs: BELL_POLL_MS,
    });

    let last = 0;
    const onFocus = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 2_000) return;
      last = Date.now();
      void poll();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      stop();
      if (timer) clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [userId, since]);

  // "#047 is ready": a browser notification too, if the customer allowed them.
  useEffect(() => {
    if (!userId) return;
    for (const t of state.toasts) {
      if (t.kind !== "order_ready" || shownReady.current.has(t.id)) continue;
      shownReady.current.add(t.id);
      showBrowserNotification(t, (href) => router.push(href));
    }
  }, [state.toasts, userId, router]);

  const label = state.unread > 0 ? `Notifications, ${state.unread} unread` : "Notifications";
  return (
    <>
      <Link
        href="/notifications"
        aria-label={label}
        data-testid="bell"
        className="relative flex size-11 items-center justify-center rounded-lg text-white hover:bg-white/10"
      >
        <Bell aria-hidden className="size-6" />
        {state.unread > 0 && (
          <span
            aria-hidden
            data-testid="bell-count"
            className="absolute top-1 right-0.5 flex min-w-5 items-center justify-center rounded-full bg-chili px-1 text-sm leading-5 font-semibold text-white tabular-nums"
          >
            {state.unread > 9 ? "9+" : state.unread}
          </span>
        )}
      </Link>
      <NotificationToasts toasts={state.toasts} onDismiss={dismiss} autoDismiss={!previewToasts} />
    </>
  );
}

function showBrowserNotification(n: AppNotification, open: (href: string) => void) {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const note = new Notification(n.title, { body: n.body, tag: `can2go-${n.id}`, icon: "/icon.png" });
    note.onclick = () => {
      window.focus();
      if (n.orderCode) open(`/orders/${n.orderCode}`);
      note.close();
    };
  } catch {
    // some phones only allow notifications from a service worker (backlog); the pop-up still shows
  }
}
