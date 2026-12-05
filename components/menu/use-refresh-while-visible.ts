"use client";
/**
 * Keeps the menu's availability fresh (§5.2 "changes reach open menus within
 * seconds"): re-renders the page on the server when the window regains focus
 * or the tab becomes visible again, and every 30 s while it is visible. Hidden
 * tabs don't poll. The server checks availability again at checkout anyway.
 */
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export const MENU_REFRESH_MS = 30_000;

export function useRefreshWhileVisible(enabled: boolean, intervalMs = MENU_REFRESH_MS) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    const refreshIfVisible = () => {
      // focus and visibilitychange often fire together: one refresh is enough
      if (document.visibilityState !== "visible" || Date.now() - last < 2_000) return;
      last = Date.now();
      router.refresh();
    };
    const timer = window.setInterval(refreshIfVisible, intervalMs);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [enabled, intervalMs, router]);
}
