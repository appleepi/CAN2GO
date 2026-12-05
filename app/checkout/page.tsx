/**
 * /checkout (§5.3, §6; FR-02, US-02). Sign-in is required: signed-out visitors
 * are sent to /login and come back here. The cart is on the device; the menu,
 * the canteen status and the settings come from the server so the page can
 * re-check every line and offer the right pickup times. place_order() checks
 * everything again.
 */
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckoutView } from "@/components/order/checkout-view";
import { BackendNote } from "@/components/shell/backend-note";
import { CustomerPage } from "@/components/shell/customer-page";
import { StatusLine } from "@/components/shell/status-line";
import { placeOrderAction } from "@/lib/actions/orders";
import { SIGN_IN_FOR_CHECKOUT } from "@/lib/cart/paths";
import { loadMyCredit } from "@/lib/data/credit";
import { loadMenu } from "@/lib/data/menu";
import { getViewer } from "@/lib/data/viewer";
import { statusLineFor } from "@/lib/menu/status";
import { DEMO_LIMITS, DEMO_ORDERING } from "@/lib/menu/types";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

export default async function CheckoutPage() {
  const viewer = await getViewer();
  if (!viewer) redirect(SIGN_IN_FOR_CHECKOUT);
  const [menu, credit] = await Promise.all([loadMenu(), loadMyCredit()]);

  return (
    <CustomerPage statusLine={menu.ok ? <StatusLine status={statusLineFor(menu.data.status)} /> : null}>
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
        <h1 className="font-display text-3xl font-extrabold">Checkout</h1>
        <CheckoutView
          dishes={menu.ok ? menu.data.dishes : null}
          status={menu.ok ? menu.data.status : null}
          info={menu.ok ? menu.data.info : { limits: DEMO_LIMITS, ordering: DEMO_ORDERING }}
          placeOrder={placeOrderAction}
          credit={credit.ok ? (credit.data?.summary ?? null) : null}
        />
        {!menu.ok && menu.reason === "not_configured" && <BackendNote />}
      </div>
    </CustomerPage>
  );
}
