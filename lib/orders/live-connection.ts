/**
 * Realtime with its polling fallback (§8.4), without React, so the timing can
 * be unit-tested with fake timers. The hooks plug in the Supabase channel and
 * the poll: the order page (components/order/use-live-order.ts, 15 s), the
 * staff board (components/staff/board/use-live-board.ts, 10 s) and the
 * customer's bell (components/notifications/notification-bell.tsx, 30 s).
 *
 *   connecting --SUBSCRIBED--> live
 *   connecting --5 s without SUBSCRIBED, or an error--> polling (every 15 s)
 *   live --CHANNEL_ERROR / TIMED_OUT / CLOSED--> polling
 *   polling --SUBSCRIBED (the client rejoined)--> live, after one catch-up poll
 *
 * No Supabase client (no backend) means polling from the start. Polls are
 * skipped while the tab is hidden. The hook also polls when the window
 * regains focus, in every mode.
 */

export type LiveMode = "connecting" | "live" | "polling";

/** The statuses supabase-js reports to subscribe()'s callback (REALTIME_SUBSCRIBE_STATES). */
export type ChannelStatus = "SUBSCRIBED" | "TIMED_OUT" | "CLOSED" | "CHANNEL_ERROR";

export const JOIN_TIMEOUT_MS = 5_000;
/** §8.4 fallback intervals: the order page, the staff board, the customer's bell */
export const ORDER_POLL_MS = 15_000;
export const BOARD_POLL_MS = 10_000;
export const BELL_POLL_MS = 30_000;

export type LiveDeps = {
  /** joins the channel and reports its status; returns the "leave" function, or null when there is no client */
  subscribe: (onStatus: (status: ChannelStatus) => void) => (() => void) | null;
  /** fetches the order once */
  poll: () => void;
  /** tells the page which mode it is in (for "Live" / "Updating every 15 s") */
  onMode: (mode: LiveMode) => void;
  isVisible?: () => boolean;
  joinTimeoutMs?: number;
  pollMs?: number;
};

/** Starts live updates; returns the function that stops them. */
export function startLiveUpdates(deps: LiveDeps): () => void {
  const joinTimeoutMs = deps.joinTimeoutMs ?? JOIN_TIMEOUT_MS;
  const pollMs = deps.pollMs ?? ORDER_POLL_MS;
  const visible = deps.isVisible ?? (() => true);
  let mode: LiveMode = "connecting";
  let stopped = false;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let joinTimer: ReturnType<typeof setTimeout> | null = null;

  const pollIfVisible = () => {
    if (!stopped && visible()) deps.poll();
  };

  const setMode = (next: LiveMode) => {
    if (stopped || next === mode) return;
    const wasPolling = mode === "polling";
    mode = next;
    if (next === "polling" && !pollTimer) {
      pollIfVisible(); // catch up at once, then every pollMs
      pollTimer = setInterval(pollIfVisible, pollMs);
    }
    if (next === "live") {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
      // changes made while we were polling between two polls
      if (wasPolling) pollIfVisible();
    }
    deps.onMode(next);
  };

  deps.onMode(mode);
  const leave = deps.subscribe((status) => {
    if (status === "SUBSCRIBED") setMode("live");
    else setMode("polling");
  });
  if (!leave) {
    setMode("polling");
  } else {
    joinTimer = setTimeout(() => {
      if (mode === "connecting") setMode("polling");
    }, joinTimeoutMs);
  }

  return () => {
    stopped = true;
    if (joinTimer) clearTimeout(joinTimer);
    if (pollTimer) clearInterval(pollTimer);
    leave?.();
  };
}
