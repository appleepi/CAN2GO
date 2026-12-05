/**
 * The words of the canteen status line (§5.2): "Open until 5:00 PM",
 * "Closed. Opens Monday at 7:00 AM", "Online ordering is paused: {message}".
 * The state itself comes from canteen_status() in SQL; this only words it.
 */
import type { CanteenStatusLine } from "@/components/shell/status-line";
import { formatTime, formatWeekday, manilaDaysBetween } from "@/lib/time";
import type { CanteenStatus } from "./types";

/** "today at 7:00 AM", "tomorrow at 7:00 AM" or "Monday at 7:00 AM" (Asia/Manila). */
export function describeOpening(opensAt: string, now: string): string {
  const days = manilaDaysBetween(now, opensAt);
  const day = days === 0 ? "today" : days === 1 ? "tomorrow" : formatWeekday(opensAt);
  return `${day} at ${formatTime(opensAt)}`;
}

export function statusLineFor(status: CanteenStatus): CanteenStatusLine {
  switch (status.state) {
    case "open":
      return { kind: "open", until: formatTime(status.closesAt) };
    case "closed":
      return { kind: "closed", opensAt: status.opensAt ? describeOpening(status.opensAt, status.now) : null };
    case "paused":
      return { kind: "paused", message: status.message };
  }
}
