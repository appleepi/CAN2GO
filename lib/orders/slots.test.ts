import { describe, expect, it } from "vitest";
import { formatTime } from "@/lib/time";
import { pickupSlots } from "./slots";

// Tue 1 Dec 2026; the canteen closes at 5:00 PM Manila = 09:00 UTC.
const CLOSES = "2026-12-01T17:00:00+08:00";
const slots = (now: string, lead = 15, slot = 15, closesAt = CLOSES) =>
  pickupSlots({ now, closesAt, leadMinutes: lead, slotMinutes: slot }).map(formatTime);

describe("pickupSlots (§5.3: 15-minute slots from now + lead until 15 min before closing)", () => {
  it("starts at the first slot at least the lead time ahead and ends 15 min before closing", () => {
    const s = slots("2026-12-01T11:30:00+08:00");
    expect(s[0]).toBe("11:45 AM");
    expect(s.at(-1)).toBe("4:45 PM");
    expect(s).toHaveLength(21); // 11:45 ... 4:45
  });

  it("rounds up to the next slot when now + lead falls between slots", () => {
    expect(slots("2026-12-01T11:31:00+08:00")[0]).toBe("12:00 PM");
    expect(slots("2026-12-01T11:30:01+08:00")[0]).toBe("12:00 PM");
    expect(slots("2026-12-01T11:44:59+08:00")[0]).toBe("12:00 PM");
  });

  it("is empty when no slot is left today", () => {
    expect(slots("2026-12-01T16:31:00+08:00")).toEqual([]);
    expect(slots("2026-12-01T16:30:00+08:00")).toEqual(["4:45 PM"]);
  });

  it("follows the slot length and lead time from settings", () => {
    expect(slots("2026-12-01T16:00:00+08:00", 0, 30)).toEqual(["4:00 PM", "4:30 PM"]);
    expect(slots("2026-12-01T16:00:00+08:00", 20, 10)).toEqual(["4:20 PM", "4:30 PM", "4:40 PM"]);
  });

  it("uses the closing time it is given (a 5:10 PM closing still ends at 4:45 on 15-min slots)", () => {
    expect(slots("2026-12-01T16:20:00+08:00", 15, 15, "2026-12-01T17:10:00+08:00")).toEqual(["4:45 PM"]);
  });

  it("returns ISO instants on the slot boundary", () => {
    expect(pickupSlots({ now: "2026-12-01T03:30:00Z", closesAt: "2026-12-01T09:00:00Z", leadMinutes: 15, slotMinutes: 15 })[0]).toBe(
      "2026-12-01T03:45:00.000Z",
    );
  });

  it("returns nothing for bad input instead of throwing", () => {
    expect(pickupSlots({ now: "nonsense", closesAt: CLOSES, leadMinutes: 15, slotMinutes: 15 })).toEqual([]);
    expect(pickupSlots({ now: "2026-12-01T11:30:00+08:00", closesAt: CLOSES, leadMinutes: 15, slotMinutes: 0 })).toEqual([]);
  });
});
