/**
 * Component tests for the order board, the hand-over and cancel dialogs, the
 * staff order pages and the customer's notifications (FR-04, US-04, FR-03 +
 * BR-6; §5.5, §5.6, §5.7), rendered to HTML with react-dom/server from the
 * /dev/ui fixtures. Behaviour in the browser is covered by the DB tests (what
 * the actions do) and the Playwright screenshots.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NotificationsView } from "@/components/notifications/notifications-view";
import { NotificationToasts } from "@/components/notifications/notification-toasts";
import { OrderView } from "@/components/order/order-view";
import { CustomerShell } from "@/components/shell/customer-shell";
import { CancelDialog } from "@/components/staff/orders/cancel-dialog";
import { OrderDetailView } from "@/components/staff/orders/order-detail";
import { OrdersList } from "@/components/staff/orders/orders-list";
import { PaymentDialog } from "@/components/staff/orders/payment-dialog";
import {
  FIXTURE_BOARD_DAY,
  FIXTURE_BOARD_NOW,
  FIXTURE_BOARD_ORDERS,
  FIXTURE_NEW_ORDER_ID,
  FIXTURE_NOTIFICATIONS,
  FIXTURE_ORDER_DETAIL,
  FIXTURE_ORDER_DETAIL_DONE,
  FIXTURE_ORDER_SEARCH,
  FIXTURE_READY_TOAST,
  fixtureBoardOrder,
} from "@/lib/fixtures/board";
import { FIXTURE_STAFF_DISHES } from "@/lib/fixtures/menu";
import { FIXTURE_CANTEEN, fixtureOrder } from "@/lib/fixtures/orders";
import { OrderBoard } from "./order-board";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
// the customer shell's Sign out posts to a Server Action (server-only code)
vi.mock("@/lib/actions/auth", () => ({ signOutAction: async () => undefined }));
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
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/\s+/g, " ");
const none = async () => ({ ok: false as const, message: "x" });
const ACTIONS = { setStatus: none, cancel: none, handOver: none, recordPayment: none };
const formAction = async () => ({ status: "idle" as const });

function board(preview: Parameters<typeof OrderBoard>[0]["preview"] = {}) {
  return renderToStaticMarkup(
    <OrderBoard
      initialOrders={FIXTURE_BOARD_ORDERS}
      day={FIXTURE_BOARD_DAY}
      now={FIXTURE_BOARD_NOW}
      status={{ state: "open", now: FIXTURE_BOARD_NOW, closesAt: "2026-11-30T09:00:00Z" }}
      dishes={FIXTURE_STAFF_DISHES}
      actions={ACTIONS}
      pauseAction={formAction}
      availabilityAction={formAction}
      preview={{ mode: "live", ...preview }}
    />,
  );
}

/** The cards inside one column's markup, as pickup numbers. */
function columnNumbers(html: string, column: string): string[] {
  const start = html.indexOf(`data-testid="column-${column}"`);
  const end = html.indexOf("</section>", start);
  return [...html.slice(start, end).matchAll(/Pickup number <\/span>(\d{3})/g)].map((m) => m[1]);
}

describe("the order board (§5.5)", () => {
  it("puts each order in its column, sorted by pickup time, with Done today below", () => {
    const html = board();
    expect(columnNumbers(html, "new")).toEqual(["048", "049"]);
    expect(columnNumbers(html, "preparing")).toEqual(["046", "047"]);
    expect(columnNumbers(html, "ready")).toEqual(["045"]);
    const done = html.slice(html.indexOf('data-testid="done-today"'));
    expect(text(done)).toContain("Done today (4)");
    expect([...done.matchAll(/Pickup number <\/span>(\d{3})/g)].map((m) => m[1])).toEqual(["044", "043", "042", "041"]);
  });

  it("shows tabs with counts for phones (one column at a time) and columns from md up", () => {
    const html = board({ tab: "ready" });
    expect(text(html)).toContain("New (2)");
    expect(text(html)).toContain("Preparing (2)");
    expect(text(html)).toContain("Ready (1)");
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*aria-controls="column-ready"|aria-selected="true"[^>]*aria-controls="column-ready"/);
    // the other columns are hidden on phones only
    const classOf = (id: string) => (new RegExp(`id="${id}"[^>]*class="([^"]*)"`).exec(html)?.[1] ?? "").split(" ");
    expect(classOf("column-new")).toEqual(expect.arrayContaining(["hidden", "md:block"]));
    expect(classOf("column-ready")).toEqual(expect.arrayContaining(["block", "md:block"]));
    expect(classOf("column-ready")).not.toContain("hidden");
  });

  it("each card leads with the number and has the customer's short name, dishes, pickup time, age, total and payment", () => {
    const t = text(board());
    expect(t).toContain("Ben T."); // never the full name on the board
    expect(t).not.toContain("Ben Tan");
    expect(t).toContain("1 × Chicken adobo with rice");
    expect(t).toContain("“More sauce, please”");
    expect(t).toContain("For two people, please pack separately.");
    expect(t).toContain("12:45 PM"); // #047 later today
    expect(t).toContain("ASAP");
    expect(t).toContain("Placed 22 min ago");
    expect(t).toContain("₱110.00");
    expect(t).toContain("Paid (cash)");
    expect(t).toContain("Unpaid");
  });

  it("has one primary button per live card and More actions with Cancel order and Details", () => {
    const html = board();
    const t = text(html);
    expect((t.match(/Start preparing/g) ?? []).length).toBe(2);
    expect((t.match(/Mark ready/g) ?? []).length).toBe(2);
    expect((t.match(/Hand over/g) ?? []).length).toBe(1);
    expect(html).toContain('aria-label="More actions for #045"');
    expect(html).toContain('href="/staff/orders/C2G-H4TW9P"');
    expect(t).toContain("Cancel order");
  });

  it("highlights the order that just arrived, and has the chime, pause and sold-out controls", () => {
    const html = board({ highlightIds: [FIXTURE_NEW_ORDER_ID] });
    expect((html.match(/data-highlight="true"/g) ?? []).length).toBe(1);
    expect(html).toMatch(/aria-label="Order #049, Gina R\."[^>]*data-highlight="true"|data-highlight="true"[^>]*aria-label="Order #049, Gina R\."/);
    expect(html).toContain('data-testid="chime-switch"');
    expect(html).toMatch(/data-testid="chime-switch"[^>]*aria-checked="false"|aria-checked="false"[^>]*data-testid="chime-switch"/);
    expect(html).toMatch(/aria-checked="true" data-testid="pause-switch"/);
    expect(text(html)).toContain("Online ordering Ordering on"); // the short word is for phones
    expect(text(html)).toContain("Sold out");
    expect(text(html)).toContain("Live");
  });

  it("says so while online ordering is paused", () => {
    const html = renderToStaticMarkup(
      <OrderBoard
        initialOrders={[]}
        day={FIXTURE_BOARD_DAY}
        now={FIXTURE_BOARD_NOW}
        status={{ state: "paused", now: FIXTURE_BOARD_NOW, message: "Back at 12:30 PM." }}
        dishes={[]}
        actions={ACTIONS}
        pauseAction={formAction}
        availabilityAction={formAction}
        preview={{}}
      />,
    );
    expect(text(html)).toContain("Online ordering is paused: “Back at 12:30 PM.”");
    expect(text(html)).toContain("No new orders.");
    expect(text(html)).toContain("Nothing picked up or cancelled yet today.");
  });
});

describe("the hand-over and cancel dialogs (§5.5, §5.7)", () => {
  const ben = fixtureBoardOrder(45);

  it("cash: the total, the amount received and the change (₱200 for ₱110 -> ₱90.00)", () => {
    const html = renderToStaticMarkup(
      <PaymentDialog order={ben} mode="hand-over" onSubmit={none} onClose={() => undefined} initial={{ method: "cash", cashReceived: "200" }} />,
    );
    const t = text(html);
    expect(t).toContain("Hand over #045");
    expect(t).toContain("₱110.00");
    expect(t).toContain("Amount received");
    expect(t).toContain("Change: ₱90.00");
    expect(t).toContain("Record payment and hand over");
    expect(t).not.toContain("Reference number");
  });

  it("GCash: a reference number instead; too little cash says how much is missing", () => {
    const gcash = text(renderToStaticMarkup(<PaymentDialog order={ben} mode="record" onSubmit={none} onClose={() => undefined} initial={{ method: "gcash" }} />));
    expect(gcash).toContain("Reference number");
    expect(gcash).toContain("From the customer's GCash receipt.");
    expect(gcash).not.toContain("Amount received");
    const short = text(renderToStaticMarkup(<PaymentDialog order={ben} mode="hand-over" onSubmit={none} onClose={() => undefined} initial={{ cashReceived: "100" }} />));
    expect(short).toContain("₱10.00 short of the total");
  });

  it("cancel: the five reasons; a paid order can't be cancelled", () => {
    const t = text(renderToStaticMarkup(<CancelDialog order={fixtureBoardOrder(48)} onSubmit={none} onClose={() => undefined} />));
    for (const reason of ["Customer asked", "Sold out", "Not picked up", "Canteen closing", "Other"]) expect(t).toContain(reason);
    expect(t).toContain("Counted servings go back on the menu.");
    const paid = text(renderToStaticMarkup(<CancelDialog order={fixtureBoardOrder(47)} onSubmit={none} onClose={() => undefined} />));
    expect(paid).toContain("This order is paid, so it can't be cancelled.");
    expect(paid).not.toContain("Customer asked");
  });
});

describe("staff order pages", () => {
  it("/staff/orders lists orders with links, status and payment", () => {
    const html = renderToStaticMarkup(<OrdersList orders={FIXTURE_ORDER_SEARCH} hasFilters />);
    expect(html).toContain('href="/staff/orders/C2G-WB6Y2K"');
    expect(text(html)).toContain("Jun Dela Cruz");
    expect(text(html)).toContain("Paid (GCash)");
    expect(text(renderToStaticMarkup(<OrdersList orders={[]} hasFilters />))).toContain("No orders match.");
  });

  it("/staff/orders/[code] shows who did each step and the payment entries", () => {
    const t = text(renderToStaticMarkup(<OrderDetailView order={FIXTURE_ORDER_DETAIL_DONE} actions={ACTIONS} />));
    expect(t).toContain("Order #041");
    expect(t).toContain("Preparing by Kent Cruz");
    expect(t).toContain("Picked up by Rosa Lim");
    expect(t).toContain("Received ₱200.00, change ₱90.00");
    expect(t).not.toContain("Hand over"); // finished: no actions
    const live = text(renderToStaticMarkup(<OrderDetailView order={FIXTURE_ORDER_DETAIL} actions={ACTIONS} />));
    expect(live).toContain("Mark ready");
    expect(live).toContain("Cancel order");
    expect(live).not.toContain("Record payment"); // already paid
  });
});

describe("customer notifications (§5.6)", () => {
  it("the bell shows the unread count in the header", () => {
    const html = renderToStaticMarkup(
      <CustomerShell viewer={{ firstName: "Ana", unread: 2 }}>
        <p>page</p>
      </CustomerShell>,
    );
    expect(html).toContain('aria-label="Notifications, 2 unread"');
    expect(html).toMatch(/data-testid="bell-count"[^>]*>2</);
    const signedOut = renderToStaticMarkup(
      <CustomerShell viewer={null}>
        <p>page</p>
      </CustomerShell>,
    );
    expect(signedOut).not.toContain('data-testid="bell"');
  });

  it("/notifications lists them with the unread marked and Mark all as read", () => {
    const html = renderToStaticMarkup(<NotificationsView notifications={FIXTURE_NOTIFICATIONS} markAllRead={none} now={FIXTURE_BOARD_NOW} />);
    const t = text(html);
    expect(t).toContain("2 unread");
    expect(t).toContain("Mark all as read");
    expect(t).toContain("#047 is ready (unread)");
    expect((html.match(/data-unread="true"/g) ?? []).length).toBe(2);
    expect(html).toContain('href="/orders/C2G-H4TW9P"');
    expect(text(renderToStaticMarkup(<NotificationsView notifications={[]} markAllRead={none} now={FIXTURE_BOARD_NOW} />))).toContain("No notifications yet.");
  });

  it("the Ready pop-up links to the order", () => {
    const html = renderToStaticMarkup(<NotificationToasts toasts={[FIXTURE_READY_TOAST]} onDismiss={() => undefined} autoDismiss={false} />);
    expect(text(html)).toContain("#047 is ready Show #047 at the pickup counter. View order");
    expect(html).toContain('data-kind="order_ready"');
  });

  it("the order page shows the payment status and, in preview, the notification prompt", () => {
    const paid = text(renderToStaticMarkup(<OrderView order={fixtureOrder("completed")} canteen={FIXTURE_CANTEEN} cancelAction={none} preview={{ mode: "live" }} />));
    expect(paid).toContain("Paid in cash.");
    const pending = text(
      renderToStaticMarkup(<OrderView order={fixtureOrder("pending")} canteen={FIXTURE_CANTEEN} cancelAction={none} preview={{ mode: "live", prompt: true }} />),
    );
    expect(pending).toContain("Get a notification when your order is ready?");
    expect(pending).toContain("Allow");
    expect(pending).toContain("Not now");
    // never on the server without preview: the browser decides
    const real = text(renderToStaticMarkup(<OrderView order={fixtureOrder("pending")} canteen={FIXTURE_CANTEEN} cancelAction={none} preview={{ mode: "live" }} />));
    expect(real).not.toContain("Get a notification");
  });
});
