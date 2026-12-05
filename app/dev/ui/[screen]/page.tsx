/**
 * /dev/ui/<screen>: whole signed-in pages rendered with FIXTURE data, for the
 * screenshots there is no backend for (BUILD_ENV §4). Development only; 404 in
 * production, like /dev/ui.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AccountView } from "@/components/auth/account-view";
import { NotificationsView } from "@/components/notifications/notifications-view";
import { OrderBoard } from "@/components/staff/board/order-board";
import { OrderDetailView } from "@/components/staff/orders/order-detail";
import type { OpenDialog } from "@/components/staff/orders/order-actions";
import { OrdersFilter, OrdersList } from "@/components/staff/orders/orders-list";
import { MenuHero } from "@/components/menu/menu-hero";
import { MenuBoard } from "@/components/menu/menu-board";
import { CartBarLive } from "@/components/order/cart-bar-live";
import { MemoryCartProvider } from "@/components/order/cart-context";
import { CartView } from "@/components/order/cart-view";
import { CheckoutView } from "@/components/order/checkout-view";
import { MyOrdersView } from "@/components/order/my-orders-view";
import { OrderView } from "@/components/order/order-view";
import { PinnedOrders } from "@/components/order/pinned-orders";
import { StatusLine } from "@/components/shell/status-line";
import { CategoriesEditor } from "@/components/staff/categories-editor";
import { DishForm } from "@/components/staff/dish-form";
import { MenuPanel } from "@/components/staff/menu-panel";
import { SettingsForms } from "@/components/staff/settings-form";
import { ForbiddenView } from "@/components/auth/forbidden-view";
import { CustomerShell } from "@/components/shell/customer-shell";
import { StaffShell } from "@/components/shell/staff-shell";
import { CustomerDetailView } from "@/components/staff/customer-detail";
import { CustomersList } from "@/components/staff/customers-list";
import { SearchForm } from "@/components/staff/search-form";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { UsersList } from "@/components/staff/users-list";
import { ActivityView } from "@/components/staff/admin/activity-view";
import { DemoDataView } from "@/components/staff/admin/demo-data-view";
import {
  FIXTURE_ACTIVITY,
  FIXTURE_ACTIVITY_FILTER,
  FIXTURE_ACTIVITY_TOTAL,
  FIXTURE_DEMO_COUNTS,
  FIXTURE_DEMO_COUNTS_EMPTY,
} from "@/lib/fixtures/admin";
import {
  FIXTURE_ACCOUNT,
  FIXTURE_ADMIN_ID,
  FIXTURE_CUSTOMER_DETAIL,
  FIXTURE_CUSTOMERS,
  FIXTURE_USERS,
} from "@/lib/fixtures/accounts";
import {
  FIXTURE_CART_LINES,
  FIXTURE_CATEGORIES,
  FIXTURE_DISH_EDIT,
  FIXTURE_DISHES,
  FIXTURE_MENU,
  FIXTURE_SETTINGS,
  FIXTURE_STAFF_CATEGORIES,
  FIXTURE_STAFF_DISHES,
  fixtureDish,
  fixtureMenuList,
} from "@/lib/fixtures/menu";
import { FIXTURE_ACTIVE_ORDERS, FIXTURE_CANTEEN, FIXTURE_CUSTOMER_ORDERS, FIXTURE_MY_ORDERS, fixtureOrder } from "@/lib/fixtures/orders";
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
import {
  previewAction,
  previewCancelOrder,
  previewCustomerCredit,
  previewFindCustomers,
  previewHandOverCredit,
  previewMarkAllRead,
  previewPlaceOrder,
  previewStaffAction,
} from "@/lib/fixtures/preview-actions";
import {
  FIXTURE_CREDIT,
  FIXTURE_CREDIT_UNPAID,
  FIXTURE_CREDIT_SHORT,
  FIXTURE_CREDIT_SUMMARY,
  FIXTURE_FOUND_CUSTOMER,
  FIXTURE_HANDOVER_CREDIT,
  FIXTURE_LEDGER,
  FIXTURE_LEDGER_TOTALS,
  FIXTURE_MY_CREDIT_HISTORY,
  FIXTURE_UNPAID_ORDERS,
  FIXTURE_ORDER_VOIDED,
  FIXTURE_RECEIPT_CASH,
  FIXTURE_RECEIPT_GCASH,
} from "@/lib/fixtures/credit";
import { PaymentsView } from "@/components/staff/payments/payments-view";
import { DashboardTiles } from "@/components/staff/board/dashboard-tiles";
import { ReportFrame } from "@/components/staff/reports/report-frame";
import { ReportBody } from "@/components/staff/reports/report-views";
import {
  FIXTURE_DASHBOARD,
  FIXTURE_EMPTY_REPORTS,
  FIXTURE_REPORT_NOW,
  FIXTURE_REPORT_RANGE,
  FIXTURE_REPORT_TODAY,
  FIXTURE_REPORTS,
} from "@/lib/fixtures/reports";
import { RANGE_PROBLEM_TEXT } from "@/lib/reports/range";
import { REPORTS, REPORT_TYPES, type ReportType } from "@/lib/reports/types";
import { ReceiptScreen } from "@/components/staff/receipt/receipt-screen";
import type { StaffOrder } from "@/lib/orders/types";
import type { BoardColumn } from "@/lib/orders/board";
import type { LiveMode } from "@/lib/orders/live-connection";
import type { OrderStatus } from "@/lib/orders/status";
import type { CartLine } from "@/lib/cart/cart";
import { statusLineFor } from "@/lib/menu/status";
import type { CanteenStatus } from "@/lib/menu/types";

export const metadata: Metadata = { title: "Screen (dev)", robots: { index: false, follow: false } };

/** Signed in as Ana: the bell shows (no unread here; see customer-bell). */
const ANA = { firstName: "Ana", unread: 0 };

const STAFF_ACTIONS = {
  setStatus: previewStaffAction,
  cancel: previewStaffAction,
  handOver: previewStaffAction,
  recordPayment: previewStaffAction,
  loadCredit: previewHandOverCredit,
};

const CREDIT_ACTIONS = { setAccount: previewStaffAction, adjust: previewStaffAction, anonymize: previewStaffAction };

const PAYMENTS_ACTIONS = {
  findCustomers: previewFindCustomers,
  customerCredit: previewCustomerCredit,
  recordCreditPayment: previewStaffAction,
  voidPayment: previewStaffAction,
};

/** #045 (Ben Tan) chose Charge to my account. */
const CREDIT_BOARD_ORDERS: StaffOrder[] = FIXTURE_BOARD_ORDERS.map((o) => (o.pickupNo === 45 ? { ...o, paymentPreference: "credit" } : o));

/** /staff/payments on Monday 30 Nov, with fixtures. */
function PaymentsScreen({ preview }: { preview?: Parameters<typeof PaymentsView>[0]["preview"] }) {
  return (
    <StaffShell role="staff" userName="Kent Cruz" current="payments">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <StaffPageHeader
          title="Payments"
          intro="Everything recorded on one day: order payments, charges to accounts and credit payments. Void a mistake with a reason."
        />
        <div className="mt-6">
          <PaymentsView
            day={FIXTURE_BOARD_DAY}
            today={FIXTURE_BOARD_DAY}
            entries={FIXTURE_LEDGER}
            totals={FIXTURE_LEDGER_TOTALS}
            actions={PAYMENTS_ACTIONS}
            basePath="/dev/ui/staff-payments"
            preview={preview}
          />
        </div>
      </div>
    </StaffShell>
  );
}

/** /staff as app/staff/page.tsx renders it: the board with fixtures, no Realtime or polling. */
function BoardScreen({
  tab = "new",
  doneOpen = false,
  dialog,
  soldOutOpen,
  pauseOpen,
  orders = FIXTURE_BOARD_ORDERS,
  tilesOpen = false,
}: {
  orders?: StaffOrder[];
  /** phones: the dashboard's "More figures" opened */
  tilesOpen?: boolean;
  tab?: Exclude<BoardColumn, "done">;
  doneOpen?: boolean;
  dialog?: { orderId: string } & OpenDialog;
  soldOutOpen?: boolean;
  pauseOpen?: boolean;
}) {
  return (
    <StaffShell role="staff" userName="Kent Cruz" current="home">
      <OrderBoard
        initialOrders={orders}
        day={FIXTURE_BOARD_DAY}
        now={FIXTURE_BOARD_NOW}
        status={{ state: "open", now: FIXTURE_BOARD_NOW, closesAt: "2026-11-30T09:00:00Z" }}
        dishes={FIXTURE_STAFF_DISHES}
        actions={STAFF_ACTIONS}
        pauseAction={previewAction}
        availabilityAction={previewAction}
        dashboard={<DashboardTiles data={FIXTURE_DASHBOARD} initialOpen={tilesOpen} />}
        preview={{ tab, highlightIds: [FIXTURE_NEW_ORDER_ID], doneOpen, dialog, soldOutOpen, pauseOpen, mode: "live" }}
      />
    </StaffShell>
  );
}

/** /staff/reports/[type] as the page renders it, with fixtures (a week, Mon 30 Nov - Sat 5 Dec). */
function ReportScreen({ type, empty = false, problem = false }: { type: ReportType; empty?: boolean; problem?: boolean }) {
  const meta = REPORTS[type];
  const range = problem ? { from: "2026-12-05", to: "2026-11-30" } : FIXTURE_REPORT_RANGE;
  return (
    <StaffShell role="staff" userName="Kent Cruz" current="reports">
      <ReportFrame
        meta={meta}
        range={meta.ranged ? range : null}
        today={FIXTURE_REPORT_TODAY}
        now={FIXTURE_REPORT_NOW}
        canteenName="BBC Cafeteria – CSU Main"
        pathFor={(t) => `/dev/ui/staff-report-${t}`}
        csvHref={problem ? null : `/api/reports/${type}.csv`}
        problem={problem ? RANGE_PROBLEM_TEXT.INVALID_RANGE : null}
      >
        {!problem && <ReportBody report={(empty ? FIXTURE_EMPTY_REPORTS : FIXTURE_REPORTS)[type]} />}
      </ReportFrame>
    </StaffShell>
  );
}

const REPORT_SCREENS: Record<string, () => ReactNode> = Object.fromEntries(
  REPORT_TYPES.flatMap((t) => [
    [`staff-report-${t}`, () => <ReportScreen type={t} />],
    [`staff-report-${t}-empty`, () => <ReportScreen type={t} empty />],
  ]),
);

/** The menu page as app/page.tsx renders it, with fixtures instead of menu_list(). */
function MenuScreen({
  search = "",
  category = "",
  status = FIXTURE_MENU.status,
  lines = FIXTURE_CART_LINES.slice(0, 3),
  openDish = null,
  emptyCategory = false,
  pinned = false,
  unread = 0,
}: {
  search?: string;
  category?: string;
  status?: CanteenStatus;
  lines?: CartLine[];
  openDish?: string | null;
  emptyCategory?: boolean;
  /** signed in as Ana, with her orders in progress pinned on top */
  pinned?: boolean;
  /** signed in: Ana's unread notifications on the bell */
  unread?: number;
}) {
  // "An empty category": every dessert hidden for the day
  const dishes = emptyCategory ? [] : fixtureMenuList(search, category);
  return (
    <MemoryCartProvider lines={lines}>
      <CustomerShell
        viewer={pinned ? { ...ANA, unread } : null}
        statusLine={<StatusLine status={statusLineFor(status)} />}
        bottomBar={<CartBarLive />}
        hero={<MenuHero>{pinned && <PinnedOrders orders={FIXTURE_ACTIVE_ORDERS} />}</MenuHero>}
      >
        <div className="mx-auto max-w-3xl px-4 pb-12">
          <MenuBoard
            categories={FIXTURE_CATEGORIES}
            dishes={dishes}
            limits={FIXTURE_MENU.info.limits}
            search={search}
            category={category}
            basePath="/dev/ui/menu"
            live={false}
            initialDishId={openDish ? fixtureDish(openDish).id : null}
          />
        </div>
      </CustomerShell>
    </MemoryCartProvider>
  );
}

function StaffMenuScreen({ role }: { role: "staff" | "admin" }) {
  return (
    <StaffShell role={role} userName={role === "admin" ? "Demo Owner" : "Kent Cruz"} current="menu">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title="Menu" intro="Switch a dish to sold out, or set how many servings are left today. Open menus update within 30 seconds." />
        <div className="mt-6">
          <MenuPanel
            dishes={FIXTURE_STAFF_DISHES}
            categories={FIXTURE_STAFF_CATEGORIES}
            category=""
            isAdmin={role === "admin"}
            setAvailabilityAction={previewAction}
            basePath="/dev/ui/staff-menu"
          />
        </div>
      </div>
    </StaffShell>
  );
}

function AdminScreen({ title, intro, current = "menu", children }: { title: string; intro: string; current?: "menu" | "settings"; children: ReactNode }) {
  return (
    <StaffShell role="admin" userName="Demo Owner" current={current}>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title={title} intro={intro} />
        <div className="mt-6">{children}</div>
      </div>
    </StaffShell>
  );
}

/** /checkout as app/checkout/page.tsx renders it, with the §7 flow 1 cart. */
function CheckoutScreen({
  pickup = "asap",
  message,
  lines = FIXTURE_CART_LINES.slice(0, 3),
  status = FIXTURE_MENU.status,
  credit = null,
  payment = "counter",
}: {
  credit?: typeof FIXTURE_CREDIT_SUMMARY | null;
  payment?: "counter" | "credit";
  pickup?: "asap" | "later";
  message?: string;
  lines?: CartLine[];
  status?: CanteenStatus;
}) {
  return (
    <MemoryCartProvider lines={lines}>
      <CustomerShell viewer={ANA} statusLine={<StatusLine status={statusLineFor(status)} />}>
        <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
          <h1 className="font-display text-3xl font-extrabold">Checkout</h1>
          <CheckoutView
            dishes={FIXTURE_DISHES}
            status={status}
            info={FIXTURE_MENU.info}
            placeOrder={previewPlaceOrder}
            initialPickup={pickup}
            initialMessage={message}
            credit={credit}
            initialPayment={payment}
          />
        </div>
      </CustomerShell>
    </MemoryCartProvider>
  );
}

/** /orders/[code] in one status, without Realtime or polling. */
function OrderScreen({ status, mode = "live", prompt = false, toast = false }: { status: OrderStatus; mode?: LiveMode; prompt?: boolean; toast?: boolean }) {
  const viewer = toast ? { ...ANA, unread: 1, previewToasts: [FIXTURE_READY_TOAST] } : ANA;
  return (
    <CustomerShell viewer={viewer}>
      <OrderView order={fixtureOrder(status)} canteen={FIXTURE_CANTEEN} cancelAction={previewCancelOrder} preview={{ mode, prompt }} />
    </CustomerShell>
  );
}

const SCREENS: Record<string, () => ReactNode> = {
  ...REPORT_SCREENS,
  "staff-report-range-error": () => <ReportScreen type="sales" problem />,
  "staff-board-tiles-open": () => <BoardScreen tilesOpen />,
  menu: () => <MenuScreen />,
  "menu-sheet": () => <MenuScreen openDish="Chicken adobo with rice" />,
  "menu-sold-out-sheet": () => <MenuScreen openDish="Beef caldereta with rice" />,
  "menu-search": () => <MenuScreen search="rice" />,
  "menu-category": () => <MenuScreen category="desserts" />,
  "menu-empty-category": () => <MenuScreen category="desserts" emptyCategory />,
  "menu-closed": () => (
    <MenuScreen lines={[]} status={{ state: "closed", now: "2026-12-05T10:00:00Z", opensAt: "2026-12-06T23:00:00Z" }} />
  ),
  "menu-paused": () => (
    <MenuScreen status={{ state: "paused", now: "2026-11-30T04:00:00Z", message: "The kitchen is catching up. Back at 12:30 PM." }} />
  ),
  cart: () => (
    <MemoryCartProvider lines={FIXTURE_CART_LINES}>
      <CustomerShell viewer={null} statusLine={<StatusLine status={statusLineFor(FIXTURE_MENU.status)} />}>
        <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
          <h1 className="font-display text-3xl font-extrabold">Your order</h1>
          <CartView dishes={FIXTURE_DISHES} limits={FIXTURE_MENU.info.limits} signedIn={false} />
        </div>
      </CustomerShell>
    </MemoryCartProvider>
  ),
  "cart-empty": () => (
    <MemoryCartProvider lines={[]}>
      <CustomerShell viewer={null}>
        <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
          <h1 className="font-display text-3xl font-extrabold">Your order</h1>
          <CartView dishes={FIXTURE_DISHES} limits={FIXTURE_MENU.info.limits} signedIn={false} />
        </div>
      </CustomerShell>
    </MemoryCartProvider>
  ),
  checkout: () => <CheckoutScreen />,
  "checkout-later": () => <CheckoutScreen pickup="later" />,
  "checkout-sold-out": () => (
    <CheckoutScreen message="Beef caldereta with rice just sold out. We took it out of your order." lines={FIXTURE_CART_LINES.slice(0, 3)} />
  ),
  "checkout-credit": () => <CheckoutScreen credit={FIXTURE_CREDIT_SUMMARY} payment="credit" />,
  "checkout-credit-short": () => <CheckoutScreen credit={FIXTURE_CREDIT_SHORT} />,
  "checkout-closed": () => (
    <CheckoutScreen status={{ state: "closed", now: "2026-12-05T10:00:00Z", opensAt: "2026-12-06T23:00:00Z" }} />
  ),
  "order-pending": () => <OrderScreen status="pending" />,
  "order-processing": () => <OrderScreen status="processing" mode="polling" />,
  "order-ready": () => <OrderScreen status="ready" />,
  "order-completed": () => <OrderScreen status="completed" />,
  "order-cancelled": () => <OrderScreen status="cancelled" />,
  orders: () => (
    <CustomerShell viewer={ANA}>
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
        <h1 className="font-display text-3xl font-extrabold">My orders</h1>
        <MyOrdersView orders={FIXTURE_MY_ORDERS} />
      </div>
    </CustomerShell>
  ),
  "orders-empty": () => (
    <CustomerShell viewer={ANA}>
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
        <h1 className="font-display text-3xl font-extrabold">My orders</h1>
        <MyOrdersView orders={[]} />
      </div>
    </CustomerShell>
  ),
  "menu-pinned": () => <MenuScreen pinned lines={[]} />,
  "staff-board": () => <BoardScreen />,
  "staff-board-new": () => <BoardScreen tab="new" />,
  "staff-board-done": () => <BoardScreen tab="ready" doneOpen />,
  "staff-board-hand-over-cash": () => (
    <BoardScreen tab="ready" dialog={{ orderId: fixtureBoardOrder(45).id, dialog: "hand-over", method: "cash", cashReceived: "200" }} />
  ),
  "staff-board-hand-over-gcash": () => (
    <BoardScreen tab="ready" dialog={{ orderId: fixtureBoardOrder(45).id, dialog: "hand-over", method: "gcash", reference: "1009 234 567890" }} />
  ),
  "staff-board-hand-over-credit": () => (
    <BoardScreen
      tab="ready"
      orders={CREDIT_BOARD_ORDERS}
      dialog={{ orderId: fixtureBoardOrder(45).id, dialog: "hand-over", credit: FIXTURE_HANDOVER_CREDIT }}
    />
  ),
  "staff-payments": () => <PaymentsScreen />,
  "staff-payments-void": () => <PaymentsScreen preview={{ dialog: "void", entryId: FIXTURE_LEDGER[1].id, reason: "Counted twice" }} />,
  "staff-payments-record": () => (
    <PaymentsScreen
      preview={{ dialog: "credit-payment", customer: FIXTURE_FOUND_CUSTOMER, summary: FIXTURE_CREDIT_SUMMARY, amount: "95", method: "cash", cashReceived: "100" }}
    />
  ),
  "staff-payments-find": () => <PaymentsScreen preview={{ dialog: "credit-payment" }} />,
  "staff-order-voided": () => (
    <StaffShell role="staff" userName="Kent Cruz" current="orders">
      <OrderDetailView order={FIXTURE_ORDER_VOIDED} actions={STAFF_ACTIONS} voidAction={previewStaffAction} />
    </StaffShell>
  ),
  "receipt-80mm": () => (
    <ReceiptScreen order={FIXTURE_RECEIPT_CASH} canteen={FIXTURE_CANTEEN} paper="80mm" basePath="/dev/ui/receipt-80mm" />
  ),
  "receipt-a4": () => <ReceiptScreen order={FIXTURE_RECEIPT_CASH} canteen={FIXTURE_CANTEEN} paper="a4" basePath="/dev/ui/receipt-a4" />,
  "receipt-80mm-gcash": () => (
    <ReceiptScreen order={FIXTURE_RECEIPT_GCASH} canteen={FIXTURE_CANTEEN} paper="80mm" basePath="/dev/ui/receipt-80mm-gcash" />
  ),
  "receipt-a4-gcash": () => <ReceiptScreen order={FIXTURE_RECEIPT_GCASH} canteen={FIXTURE_CANTEEN} paper="a4" basePath="/dev/ui/receipt-a4-gcash" />,
  "staff-board-cancel": () => <BoardScreen tab="preparing" dialog={{ orderId: fixtureBoardOrder(46).id, dialog: "cancel", reason: "sold_out" }} />,
  "staff-board-sold-out": () => <BoardScreen soldOutOpen />,
  "staff-board-pause": () => <BoardScreen pauseOpen />,
  "staff-orders": () => (
    <StaffShell role="staff" userName="Kent Cruz" current="orders">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title="Orders" intro="Find an order by pickup number, code or customer. Today's orders are shown first." />
        <div className="mt-6">
          <OrdersFilter action="/dev/ui/staff-orders" query="" day="all" status={null} />
        </div>
        <div className="mt-4">
          <OrdersList orders={FIXTURE_ORDER_SEARCH} hasFilters />
        </div>
      </div>
    </StaffShell>
  ),
  "staff-order": () => (
    <StaffShell role="staff" userName="Kent Cruz" current="orders">
      <OrderDetailView order={FIXTURE_ORDER_DETAIL} actions={STAFF_ACTIONS} />
    </StaffShell>
  ),
  "staff-order-done": () => (
    <StaffShell role="staff" userName="Kent Cruz" current="orders">
      <OrderDetailView order={FIXTURE_ORDER_DETAIL_DONE} actions={STAFF_ACTIONS} voidAction={previewStaffAction} />
    </StaffShell>
  ),
  "customer-bell": () => <MenuScreen pinned lines={[]} unread={2} />,
  notifications: () => (
    <CustomerShell viewer={{ ...ANA, unread: 2 }}>
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
        <h1 className="font-display text-3xl font-extrabold">Notifications</h1>
        <NotificationsView notifications={FIXTURE_NOTIFICATIONS} markAllRead={previewMarkAllRead} now={FIXTURE_BOARD_NOW} />
      </div>
    </CustomerShell>
  ),
  "notifications-empty": () => (
    <CustomerShell viewer={ANA}>
      <div className="mx-auto max-w-3xl px-4 pt-6 pb-12">
        <h1 className="font-display text-3xl font-extrabold">Notifications</h1>
        <NotificationsView notifications={[]} markAllRead={previewMarkAllRead} now={FIXTURE_BOARD_NOW} />
      </div>
    </CustomerShell>
  ),
  "order-ready-toast": () => <OrderScreen status="ready" toast />,
  "order-prompt": () => <OrderScreen status="pending" prompt />,
  "staff-menu": () => <StaffMenuScreen role="staff" />,
  "staff-menu-admin": () => <StaffMenuScreen role="admin" />,
  "staff-dish-new": () => (
    <AdminScreen title="Add a dish" intro="A new dish starts on sale, with servings not counted.">
      <DishForm dish={null} categories={FIXTURE_STAFF_CATEGORIES} action={previewAction} />
    </AdminScreen>
  ),
  "staff-dish-edit": () => (
    <AdminScreen
      title={FIXTURE_DISH_EDIT.name}
      intro="Sold out and servings are set on the menu list. Price changes never touch orders already placed."
    >
      <DishForm dish={FIXTURE_DISH_EDIT} categories={FIXTURE_STAFF_CATEGORIES} action={previewAction} />
    </AdminScreen>
  ),
  "staff-categories": () => (
    <AdminScreen
      title="Categories"
      intro="The chips on the menu, in this order. Hiding a category hides its dishes too; categories are never deleted."
    >
      <CategoriesEditor categories={FIXTURE_STAFF_CATEGORIES} action={previewAction} />
    </AdminScreen>
  ),
  "staff-settings": () => (
    <AdminScreen title="Settings" intro="The DEMO values come from the plan. Confirm each one with the canteen before going live." current="settings">
      <SettingsForms settings={FIXTURE_SETTINGS} saveAction={previewAction} pauseAction={previewAction} />
    </AdminScreen>
  ),
  account: () => (
    <CustomerShell viewer={ANA}>
      <AccountView account={FIXTURE_ACCOUNT} action={previewAction} credit={{ summary: FIXTURE_CREDIT_SUMMARY, history: FIXTURE_MY_CREDIT_HISTORY }} />
    </CustomerShell>
  ),
  "account-unpaid": () => (
    <CustomerShell viewer={ANA}>
      <AccountView
        account={FIXTURE_ACCOUNT}
        action={previewAction}
        credit={{ summary: FIXTURE_CREDIT_SUMMARY, history: FIXTURE_MY_CREDIT_HISTORY, unpaid: FIXTURE_UNPAID_ORDERS }}
      />
    </CustomerShell>
  ),
  "forbidden-not-staff": () => (
    <CustomerShell viewer={ANA}>
      <ForbiddenView reason="not-staff" from="/staff" />
    </CustomerShell>
  ),
  "forbidden-admin-only": () => (
    <CustomerShell viewer={{ firstName: "Kent", isStaff: true }}>
      <ForbiddenView reason="admin-only" from="/staff/users" />
    </CustomerShell>
  ),
  "staff-users": () => (
    <StaffShell role="admin" userName="Demo Owner" current="users">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title="Users" intro="Everyone who signs up is a customer. Make canteen crew staff, and the owner an admin.">
          <SearchForm action="/dev/ui/staff-users" query="" label="Search accounts" placeholder="Name or email" />
        </StaffPageHeader>
        <div className="mt-6">
          <UsersList users={FIXTURE_USERS} currentUserId={FIXTURE_ADMIN_ID} setRoleAction={previewAction} setActiveAction={previewAction} />
        </div>
      </div>
    </StaffShell>
  ),
  "staff-customers": () => (
    <StaffShell role="staff" userName="Kent Cruz" current="customers">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title="Customers" intro="Search by name, email, mobile number or student number.">
          <SearchForm action="/dev/ui/staff-customers" query="" label="Search customers" placeholder="Name, email, mobile or student no." />
        </StaffPageHeader>
        <div className="mt-6">
          <CustomersList customers={FIXTURE_CUSTOMERS} query="" />
        </div>
      </div>
    </StaffShell>
  ),
  "staff-customer": () => (
    <StaffShell role="staff" userName="Kent Cruz" current="customers">
      <CustomerDetailView
        customer={FIXTURE_CUSTOMER_DETAIL}
        orders={FIXTURE_CUSTOMER_ORDERS}
        saveNoteAction={previewAction}
        credit={FIXTURE_CREDIT}
        isAdmin={false}
        creditActions={CREDIT_ACTIONS}
      />
    </StaffShell>
  ),
  "staff-customer-unpaid": () => (
    <StaffShell role="staff" userName="Kent Cruz" current="customers">
      <CustomerDetailView
        customer={FIXTURE_CUSTOMER_DETAIL}
        orders={FIXTURE_CUSTOMER_ORDERS}
        saveNoteAction={previewAction}
        credit={FIXTURE_CREDIT_UNPAID}
        isAdmin={false}
        creditActions={CREDIT_ACTIONS}
      />
    </StaffShell>
  ),
  "staff-customer-credit": () => (
    <StaffShell role="admin" userName="Demo Owner" current="customers">
      <CustomerDetailView
        customer={FIXTURE_CUSTOMER_DETAIL}
        orders={FIXTURE_CUSTOMER_ORDERS}
        saveNoteAction={previewAction}
        credit={FIXTURE_CREDIT}
        isAdmin
        creditActions={CREDIT_ACTIONS}
      />
    </StaffShell>
  ),
  "staff-activity": () => (
    <AdminToolScreen current="activity" title="Activity log" intro={ACTIVITY_INTRO}>
      <ActivityView filter={FIXTURE_ACTIVITY_FILTER} problem={null} entries={FIXTURE_ACTIVITY} total={FIXTURE_ACTIVITY_TOTAL} />
    </AdminToolScreen>
  ),
  "staff-activity-filtered": () => (
    <AdminToolScreen current="activity" title="Activity log" intro={ACTIVITY_INTRO}>
      <ActivityView
        filter={{ ...FIXTURE_ACTIVITY_FILTER, action: "report.run" }}
        problem={null}
        entries={FIXTURE_ACTIVITY.filter((e) => e.action === "report.run")}
        total={2}
      />
    </AdminToolScreen>
  ),
  "staff-activity-empty": () => (
    <AdminToolScreen current="activity" title="Activity log" intro={ACTIVITY_INTRO}>
      <ActivityView filter={{ ...FIXTURE_ACTIVITY_FILTER, action: "demo.clear" }} problem={null} entries={[]} total={0} />
    </AdminToolScreen>
  ),
  "staff-data": () => (
    <AdminToolScreen current="data" title="Demo data" intro={DATA_INTRO}>
      <DemoDataView counts={FIXTURE_DEMO_COUNTS} action={previewAction} />
    </AdminToolScreen>
  ),
  "staff-data-empty": () => (
    <AdminToolScreen current="data" title="Demo data" intro={DATA_INTRO}>
      <DemoDataView counts={FIXTURE_DEMO_COUNTS_EMPTY} action={previewAction} />
    </AdminToolScreen>
  ),
  "staff-customer-delete": () => (
    <StaffShell role="admin" userName="Demo Owner" current="customers">
      <CustomerDetailView
        customer={FIXTURE_CUSTOMER_DETAIL}
        orders={FIXTURE_CUSTOMER_ORDERS}
        saveNoteAction={previewAction}
        credit={FIXTURE_CREDIT}
        isAdmin
        creditActions={CREDIT_ACTIONS}
        deleteOpen
      />
    </StaffShell>
  ),
};

const ACTIVITY_INTRO =
  "Who did what and when: orders, payments and voids, menu and settings changes, roles, and every report run. Entries can't be changed or deleted.";
const DATA_INTRO = "The practice dishes, customers and orders from the seed. Clear them before the canteen goes live.";

function AdminToolScreen({ current, title, intro, children }: { current: "activity" | "data"; title: string; intro: string; children: ReactNode }) {
  return (
    <StaffShell role="admin" userName="Demo Owner" current={current}>
      <div className="mx-auto max-w-6xl px-4 py-8">
        <StaffPageHeader title={title} intro={intro} />
        <div className="mt-6">{children}</div>
      </div>
    </StaffShell>
  );
}

export default async function DevScreenPage({ params }: PageProps<"/dev/ui/[screen]">) {
  if (process.env.NODE_ENV === "production") notFound();
  const { screen } = await params;
  const render = SCREENS[screen];
  if (!render) notFound();
  return render();
}
