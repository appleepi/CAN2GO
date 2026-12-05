/**
 * Where the cart lives on the device (§5.3): browser storage when it can be
 * used, otherwise memory (private browsing or blocked storage), so the cart
 * still works for the visit. Every storage call is wrapped in try/catch.
 *
 * A store is a tiny external store for React's useSyncExternalStore: the
 * snapshot only changes when the cart does. Other tabs are followed through
 * the "storage" event.
 */
import { EMPTY_CART, parseCart, type Cart } from "./cart";

export const CART_STORAGE_KEY = "can2go.cart.v1";

export type CartStore = {
  subscribe(listener: () => void): () => void;
  get(): Cart;
  set(cart: Cart): void;
};

/** A cart kept in memory only (the fallback, and fixtures in /dev/ui). */
export function createMemoryStore(initial: Cart = EMPTY_CART): CartStore {
  let cart = initial;
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => cart,
    set(next) {
      cart = next;
      listeners.forEach((l) => l());
    },
  };
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** The device cart. `storage` is injectable for tests; by default window.localStorage. */
export function createDeviceStore(key = CART_STORAGE_KEY, storage?: () => StorageLike | null): CartStore {
  const getStorage =
    storage ??
    (() => {
      try {
        return typeof window === "undefined" ? null : window.localStorage;
      } catch {
        return null; // access itself can throw when storage is blocked
      }
    });
  const memory = createMemoryStore();
  let loaded = false;

  function load() {
    if (loaded) return;
    loaded = true;
    try {
      memory.set(parseCart(getStorage()?.getItem(key) ?? null));
    } catch {
      // keep the memory cart
    }
  }

  return {
    subscribe(listener) {
      const unsubscribe = memory.subscribe(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key !== key) return;
        memory.set(parseCart(event.newValue));
      };
      if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
      return () => {
        unsubscribe();
        if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
      };
    },
    get() {
      load();
      return memory.get();
    },
    set(next) {
      loaded = true;
      memory.set(next);
      try {
        getStorage()?.setItem(key, JSON.stringify(next));
      } catch {
        // storage full or blocked: the cart stays in memory for this visit
      }
    },
  };
}
