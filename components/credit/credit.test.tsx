/**
 * Component tests for Phase 5 (FR-05, US-05, BR-4; §5.3, §5.7), rendered to
 * HTML with react-dom/server from the /dev/ui fixtures: the credit figures and
 * history (the same on the staff customer page and /account), the checkout's
 * Charge to my account, the hand-over's Charge to account, /staff/payments,
 * the receipt, "Payment voided. Collect it again." and the unpaid orders in
 * the credit section (D-101).
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AccountView } from "@/components/auth/account-view";
import { CheckoutForm } from "@/components/order/checkout-view";
import { CustomerDetailView } from "@/components/staff/customer-detail";
import { OrderDetailView } from "@/components/staff/orders/order-detail";
import { PaymentDialog } from "@/components/staff/orders/payment-dialog";
import { PaymentsView } from "@/components/staff/payments/payments-view";
import { Receipt } from "@/components/staff/receipt/receipt";
import { FIXTURE_ACCOUNT, FIXTURE_CUSTOMER_DETAIL } from "@/lib/fixtures/accounts";
import { FIXTURE_BOARD_DAY, fixtureBoardOrder } from "@/lib/fixtures/board";
import {
  FIXTURE_CREDIT,
  FIXTURE_CREDIT_SHORT,
  FIXTURE_CREDIT_UNPAID,
  FIXTURE_CREDIT_SUMMARY,
  FIXTURE_HANDOVER_CREDIT,
  FIXTURE_LEDGER,
  FIXTURE_LEDGER_TOTALS,
  FIXTURE_MY_CREDIT_HISTORY,
  FIXTURE_ORDER_VOIDED,
  FIXTURE_RECEIPT_CASH,
  FIXTURE_RECEIPT_GCASH,
  FIXTURE_UNPAID_ORDERS,
} from "@/lib/fixtures/credit";
import { FIXTURE_CART_LINES, FIXTURE_DISHES, FIXTURE_MENU } from "@/lib/fixtures/menu";
import { FIXTURE_CANTEEN, FIXTURE_CUSTOMER_ORDERS } from "@/lib/fixtures/orders";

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
const refuse = async () => ({ ok: false as const, message: "x" });
const CREDIT_ACTIONS = { setAccount: refuse, adjust: refuse, anonymize: refuse };

/** The <input> tag of the radio with this value. */
function radio(markup: string, value: string): string {
  return markup.match(new RegExp(`<input[^>]*value="${value}"[^>]*>`))?.[0] ?? "";
}

/** The text of the element with data-testid=`id` (first match). */
function testIdText(markup: string, id: string): string {
  const m = markup.match(new RegExp(`data-testid="${id}"[^>]*>([\\s\\S]*?)</`));
  return m ? text(m[1]).trim() : "";
}

describe("the same account on the staff and the customer page (§13 Phase 5 Accept)", () => {
  const staff = renderToStaticMarkup(
    <CustomerDetailView customer={FIXTURE_CUSTOMER_DETAIL} orders={FIXTURE_CUSTOMER_ORDERS} saveNoteAction={async () => ({ status: "idle" })}
      credit={FIXTURE_CREDIT} isAdmin={false} creditActions={CREDIT_ACTIONS} />,
  );
  const customer = renderToStaticMarkup(
    <AccountView account={FIXTURE_ACCOUNT} action={async () => ({ status: "idle" })} credit={{ summary: FIXTURE_CREDIT_SUMMARY, history: FIXTURE_MY_CREDIT_HISTORY }} />,
  );

  it("shows the same status, balance, available credit and limit", () => {
    for (const id of ["credit-status", "credit-balance", "credit-available", "credit-limit"]) {
      expect(testIdText(staff, id), id).not.toBe("");
      expect(testIdText(customer, id), id).toBe(testIdText(staff, id));
    }
    expect(testIdText(customer, "credit-balance")).toBe("₱95.00");
    expect(testIdText(customer, "credit-available")).toBe("₱355.00");
  });

  it("lists the same history, the voided entry struck through with its reason; staff names only for staff", () => {
    expect((staff.match(/data-voided="true"/g) ?? []).length).toBe(1);
    expect((customer.match(/data-voided="true"/g) ?? []).length).toBe(1);
    expect(text(customer)).toContain("Voided: Wrong customer. Not counted in the balance.");
    expect(text(staff)).toContain("by Kent Cruz");
    expect(text(customer)).not.toContain("Kent Cruz");
    expect(text(staff)).toContain("Reserved by orders in progress");
    expect(text(customer)).not.toContain("Reserved");
  });

  it("gives admins the limit, status and adjustment forms and the deletion request; staff neither", () => {
    expect(staff).not.toContain('data-testid="credit-account-form"');
    expect(text(staff)).not.toContain("Delete customer details");
    const admin = renderToStaticMarkup(
      <CustomerDetailView customer={FIXTURE_CUSTOMER_DETAIL} orders={FIXTURE_CUSTOMER_ORDERS} saveNoteAction={async () => ({ status: "idle" })}
        credit={FIXTURE_CREDIT} isAdmin creditActions={CREDIT_ACTIONS} />,
    );
    expect(admin).toContain('data-testid="credit-account-form"');
    expect(admin).toContain('data-testid="credit-adjustment-form"');
    expect(text(admin)).toContain("Delete customer details");
  });
});

describe("unpaid picked-up orders in the credit section (D-101)", () => {
  const staff = renderToStaticMarkup(
    <CustomerDetailView customer={FIXTURE_CUSTOMER_DETAIL} orders={FIXTURE_CUSTOMER_ORDERS} saveNoteAction={async () => ({ status: "idle" })}
      credit={FIXTURE_CREDIT_UNPAID} isAdmin={false} creditActions={CREDIT_ACTIONS} />,
  );
  const customer = renderToStaticMarkup(
    <AccountView account={FIXTURE_ACCOUNT} action={async () => ({ status: "idle" })}
      credit={{ summary: FIXTURE_CREDIT_SUMMARY, history: FIXTURE_MY_CREDIT_HISTORY, unpaid: FIXTURE_UNPAID_ORDERS }} />,
  );

  it("lists each order with its amount and a link to it, on both pages, without changing the balance", () => {
    expect(text(staff)).toContain("Unpaid orders");
    expect(text(staff)).toContain("Order #019");
    expect(text(staff)).toContain("₱75.00");
    expect(staff).toContain('href="/staff/orders/C2G-PX3T9D"');
    expect(text(customer)).toContain("Please pay at the counter.");
    expect(customer).toContain('href="/orders/C2G-PX3T9D"');
    expect(testIdText(customer, "credit-balance")).toBe("₱95.00");
  });

  it("shows nothing when there are none", () => {
    const none = renderToStaticMarkup(
      <AccountView account={FIXTURE_ACCOUNT} action={async () => ({ status: "idle" })} credit={{ summary: FIXTURE_CREDIT_SUMMARY, history: FIXTURE_MY_CREDIT_HISTORY, unpaid: [] }} />,
    );
    expect(none).not.toContain('data-testid="unpaid-orders"');
  });

  it("shows them to a customer without a credit account too", () => {
    const noAccount = renderToStaticMarkup(
      <AccountView account={FIXTURE_ACCOUNT} action={async () => ({ status: "idle" })}
        credit={{ summary: { ...FIXTURE_CREDIT_SUMMARY, hasAccount: false, status: null, limit: "0.00", balance: "0.00", reserved: "0.00", available: "0.00" }, history: [], unpaid: FIXTURE_UNPAID_ORDERS }} />,
    );
    expect(noAccount).toContain('data-testid="unpaid-orders"');
    expect(text(noAccount)).toContain("You don't have a credit account.");
  });
});

describe("checkout: Charge to my account (§5.3)", () => {
  const lines = FIXTURE_CART_LINES.slice(0, 3); // ₱110.00
  const render = (credit: typeof FIXTURE_CREDIT_SUMMARY | null) =>
    renderToStaticMarkup(
      <CheckoutForm dishes={FIXTURE_DISHES} status={FIXTURE_MENU.status} info={FIXTURE_MENU.info} placeOrder={async () => ({ ok: false, key: "X", message: "x" })}
        credit={credit} cart={{ lines }} setCart={() => undefined} />,
    );

  it("offers it with the available credit when it covers the total", () => {
    const html = render(FIXTURE_CREDIT_SUMMARY);
    expect(text(html)).toContain("Charge to my account ₱355.00 available on your account.");
    expect(radio(html, "credit")).not.toContain("disabled");
  });
  it("disables it when the total is higher (§8.3 row 9 wording)", () => {
    const html = render(FIXTURE_CREDIT_SHORT);
    expect(text(html)).toContain("Only ₱40.00 available on your account, less than the total.");
    expect(radio(html, "credit")).toContain('disabled=""');
  });
  it("hides it without an active account (§8.3 row 14)", () => {
    expect(text(render(null))).not.toContain("Charge to my account");
    expect(text(render({ ...FIXTURE_CREDIT_SUMMARY, status: "suspended", available: "0.00" }))).not.toContain("Charge to my account");
  });
});

describe("hand-over: Charge to account (§5.5, §5.7)", () => {
  it("starts on Account for a credit-preference order and shows the credit available for this order", () => {
    const order = { ...fixtureBoardOrder(45), paymentPreference: "credit" as const };
    const html = renderToStaticMarkup(
      <PaymentDialog order={order} mode="hand-over" onSubmit={refuse} onClose={() => undefined} initial={{ credit: FIXTURE_HANDOVER_CREDIT }} />,
    );
    expect(radio(html, "credit")).toContain('checked=""');
    expect(testIdText(html, "credit-available")).toBe("₱450.00");
    expect(text(html)).toContain("Charge to account and hand over");
  });
  it("refuses a suspended account or too little credit before sending (SQL decides anyway)", () => {
    const order = { ...fixtureBoardOrder(45), paymentPreference: "credit" as const };
    const short = renderToStaticMarkup(
      <PaymentDialog order={order} mode="hand-over" onSubmit={refuse} onClose={() => undefined} initial={{ credit: { ...FIXTURE_HANDOVER_CREDIT, available: "20.00" } }} />,
    );
    expect(text(short)).toContain("Only ₱20.00 is available. Choose another way to pay.");
    const suspended = renderToStaticMarkup(
      <PaymentDialog order={order} mode="hand-over" onSubmit={refuse} onClose={() => undefined} initial={{ credit: { ...FIXTURE_HANDOVER_CREDIT, status: "suspended", available: "0.00" } }} />,
    );
    expect(text(suspended)).toContain("The account is suspended, so it can't be charged.");
  });
  it("offers no Account choice to a customer without a credit account", () => {
    const html = renderToStaticMarkup(
      <PaymentDialog order={fixtureBoardOrder(45)} mode="hand-over" onSubmit={refuse} onClose={() => undefined} initial={{ credit: null }} />,
    );
    expect(html).not.toContain('value="credit"');
  });
});

describe("/staff/payments (§5.7)", () => {
  const html = renderToStaticMarkup(
    <PaymentsView day={FIXTURE_BOARD_DAY} today={FIXTURE_BOARD_DAY} entries={FIXTURE_LEDGER} totals={FIXTURE_LEDGER_TOTALS}
      actions={{ findCustomers: async () => ({ ok: true, customers: [] }), customerCredit: async () => ({ ok: true, summary: null }), recordCreditPayment: refuse, voidPayment: refuse }} />,
  );
  it("shows SQL's totals by kind and method", () => {
    const totals = text(html.slice(html.indexOf('data-testid="payment-totals"')));
    expect(totals).toContain("Order payments Cash (2) ₱210.00 GCash (1) ₱105.00 Maya (1) ₱75.00");
    expect(totals).toContain("Credit payments Cash (1) ₱100.00");
    expect(totals).toContain("Charged to accounts On accounts (1) ₱65.00");
  });
  it("keeps the voided entry visible with the reason, and offers Void only where allowed", () => {
    expect((html.match(/data-voided="true"/g) ?? []).length).toBe(1);
    expect(text(html)).toContain("Voided: Wrong reference number, by Kent Cruz. Not counted in the totals.");
    expect((html.match(/>Void<span/g) ?? []).length).toBe(FIXTURE_LEDGER.filter((e) => e.canVoid).length);
  });
});

describe("receipt (§5.7) and a voided settlement", () => {
  it("prints the canteen, number, code, dishes, total, payment with change, and the staff member", () => {
    const t = text(renderToStaticMarkup(<Receipt order={FIXTURE_RECEIPT_CASH} canteen={FIXTURE_CANTEEN} paper="80mm" />));
    for (const part of ["BBC Cafeteria – CSU Main", "#041", "C2G-4HKQ7M", "1 × Chicken adobo with rice", "Total ₱110.00", "Payment Cash", "Cash received ₱200.00", "Change ₱90.00", "Served by Rosa Lim"]) {
      expect(t).toContain(part);
    }
    const g = text(renderToStaticMarkup(<Receipt order={FIXTURE_RECEIPT_GCASH} canteen={FIXTURE_CANTEEN} paper="a4" />));
    expect(g).toContain("Payment GCash Reference 1009 234 567890 1234");
  });
  it("says 'Payment voided. Collect it again.' on a picked-up order whose payment was voided, and offers Record payment", () => {
    const html = renderToStaticMarkup(
      <OrderDetailView order={FIXTURE_ORDER_VOIDED} actions={{ setStatus: refuse, cancel: refuse, handOver: refuse, recordPayment: refuse }} voidAction={refuse} />,
    );
    expect(text(html)).toContain("Payment voided. Collect it again.");
    expect(text(html)).toContain("Record payment");
    const receipt = text(renderToStaticMarkup(<Receipt order={FIXTURE_ORDER_VOIDED} canteen={FIXTURE_CANTEEN} paper="80mm" />));
    expect(receipt).toContain("Payment Not paid yet");
  });
});
