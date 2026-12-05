/**
 * The checkout's request ID (§8.1 step 2, §5.3): made once per checkout
 * attempt and kept in sessionStorage, so a double tap, a network retry or a
 * reload sends the SAME ID and place_order() returns the same order instead of
 * making a second one. Replaced only after an order is placed.
 * Storage can be blocked (private browsing): then it lives in memory for the visit.
 */
export const REQUEST_ID_KEY = "can2go.checkout.request.v1";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let memoryId: string | null = null;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** The current attempt's ID, made (and stored) if there is none yet. */
export function checkoutRequestId(storage: () => StorageLike | null = defaultStorage, make: () => string = () => crypto.randomUUID()): string {
  try {
    const stored = storage()?.getItem(REQUEST_ID_KEY);
    if (stored && UUID.test(stored)) return stored;
  } catch {
    // fall through to memory
  }
  if (memoryId) return memoryId;
  const id = make();
  memoryId = id;
  try {
    storage()?.setItem(REQUEST_ID_KEY, id);
  } catch {
    // memory only
  }
  return id;
}

/** After a successful order: the next checkout is a new attempt. */
export function resetCheckoutRequestId(storage: () => StorageLike | null = defaultStorage): void {
  memoryId = null;
  try {
    storage()?.removeItem(REQUEST_ID_KEY);
  } catch {
    // nothing stored
  }
}
