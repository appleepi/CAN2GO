import { describe, expect, it } from "vitest";
import { formatDate, formatTime } from "./time";

describe("dates and times in Asia/Manila (§11)", () => {
  it("formats a date like Thu, 26 Nov 2026", () => {
    expect(formatDate("2026-11-26T04:15:00Z")).toBe("Thu, 26 Nov 2026");
  });
  it("uses the Manila day, not UTC", () => {
    // 20:30 UTC on the 26th is 04:30 on the 27th in Manila
    expect(formatDate("2026-11-26T20:30:00Z")).toBe("Fri, 27 Nov 2026");
  });
  it("formats a time like 12:15 PM", () => {
    expect(formatTime("2026-11-26T04:15:00Z")).toBe("12:15 PM");
    expect(formatTime(new Date("2026-11-26T23:05:00Z"))).toBe("7:05 AM");
  });
  it("refuses something that isn't a date", () => {
    expect(() => formatDate("soon")).toThrow();
  });
});
