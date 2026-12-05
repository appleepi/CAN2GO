import { describe, expect, it } from "vitest";
import { CANCEL_REASON_LABEL, ORDER_STATUSES, STATUS_LABEL, formatPickupNo, ticketMessage } from "./status";

describe("order statuses (plan §8.2, §11)", () => {
  it("match the database enum in order", () => {
    expect(ORDER_STATUSES).toEqual(["pending", "processing", "ready", "completed", "cancelled"]);
  });

  it("have the words of §11", () => {
    expect(ORDER_STATUSES.map((s) => STATUS_LABEL[s])).toEqual(["Placed", "Preparing", "Ready", "Picked up", "Cancelled"]);
  });

  it("give the ticket messages of §5.4 and §5.6", () => {
    expect(ticketMessage("pending", "047")).toBe("We'll tell you when it's ready.");
    expect(ticketMessage("ready", "047")).toBe("Ready for pickup. Show #047 at the counter.");
    expect(ticketMessage("cancelled", "047", CANCEL_REASON_LABEL.sold_out)).toBe("Reason: Sold out.");
    expect(ticketMessage("cancelled", "047")).toBe("This order was cancelled.");
  });
});

describe("formatPickupNo", () => {
  it.each([
    [1, "001"],
    [47, "047"],
    [999, "999"],
    [1000, "1000"],
  ])("%i -> %s", (n, s) => {
    expect(formatPickupNo(n)).toBe(s);
  });

  it("refuses non-positive or fractional numbers", () => {
    expect(() => formatPickupNo(0)).toThrow();
    expect(() => formatPickupNo(4.5)).toThrow();
  });
});
