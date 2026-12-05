/**
 * A credit account's history (§5.7): charges, credit payments and
 * adjustments, newest first. Voided entries stay, struck through, with the
 * reason, and don't count in the balance. Staff also see who recorded each
 * entry. The same list on the staff customer page and on /account.
 */
import Link from "next/link";
import type { CreditEntry } from "@/lib/credit/types";
import { balanceEffect, entryTitle } from "@/lib/credit/words";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";
import { formatDate, formatTime } from "@/lib/time";

type Props = { entries: CreditEntry[]; audience: "staff" | "customer" };

export function CreditHistory({ entries, audience }: Props) {
  if (entries.length === 0) return <p className="mt-2 text-muted">No account activity yet.</p>;
  return (
    <ul data-testid="credit-history" className="mt-2 divide-y divide-line">
      {entries.map((e) => {
        const voided = e.voidedAt !== null;
        const orderHref = e.orderCode ? (audience === "staff" ? `/staff/orders/${e.orderCode}` : `/orders/${e.orderCode}`) : null;
        return (
          <li key={e.id} data-voided={voided || undefined} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 py-3">
            <div className={cx("min-w-0", voided && "text-muted line-through")}>
              <p className="font-semibold">
                {orderHref ? (
                  <Link href={orderHref} className="underline-offset-4 hover:underline">
                    {entryTitle(e)}
                  </Link>
                ) : (
                  entryTitle(e)
                )}
              </p>
              <p className="text-sm text-muted">
                {formatDate(e.recordedAt)}, {formatTime(e.recordedAt)}
                {audience === "staff" && e.recordedByName && `, by ${e.recordedByName}`}
              </p>
              {e.referenceNo && <p className="text-sm">Ref. {e.referenceNo}</p>}
              {e.cashReceived !== null && (
                <p className="text-sm tabular-nums">
                  Received {formatPeso(e.cashReceived)}, change {formatPeso(e.changeDue ?? "0")}
                </p>
              )}
              {e.note && <p className="text-sm">{e.note}</p>}
            </div>
            <p className={cx("text-right font-semibold whitespace-nowrap tabular-nums", voided && "text-muted line-through")}>{balanceEffect(e)}</p>
            {voided && (
              <p className="col-span-2 text-sm font-semibold text-chili">
                Voided{e.voidReason ? `: ${e.voidReason}` : ""}. Not counted in the balance.
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
