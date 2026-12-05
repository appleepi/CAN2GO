/**
 * The customer's notifications while the app is open (§5.6, §8.4): the bell's
 * unread count and the pop-ups (toasts). Realtime INSERT events on
 * notifications only trigger a poll (an event has no order code for the
 * link), so ONE path decides what is shown: this reducer, fed by polls (on an
 * event, every 30 s and on focus) and by the server's count.
 *
 * Rules:
 *   - a notification pops up at most once (ids seen), and only if it is
 *     unread and newer than the page (`since`, the server's time when the page
 *     was made): opening the app never replays old messages;
 *   - the unread count is the latest one the database gave.
 */

import { timeKey } from "@/lib/orders/live";

/** An ISO time (Postgres may send microseconds) as ms since 1970. */
function ms(iso: string): number {
  const key = timeKey(iso);
  return Number.isNaN(key) ? Date.parse(iso) : key / 1000;
}

export type NotificationKind =
  | "order_placed"
  | "order_preparing"
  | "order_ready"
  | "order_picked_up"
  | "order_cancelled"
  | "credit_charged"
  | "credit_payment"
  | "credit_adjustment";

export type AppNotification = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  /** the order's code, for the link to /orders/[code] (null for account messages) */
  orderCode: string | null;
  readAt: string | null;
  createdAt: string;
};

export type NotificationsState = {
  unread: number;
  /** ms since 1970: only notifications created after this pop up */
  since: number;
  seen: ReadonlySet<string>;
  /** waiting to be shown, oldest first */
  toasts: AppNotification[];
};

export type NotificationsAction =
  | { type: "poll"; unread: number; latest: AppNotification[] }
  | { type: "count"; unread: number }
  | { type: "dismiss"; id: string };

export function initialNotifications(unread: number, since: string): NotificationsState {
  return { unread, since: ms(since), seen: new Set(), toasts: [] };
}

/** Most pop-ups kept at once; older ones make way. */
export const MAX_TOASTS = 3;

export function notificationsReducer(state: NotificationsState, action: NotificationsAction): NotificationsState {
  switch (action.type) {
    case "poll": {
      const fresh = action.latest
        .filter((n) => !state.seen.has(n.id) && !n.readAt && ms(n.createdAt) > state.since)
        .sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
      return {
        ...state,
        unread: action.unread,
        seen: new Set([...state.seen, ...action.latest.map((n) => n.id)]),
        toasts: fresh.length ? [...state.toasts, ...fresh].slice(-MAX_TOASTS) : state.toasts,
      };
    }
    case "count":
      return action.unread === state.unread ? state : { ...state, unread: action.unread };
    case "dismiss":
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) };
  }
}

/** A notifications row (snake_case, from PostgREST or Realtime) as an AppNotification, or null. */
export function toAppNotification(row: Record<string, unknown>): AppNotification | null {
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const id = str(row.id);
  const kind = str(row.kind) as NotificationKind | null;
  const title = str(row.title);
  const body = str(row.body);
  const createdAt = str(row.created_at);
  if (!id || !kind || !title || !body || !createdAt) return null;
  // PostgREST embeds the order as { code } (or an array of one); Realtime rows have no code
  const order = Array.isArray(row.orders) ? row.orders[0] : row.orders;
  const orderCode = order && typeof order === "object" ? str((order as Record<string, unknown>).code) : null;
  return { id, kind, title, body, orderCode, readAt: str(row.read_at), createdAt };
}

/** Where a notification leads: its order's page, or the list. */
export function notificationHref(n: Pick<AppNotification, "orderCode"> & { kind?: NotificationKind }): string {
  if (n.orderCode) return `/orders/${n.orderCode}`;
  // credit payments and adjustments are about the account, not an order (Phase 5)
  return n.kind === "credit_payment" || n.kind === "credit_adjustment" ? "/account" : "/notifications";
}
