import { describe, expect, it, vi } from "vitest";
import { EMPTY_CART } from "./cart";
import { CART_STORAGE_KEY, createDeviceStore, createMemoryStore } from "./store";

const LINE = { dishId: "00000000-0000-4000-8000-000000000001", name: "Turon", price: "15.00", qty: 2, note: "" };

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

describe("the device cart store (§5.3: browser storage with try/catch, memory fallback)", () => {
  it("memory store: notifies subscribers and keeps the snapshot stable until it changes", () => {
    const store = createMemoryStore();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    const first = store.get();
    expect(store.get()).toBe(first);
    store.set({ lines: [LINE] });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get().lines).toEqual([LINE]);
    off();
    store.set(EMPTY_CART);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("reads and writes the cart in storage", () => {
    const storage = fakeStorage({ [CART_STORAGE_KEY]: JSON.stringify({ lines: [LINE] }) });
    const store = createDeviceStore(CART_STORAGE_KEY, () => storage);
    expect(store.get().lines).toEqual([LINE]);
    store.set({ lines: [{ ...LINE, qty: 3 }] });
    expect(JSON.parse(storage.data[CART_STORAGE_KEY]).lines[0].qty).toBe(3);
  });

  it("works in memory when storage throws (blocked or full)", () => {
    const throwing = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    const store = createDeviceStore(CART_STORAGE_KEY, () => throwing);
    expect(store.get()).toEqual(EMPTY_CART);
    store.set({ lines: [LINE] });
    expect(store.get().lines).toEqual([LINE]);
  });

  it("works in memory when there is no storage at all (server, old browsers)", () => {
    const store = createDeviceStore(CART_STORAGE_KEY, () => null);
    store.set({ lines: [LINE] });
    expect(store.get().lines).toEqual([LINE]);
  });

  it("ignores a broken stored value", () => {
    const store = createDeviceStore(CART_STORAGE_KEY, () => fakeStorage({ [CART_STORAGE_KEY]: "{oops" }));
    expect(store.get()).toEqual(EMPTY_CART);
  });
});
