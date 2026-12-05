/** How a pickup time reads (§5.3, §11): "As soon as possible", "Later today, 12:15 PM". */
import { formatTime } from "@/lib/time";

export const ASAP_LABEL = "As soon as possible";

export function pickupLabel(pickupAt: string | null): string {
  return pickupAt ? `Later today, ${formatTime(pickupAt)}` : ASAP_LABEL;
}

/** The short form for cards and lists: "ASAP" or "12:15 PM". */
export function pickupShort(pickupAt: string | null): string {
  return pickupAt ? formatTime(pickupAt) : "ASAP";
}
