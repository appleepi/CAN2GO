"use client";
/**
 * Keeps the order page's order up to date (§5.4, §8.4): a Supabase Realtime
 * subscription to this one order (RLS lets the customer receive only their
 * own), with polling as the fallback (lib/orders/live-connection.ts: if the
 * channel hasn't joined within 5 s, or drops, poll my_orders every 15 s) and a
 * poll whenever the window regains focus. Events, polls and fresh server props
 * all go through the same reducer (lib/orders/live.ts). An event carries no
 * payment status (a payment only touches the order's updated_at), so a poll
 * follows each event.
 */
import { useEffect, useReducer, useState } from "react";
import { liveOrderReducer, patchFromRow } from "@/lib/orders/live";
import { startLiveUpdates, type ChannelStatus, type LiveMode } from "@/lib/orders/live-connection";
import type { MyOrder } from "@/lib/orders/types";
import { toMyOrder, type MyOrderRow } from "@/lib/data/order-rows";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function useLiveOrder(initial: MyOrder, enabled = true): { order: MyOrder; mode: LiveMode } {
  const [order, dispatch] = useReducer(liveOrderReducer, initial);
  const [mode, setMode] = useState<LiveMode>(enabled ? "connecting" : "live");

  // The server sent a fresh copy (e.g. after Cancel order): merge it like a poll.
  useEffect(() => {
    dispatch({ type: "poll", order: initial });
  }, [initial]);

  useEffect(() => {
    if (!enabled) return;
    const supabase = createSupabaseBrowserClient();
    const { id, code } = initial;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      if (!supabase) return;
      try {
        const { data, error } = await supabase.rpc("my_orders", { p_code: code, p_active_only: false });
        if (!error && Array.isArray(data) && data[0]) dispatch({ type: "poll", order: toMyOrder(data[0] as MyOrderRow) });
      } catch {
        // offline: the next poll tries again
      }
    };

    const stop = startLiveUpdates({
      subscribe: (onStatus) => {
        if (!supabase) return null;
        const channel = supabase
          .channel(`order-${id}`)
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${id}` }, (payload) => {
            const patch = patchFromRow(payload.new as Record<string, unknown>);
            if (patch) dispatch({ type: "event", order: patch });
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => void poll(), 500);
          })
          .subscribe((status) => onStatus(status as ChannelStatus));
        return () => {
          void supabase.removeChannel(channel);
        };
      },
      poll: () => void poll(),
      onMode: setMode,
      isVisible: () => document.visibilityState === "visible",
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
    // one subscription per order
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, initial.id]);

  return { order, mode };
}
