import { describe, expect, it } from "vitest";
import { REQUEST_ID_KEY, checkoutRequestId, resetCheckoutRequestId } from "./request-id";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];

describe("checkout request ID (§8.1 step 2: a double tap or reload reuses it)", () => {
  it("is made once and reused until reset", () => {
    const s = memoryStorage();
    let n = 0;
    const make = () => ids[n++];
    const first = checkoutRequestId(() => s, make);
    expect(first).toBe(ids[0]);
    expect(checkoutRequestId(() => s, make)).toBe(ids[0]);
    expect(s.data.get(REQUEST_ID_KEY)).toBe(ids[0]);
    resetCheckoutRequestId(() => s);
    expect(checkoutRequestId(() => s, make)).toBe(ids[1]);
  });

  it("works in memory when storage is blocked", () => {
    const blocked = () => {
      throw new Error("SecurityError");
    };
    resetCheckoutRequestId(blocked);
    let n = 0;
    const make = () => ids[n++];
    expect(checkoutRequestId(blocked, make)).toBe(ids[0]);
    expect(checkoutRequestId(blocked, make)).toBe(ids[0]);
    resetCheckoutRequestId(blocked);
    expect(checkoutRequestId(blocked, make)).toBe(ids[1]);
  });

  it("ignores a stored value that isn't a UUID", () => {
    const s = memoryStorage();
    resetCheckoutRequestId(() => s);
    s.setItem(REQUEST_ID_KEY, "<script>");
    expect(checkoutRequestId(() => s, () => ids[1])).toBe(ids[1]);
  });
});
