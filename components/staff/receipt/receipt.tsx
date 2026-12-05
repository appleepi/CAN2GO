/**
 * The printable receipt for an order (§5.7): canteen, pickup number, code,
 * date and time, dishes, total, payment (method, reference, cash received and
 * change, or "Charged to account") and the staff member. Two layouts, chosen
 * on the page: 80 mm thermal paper (one narrow column) and A4. The page sets
 * the @page size; globals.css has the .receipt-80 / .receipt-a4 widths.
 * Formatting only: every amount comes from SQL (staff_order_detail()).
 */
import { formatPeso } from "@/lib/money";
import { METHOD_LABEL } from "@/lib/orders/payment";
import { formatPickupNo } from "@/lib/orders/status";
import type { PaymentEntry, StaffOrderDetail } from "@/lib/orders/types";
import { cx } from "@/lib/cx";
import { formatDate, formatTime } from "@/lib/time";

export type Paper = "80mm" | "a4";

type Props = {
  order: StaffOrderDetail;
  canteen: { canteenName: string; pickupCounter: string };
  paper: Paper;
};

/** The order's one non-voided settlement (§5.7), or null when it is unpaid. */
export function settlementOf(order: Pick<StaffOrderDetail, "payments">): PaymentEntry | null {
  return order.payments.find((p) => (p.kind === "order_payment" || p.kind === "credit_charge") && p.voidedAt === null) ?? null;
}

export function Receipt({ order: o, canteen, paper }: Props) {
  const paid = settlementOf(o);
  const when = o.completedAt ?? paid?.recordedAt ?? o.placedAt;
  const staff = paid?.recordedByName ?? o.completedByName;
  const narrow = paper === "80mm";

  return (
    <article data-testid="receipt" data-paper={paper} aria-label={`Receipt for order #${formatPickupNo(o.pickupNo)}`} className={cx("receipt", narrow ? "receipt-80" : "receipt-a4")}>
      <header className={cx("text-center", narrow ? "pb-2" : "pb-4")}>
        <p className={cx("font-display font-extrabold", narrow ? "text-[1.35em]" : "text-[1.75em]")}>{canteen.canteenName}</p>
        <p className="text-muted">{canteen.pickupCounter}</p>
      </header>

      <div className={cx("receipt-rule grid items-end gap-x-4", narrow ? "grid-cols-1 py-2 text-center" : "grid-cols-2 py-4")}>
        <div>
          <p className="text-muted">Pickup number</p>
          <p className={cx("font-display leading-none font-extrabold tabular-nums", narrow ? "text-[3.2em]" : "text-[4em]")}>#{formatPickupNo(o.pickupNo)}</p>
        </div>
        <dl className={cx(narrow ? "mt-2" : "text-right")}>
          <div>
            <dt className="sr-only">Order code</dt>
            <dd className="font-semibold tracking-wide">{o.code}</dd>
          </div>
          <div>
            <dt className="sr-only">Date and time</dt>
            <dd>
              {formatDate(when)}, {formatTime(when)}
            </dd>
          </div>
          <div>
            <dt className="sr-only">Customer</dt>
            <dd className="break-words">{o.customerName}</dd>
          </div>
        </dl>
      </div>

      <table className="receipt-rule w-full border-collapse">
        <caption className="sr-only">Dishes</caption>
        <thead className={narrow ? "sr-only" : "text-muted"}>
          <tr>
            <th scope="col" className="py-1 text-left font-semibold">
              Dish
            </th>
            <th scope="col" className="py-1 text-right font-semibold">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {o.lines.map((l) => (
            <tr key={l.id} className="align-top">
              <td className="py-1 pr-2 break-words">
                {l.quantity} × {l.name}
                {l.quantity > 1 && <span className="block text-muted tabular-nums">{formatPeso(l.unitPrice)} each</span>}
              </td>
              <td className="py-1 text-right whitespace-nowrap tabular-nums">{formatPeso(l.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="receipt-rule-top">
            <th scope="row" className="pt-2 text-left text-[1.15em] font-extrabold">
              Total
            </th>
            <td className="pt-2 text-right text-[1.15em] font-extrabold whitespace-nowrap tabular-nums">{formatPeso(o.total)}</td>
          </tr>
        </tfoot>
      </table>

      <dl data-testid="receipt-payment" className="receipt-rule grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 py-2">
        <dt className="font-semibold">Payment</dt>
        <dd className="text-right font-semibold">
          {!paid ? "Not paid yet" : paid.kind === "credit_charge" ? "Charged to account" : METHOD_LABEL[paid.method]}
        </dd>
        {paid?.referenceNo && (
          <>
            <dt>Reference</dt>
            <dd className="text-right break-all">{paid.referenceNo}</dd>
          </>
        )}
        {paid?.cashReceived && (
          <>
            <dt>Cash received</dt>
            <dd className="text-right tabular-nums">{formatPeso(paid.cashReceived)}</dd>
            <dt>Change</dt>
            <dd className="text-right tabular-nums">{formatPeso(paid.changeDue ?? "0")}</dd>
          </>
        )}
        {staff && (
          <>
            <dt>Served by</dt>
            <dd className="text-right break-words">{staff}</dd>
          </>
        )}
      </dl>

      <p className="pt-2 text-center text-muted">Thanks for ordering with CAN2GO.</p>
    </article>
  );
}
