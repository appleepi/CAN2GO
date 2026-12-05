/**
 * /staff/payments (staff and admin, §5.7, §6): one day's ledger by kind and
 * method, Record credit payment, and Void with a reason.
 */
import type { Metadata } from "next";
import { PaymentsView } from "@/components/staff/payments/payments-view";
import { StaffFrame } from "@/components/staff/staff-frame";
import { StaffPageHeader } from "@/components/staff/staff-page-header";
import { Notice } from "@/components/ui/notice";
import { customerCreditAction, findCustomersAction, recordCreditPaymentAction, voidPaymentAction } from "@/lib/actions/credit";
import { loadPaymentsDay } from "@/lib/data/credit";
import { loadCanteenStatus } from "@/lib/data/menu";
import { requireStaff } from "@/lib/data/viewer";
import { manilaDay } from "@/lib/time";
import { parsePaymentsDay } from "@/lib/validation/credit";

export const metadata: Metadata = { title: "Payments" };

const ACTIONS = {
  findCustomers: findCustomersAction,
  customerCredit: customerCreditAction,
  recordCreditPayment: recordCreditPaymentAction,
  voidPayment: voidPaymentAction,
};

export default async function StaffPaymentsPage({ searchParams }: PageProps<"/staff/payments">) {
  const viewer = await requireStaff("/staff/payments");
  const status = await loadCanteenStatus();
  const today = manilaDay(status?.now ?? new Date());
  const day = parsePaymentsDay((await searchParams).day, today);
  const loaded = await loadPaymentsDay(day);

  return (
    <StaffFrame viewer={viewer} current="payments">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <StaffPageHeader
          title="Payments"
          intro="Everything recorded on one day: order payments, charges to accounts and credit payments. Void a mistake with a reason."
        />
        <div className="mt-6">
          {loaded.ok ? (
            <PaymentsView day={day} today={today} entries={loaded.data.entries} totals={loaded.data.totals} actions={ACTIONS} />
          ) : (
            <Notice tone="error">The payments didn&apos;t load. Check your connection, then reload the page.</Notice>
          )}
        </div>
      </div>
    </StaffFrame>
  );
}
