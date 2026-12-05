/** "Live" or "Updating every 15 s", shown quietly on the order page and the board (§8.4). */
import { RefreshCw } from "lucide-react";
import type { LiveMode } from "@/lib/orders/live-connection";

export function LiveBadge({ mode, pollSeconds = 15 }: { mode: LiveMode; pollSeconds?: number }) {
  if (mode === "live") {
    return (
      <span data-testid="live-badge" data-mode="live" className="inline-flex items-center gap-1.5 text-sm text-muted">
        <span aria-hidden className="size-2 rounded-full bg-leaf" />
        Live
      </span>
    );
  }
  return (
    <span data-testid="live-badge" data-mode={mode} className="inline-flex items-center gap-1.5 text-sm text-muted">
      <RefreshCw aria-hidden className="size-3.5" />
      {mode === "connecting" ? "Connecting…" : `Updating every ${pollSeconds} s`}
    </span>
  );
}
