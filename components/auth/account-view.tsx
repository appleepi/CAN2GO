/**
 * /account (§5.1, §5.7, §12): the profile form, the credit account (limit,
 * balance, available credit and history, from the same credit_summary() and
 * credit_history() as the staff customer page), unpaid picked-up orders
 * (customer_unpaid_orders(), D-101, shown with or without a credit account),
 * and what the customer agreed to.
 */
import Link from "next/link";
import { ProfileForm } from "@/components/auth/profile-form";
import { CreditFigures } from "@/components/credit/credit-figures";
import { CreditHistory } from "@/components/credit/credit-history";
import { UnpaidOrders } from "@/components/credit/unpaid-orders";
import type { CreditEntry, CreditSummary, UnpaidOrder } from "@/lib/credit/types";
import { Notice } from "@/components/ui/notice";
import type { MyAccount } from "@/lib/data/types";
import type { FormAction } from "@/lib/forms";
import { formatDate } from "@/lib/time";

type Props = {
  account: MyAccount | null;
  action: FormAction;
  unavailable?: boolean;
  /** the customer's credit account; null when it couldn't be loaded */
  credit?: { summary: CreditSummary; history: CreditEntry[]; unpaid?: UnpaidOrder[] } | null;
};

export function AccountView({ account, action, unavailable, credit }: Props) {
  return (
    <div className="mx-auto max-w-xl px-4 pt-8 pb-12">
      <h1 className="font-display text-3xl font-extrabold">My account</h1>
      {unavailable && (
        <Notice tone="error" className="mt-5">
          Your account details didn&apos;t load. Check your connection, then reload the page.
        </Notice>
      )}
      {!unavailable && !account && (
        <Notice className="mt-5">
          This sign-in has no customer record, so there is nothing to edit here. Ask the canteen owner to check it.
        </Notice>
      )}
      {account && (
        <>
          <section aria-labelledby="profile-title" className="mt-6 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line sm:p-6">
            <h2 id="profile-title" className="mb-5 text-xl font-semibold">
              Profile
            </h2>
            <ProfileForm action={action} account={account} />
          </section>
          <section aria-labelledby="credit-title" data-testid="account-credit" className="mt-6 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line sm:p-6">
            <h2 id="credit-title" className="text-xl font-semibold">
              Credit account
            </h2>
            {credit && <UnpaidOrders orders={credit.unpaid ?? []} audience="customer" className="mt-3" />}
            {credit === null || credit === undefined ? (
              <p className="mt-2 text-muted">Your credit account didn&apos;t load. Reload the page to try again.</p>
            ) : credit.summary.hasAccount ? (
              <>
                <CreditFigures summary={credit.summary} audience="customer" className="mt-3" />
                <p className="mt-3 text-sm text-muted">
                  Orders you charge count against your available credit as soon as you place them. Pay your balance at the counter.
                </p>
                <h3 className="mt-5 text-lg font-semibold">History</h3>
                <CreditHistory entries={credit.history} audience="customer" />
              </>
            ) : (
              <p className="mt-2 text-muted">You don&apos;t have a credit account. Ask the canteen owner if you&apos;d like to charge orders and pay later.</p>
            )}
          </section>
          <section aria-labelledby="privacy-title" className="mt-6 px-1">
            <h2 id="privacy-title" className="text-lg font-semibold">
              Your privacy
            </h2>
            <p className="mt-1 text-muted">
              {account.consentAt
                ? `You agreed to the privacy notice (version ${account.noticeVersion}) on ${formatDate(account.consentAt)}.`
                : "There is no privacy consent on this record."}{" "}
              <Link href="/privacy" className="font-semibold text-red-deep underline underline-offset-2">
                Read the notice
              </Link>
              . To have your details deleted, ask the canteen owner.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
