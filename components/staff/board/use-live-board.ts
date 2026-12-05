"use client";
/**
 * Keeps the board up to date (§5.5, §8.4): a Supabase Realtime subscription
 * to every change on orders (RLS lets active staff receive all rows), with
 * polling as the fallback (lib/orders/live-connection.ts: if the channel
 * hasn't joined within 5 s, or drops, poll staff_orders() every 10 s) and a
 * poll whenever the window regains focus. An event moves its card at once;
 * since events carry no lines, customer or payment, a poll follows shortly
 * after (that is also how a brand-new order gets its card). Events, polls and
 * fresh server props all go through boardReducer (lib/orders/board.ts).
 */
import { useEffect, useReducer, useRef, useState } from "react";
import { toStaffOrder, type StaffOrderRow } from "@/lib/data/order-rows";
import { boardReducer } from "@/lib/orders/board";
import { patchFromRow } from "@/lib/orders/live";
import { BOARD_POLL_MS, startLiveUpdates, type ChannelStatus, type LiveMode } from "@/lib/orders/live-connection";
import type { StaffOrder } from "@/lib/orders/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/** after an event, wait this long for more before polling once */
const EVENT_POLL_DELAY_MS = 600;

export function useLiveBoard(initial: StaffOrder[], day: string, enabled = true): { orders: StaffOrder[]; mode: LiveMode } {
  const [orders, dispatch] = useReducer(boardReducer, initial);
  const [mode, setMode] = useState<LiveMode>(enabled ? "connecting" : "live");
  const first = useRef(true);

  // The server sent a fresh list (after an action's refresh()): merge it like a poll.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    dispatch({ type: "poll", orders: initial });
  }, [initial]);

  useEffect(() => {
    if (!enabled) return;
    const supabase = createSupabaseBrowserClient();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (!supabase) return;
      try {
        const { data, error } = await supabase.rpc("staff_orders", { p_day: day, p_limit: 500 });
        if (!error && Array.isArray(data)) dispatch({ type: "poll", orders: (data as StaffOrderRow[]).map(toStaffOrder) });
      } catch {
        // offline: the next poll tries again
      }
    };
    const pollSoon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void poll(), EVENT_POLL_DELAY_MS);
    };

    const stop = startLiveUpdates({
      subscribe: (onStatus) => {
        if (!supabase) return null;
        const channel = supabase
          .channel(`staff-board-${day}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, (payload) => {
            const patch = patchFromRow((payload.new ?? {}) as Record<string, unknown>);
            if (patch && patch.orderDay === day) dispatch({ type: "event", order: patch });
            pollSoon();
          })
          .subscribe((status) => onStatus(status as ChannelStatus));
        return () => {
          void supabase.removeChannel(channel);
        };
      },
      poll: () => void poll(),
      onMode: setMode,
      isVisible: () => document.visibilityState === "visible",
      pollMs: BOARD_POLL_MS,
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
  }, [enabled, day]);

  return { orders, mode };
}
