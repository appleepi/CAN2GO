/**
 * Component tests for checkout, the order page, My orders and the pinned
 * ticket (FR-02, FR-03, US-02, US-03; §5.3, §5.4), rendered to HTML with
 * react-dom/server. Browser behaviour (placing, cancelling) is covered by the
 * DB tests and Playwright.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CustomerDetailView } from "@/components/staff/customer-detail";
import { FIXTURE_CUSTOMER_DETAIL } from "@/lib/fixtures/accounts";
import { FIXTURE_CART_LINES, FIXTURE_DISHES, FIXTURE_MENU } from "@/lib/fixtures/menu";
import { FIXTURE_ACTIVE_ORDERS, FIXTURE_CANTEEN, FIXTURE_CUSTOMER_ORDERS, FIXTURE_MY_ORDERS, fixtureOrder } from "@/lib/fixtures/orders";
import { ORDER_STATUSES } from "@/lib/orders/status";
import { CheckoutForm, orderingClosedMessage } from "./checkout-view";
import { MyOrdersView } from "./my-orders-view";
import { OrderView } from "./order-view";
import { PinnedOrders } from "./pinned-orders";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
const noop = async () => ({ ok: false as const, key: "X", message: "x" });
const noCancel = async () => ({ ok: false as const, message: "x" });
const refuse = async () => ({ ok: false as const, message: "test" });

function checkout(props: Partial<Parameters<typeof CheckoutForm>[0]> = {}) {
  return renderToStaticMarkup(
    <CheckoutForm
      dishes={FIXTURE_DISHES}
      status={FIXTURE_MENU.status}
      info={FIXTURE_MENU.info}
      placeOrder={noop}
      cart={{ lines: FIXTURE_CART_LINES.slice(0, 3) }}
      setCart={() => undefined}
      {...props}
    />,
  );
}

describe("checkout (§5.3)", () => {
  it("shows the lines, ASAP by default, Pay at the counter, the total and an enabled Place order", () => {
    const html = checkout();
    const t = text(html);
    expect(t).toContain("Chicken adobo with rice");
    expect(t).toContain("As soon as possible");
    expect(html).toMatch(/value="asap"[^>]*checked|checked[^>]*value="asap"/);
    expect(t).toContain("Pay at the counter");
    expect(t).not.toContain("Charge to my account");
    expect(t).toContain("₱110.00");
    expect(html).toMatch(/<button[^>]*data-testid="place-order"[^>]*>/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*data-testid="place-order"/);
    expect(html).not.toContain('id="pickup-slot"');
  });

  it("offers 15-minute slots later today, from now + 15 min to 15 min before closing", () => {
    const html = checkout({ initialPickup: "later" });
    expect(html).toContain('id="pickup-slot"');
    const options = [...html.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)<\/option>/g)].map((m) => m[2]);
    expect(options[0]).toBe("11:45 AM");
    expect(options.at(-1)).toBe("4:45 PM");
    expect(text(html)).toContain("From 11:45 AM to 4:45 PM");
  });

  it("blocks Place order while a dish is sold out", () => {
    const html = checkout({ cart: { lines: FIXTURE_CART_LINES } }); // includes the sold-out caldereta
    expect(text(html)).toContain("Remove the dishes that aren't available to place the order.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="place-order"/);
  });

  it("shows the sold-out message after a failed attempt", () => {
    const html = checkout({ initialMessage: "Leche flan just sold out. We took it out of your order." });
    expect(text(html)).toContain("Leche flan just sold out. We took it out of your order.");
  });

  it("says why ordering is off when the canteen is closed or paused, and blocks Place order", () => {
    const closed = { state: "closed" as const, now: "2026-12-05T10:00:00Z", opensAt: "2026-12-06T23:00:00Z" };
    const html = checkout({ status: closed });
    expect(text(html)).toContain("The canteen is closed. Online ordering opens Monday at 7:00 AM.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="place-order"/);
    expect(orderingClosedMessage({ state: "paused", now: closed.now, message: "Back at 12:30 PM." })).toBe(
      "Online ordering is paused: Back at 12:30 PM.",
    );
    expect(orderingClosedMessage(FIXTURE_MENU.status)).toBeNull();
  });

  it("says the order is empty when the cart is", () => {
    expect(text(checkout({ cart: { lines: [] } }))).toContain("Your order is empty.");
  });
});

describe("order page in every status (§5.4)", () => {
  it.each(ORDER_STATUSES)("%s: the ticket, steps, dishes and total render", (status) => {
    const html = renderToStaticMarkup(
      <OrderView order={fixtureOrder(status)} canteen={FIXTURE_CANTEEN} cancelAction={noCancel} preview={{ mode: "live" }} />,
    );
    const t = text(html);
    expect(html).toContain(`data-status="${status}"`);
    expect(t).toContain("Order #047");
    expect(t).toContain("C2G-H4TW9P");
    expect(t).toContain("Chicken adobo with rice");
    expect(t).toContain("“More sauce, please”");
    expect(t).toContain("₱110.00");
    // Cancel only while Placed
    expect(html.includes('data-testid="cancel-order"')).toBe(status === "pending");
    // the live badge only while in progress
    expect(html.includes('data-testid="live-badge"')).toBe(status === "pending" || status === "processing" || status === "ready");
  });

  it("shows step times, and the reason instead of later steps when cancelled", () => {
    const ready = text(renderToStaticMarkup(<OrderView order={fixtureOrder("ready")} canteen={FIXTURE_CANTEEN} cancelAction={noCancel} preview={{ mode: "live" }} />));
    expect(ready).toMatch(/Placed 11:52 AM .*Preparing 11:58 AM .*Ready for pickup 12:09 PM .*Picked up \(not yet\)/);
    expect(ready).toContain("Ready for pickup. Show #047 at the counter.");
    const cancelled = text(
      renderToStaticMarkup(<OrderView order={fixtureOrder("cancelled")} canteen={FIXTURE_CANTEEN} cancelAction={noCancel} preview={{ mode: "live" }} />),
    );
    expect(cancelled).toContain("Cancelled");
    expect(cancelled).toContain("Reason: Sold out");
    expect(cancelled).not.toContain("Ready for pickup");
    expect(cancelled).toContain("Not paid (cancelled)");
  });

  it("shows Updating every 15 s when polling", () => {
    const html = renderToStaticMarkup(
      <OrderView order={fixtureOrder("processing")} canteen={FIXTURE_CANTEEN} cancelAction={noCancel} preview={{ mode: "polling" }} />,
    );
    expect(text(html)).toContain("Updating every 15 s");
  });

  it("says Unpaid for an order in progress (payments come in Phase 4)", () => {
    const t = text(renderToStaticMarkup(<OrderView order={fixtureOrder("pending")} canteen={FIXTURE_CANTEEN} cancelAction={noCancel} preview={{ mode: "live" }} />));
    expect(t).toContain("Unpaid. Pay at the counter when you pick up.");
    expect(t).toContain("Later today, 12:15 PM");
  });
});

describe("My orders and the pinned ticket (§5.4, §5.2)", () => {
  it("splits In progress (ticket cards) from Past (date, number, status, total)", () => {
    const html = renderToStaticMarkup(<MyOrdersView orders={FIXTURE_MY_ORDERS} />);
    expect(html.split('data-testid="order-card"').length - 1).toBe(2);
    const past = html.slice(html.indexOf('data-testid="past-orders"'));
    expect(text(past)).toContain("#031");
    expect(text(past)).toContain("Picked up");
    expect(text(past)).toContain("Cancelled");
    expect(text(past)).toContain("₱85.00");
  });

  it("links each card to its order page", () => {
    const html = renderToStaticMarkup(<PinnedOrders orders={FIXTURE_ACTIVE_ORDERS} />);
    expect(html).toContain('href="/orders/C2G-7KQ2MD"');
    expect(html).toContain('href="/orders/C2G-H4TW9P"');
    expect(text(html)).toContain("Show #047 at the counter");
    expect(renderToStaticMarkup(<PinnedOrders orders={[]} />)).toBe("");
  });

  it("shows an empty state with no orders", () => {
    expect(text(renderToStaticMarkup(<MyOrdersView orders={[]} />))).toContain("You haven't ordered yet.");
  });
});

describe("staff customer page lists the customer's orders (§5.1)", () => {
  const view = (orders: typeof FIXTURE_CUSTOMER_ORDERS | null) =>
    text(renderToStaticMarkup(<CustomerDetailView
          customer={FIXTURE_CUSTOMER_DETAIL}
          orders={orders}
          saveNoteAction={async () => ({ status: "idle" })}
          credit={null}
          isAdmin={false}
          creditActions={{ setAccount: refuse, adjust: refuse, anonymize: refuse }}
        />));

  it("with date, pickup number, status and total", () => {
    const t = view(FIXTURE_CUSTOMER_ORDERS);
    expect(t).toContain("#048");
    expect(t).toContain("C2G-WB6Y2K");
    expect(t).toContain("₱50.00");
    expect(t).not.toContain("Orders appear here once ordering is built");
  });

  it("says when there are none, or when they didn't load", () => {
    expect(view([])).toContain("No orders yet.");
    expect(view(null)).toContain("The orders didn't load.");
  });
});
