"use client";
/** The sticky "View order (n) ₱total" bar, from the device cart. Nothing while the cart is empty. */
import { itemCount, previewTotal } from "@/lib/cart/cart";
import { useCart } from "./cart-context";
import { CartBar } from "./cart-bar";

export function CartBarLive() {
  const [cart] = useCart();
  if (cart.lines.length === 0) return null;
  return <CartBar count={itemCount(cart)} total={previewTotal(cart.lines)} />;
}
