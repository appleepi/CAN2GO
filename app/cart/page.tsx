/**
 * /cart (§5.3, §6): the order on this device, re-checked against today's menu.
 * Works signed out; checking out asks the customer to sign in first.
 */
import type { Metadata } from "next";
import { CartView } from "@/components/order/cart-view";
import { CustomerPage } from "@/components/shell/customer-page";
import { StatusLine } from "@/components/shell/status-line";
import { loadMenu } from "@/lib/data/menu";
import { getViewer } from "@/lib/data/viewer";
import { statusLineFor } from "@/lib/menu/status";
import { DEMO_LIMITS } from "@/lib/menu/types";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };

export default async function CartPage() {
  const [menu, viewer] = await Promise.all([loadMenu(), getViewer()]);

  return (
    <CustomerPage statusLine={menu.ok ? <StatusLine status={statusLineFor(menu.data.status)} /> : null}>
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
        <h1 className="font-display text-3xl font-extrabold">Your order</h1>
        <CartView
          dishes={menu.ok ? menu.data.dishes : null}
          limits={menu.ok ? menu.data.info.limits : DEMO_LIMITS}
          signedIn={viewer !== null}
        />
      </div>
    </CustomerPage>
  );
}
