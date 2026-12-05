"use client";
/**
 * The device cart for Client Components: `useCart()` returns the cart and a
 * setter. Pages need no provider (the device store is the default); /dev/ui
 * wraps a screen in <MemoryCartProvider lines={fixture}> instead.
 *
 * On the server, and in the first render in the browser, the cart is empty
 * (getServerSnapshot), so the HTML always matches; the stored cart appears
 * right after hydration.
 */
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { EMPTY_CART, type Cart, type CartLine } from "@/lib/cart/cart";
import { createDeviceStore, createMemoryStore, type CartStore } from "@/lib/cart/store";

const deviceStore = createDeviceStore();
const CartContext = createContext<CartStore>(deviceStore);

export function CartProvider({ store, children }: { store: CartStore; children: ReactNode }) {
  return <CartContext.Provider value={store}>{children}</CartContext.Provider>;
}

/** A cart in memory only, starting with these lines (/dev/ui fixtures). */
export function MemoryCartProvider({ lines, children }: { lines: CartLine[]; children: ReactNode }) {
  const [store] = useState(() => createMemoryStore({ lines }));
  return <CartProvider store={store}>{children}</CartProvider>;
}

const serverSnapshot = () => EMPTY_CART;

export function useCart(): [Cart, (cart: Cart) => void] {
  const store = useContext(CartContext);
  const cart = useSyncExternalStore(store.subscribe, store.get, serverSnapshot);
  return [cart, store.set];
}
