import { describe, expect, it } from "vitest";
import { manilaDay, manilaDaysBetween } from "@/lib/time";
import { describeOpening, statusLineFor } from "./status";

describe("the canteen status line (§5.2)", () => {
  it("open: Open until 5:00 PM", () => {
    expect(statusLineFor({ state: "open", now: "2026-11-30T03:30:00Z", closesAt: "2026-11-30T09:00:00Z" })).toEqual({
      kind: "open",
      until: "5:00 PM",
    });
  });

  it("closed: opens today, tomorrow or on a weekday, in Manila days", () => {
    // Monday 6:00 AM Manila -> today at 7:00 AM
    expect(describeOpening("2026-11-29T23:00:00Z", "2026-11-29T22:00:00Z")).toBe("today at 7:00 AM");
    // Monday 10:00 PM Manila -> tomorrow (Tuesday) at 7:00 AM
    expect(describeOpening("2026-11-30T23:00:00Z", "2026-11-30T14:00:00Z")).toBe("tomorrow at 7:00 AM");
    // Saturday 6:00 PM Manila -> Monday at 7:00 AM
    expect(describeOpening("2026-12-06T23:00:00Z", "2026-12-05T10:00:00Z")).toBe("Monday at 7:00 AM");
    expect(statusLineFor({ state: "closed", now: "2026-12-06T04:00:00Z", opensAt: "2026-12-06T23:00:00Z" })).toEqual({
      kind: "closed",
      opensAt: "tomorrow at 7:00 AM",
    });
    expect(statusLineFor({ state: "closed", now: "2026-12-06T04:00:00Z", opensAt: null })).toEqual({ kind: "closed", opensAt: null });
  });

  it("paused: the staff's message, or none", () => {
    expect(statusLineFor({ state: "paused", now: "2026-11-30T03:00:00Z", message: "Back at 1:00 PM." })).toEqual({
      kind: "paused",
      message: "Back at 1:00 PM.",
    });
    expect(statusLineFor({ state: "paused", now: "2026-11-30T03:00:00Z", message: null })).toEqual({ kind: "paused", message: null });
  });
});

describe("Manila calendar days", () => {
  it("uses the Manila date, not UTC", () => {
    expect(manilaDay("2026-11-30T15:59:59Z")).toBe("2026-11-30");
    expect(manilaDay("2026-11-30T16:00:00Z")).toBe("2026-12-01");
  });
  it("counts days between two instants in Manila", () => {
    expect(manilaDaysBetween("2026-11-30T15:00:00Z", "2026-11-30T16:30:00Z")).toBe(1);
    expect(manilaDaysBetween("2026-12-31T10:00:00Z", "2027-01-04T10:00:00Z")).toBe(4);
    expect(manilaDaysBetween("2026-11-30T01:00:00Z", "2026-11-30T09:00:00Z")).toBe(0);
  });
});
