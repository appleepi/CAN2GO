/** "Only 3 left" or "Sold out" under a dish (§5.2). Nothing when the dish is simply available. */
import type { AvailabilityState } from "@/lib/menu/types";

export function AvailabilityLabel({ availability, servingsLeft }: { availability: AvailabilityState; servingsLeft: number | null }) {
  if (availability === "low" && servingsLeft !== null) {
    return (
      <span data-testid="availability" className="mt-1 inline-flex w-fit rounded-md bg-amber-tint px-2 text-sm font-semibold text-amber">
        Only {servingsLeft} left
      </span>
    );
  }
  if (availability === "sold_out") {
    return (
      <span data-testid="availability" className="mt-1 inline-flex w-fit rounded-md bg-muted-tint px-2 text-sm font-semibold text-muted">
        Sold out
      </span>
    );
  }
  return null;
}
