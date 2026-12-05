/**
 * The bodies of the five reports (plan §5.8). Presentational: they take the
 * mapped SQL results (lib/reports/map.ts) and never add anything up; every
 * total shown is one SQL computed.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { StatusChip } from "@/components/ui/status-chip";
import { CREDIT_STATUS_LABEL, KIND_LABEL } from "@/lib/credit/words";
import { METHOD_LABEL } from "@/lib/orders/payment";
import { CANCEL_REASON_LABEL, formatPickupNo, type OrderStatus } from "@/lib/orders/status";
import { formatPeso } from "@/lib/money";
import { formatDate, formatTime, manilaDay } from "@/lib/time";
import { formatShortDay } from "@/lib/reports/range";
import type { CreditReport, OrdersReport, PaymentsReport, ReportData, SalesFigures, SalesReport, TopDishesReport, WaitFigures } from "@/lib/reports/types";
import { countText, hourLabel, minutesText } from "@/lib/reports/words";
import {
  BarList,
  Card,
  Empty,
  Footnote,
  Money,
  MoneyTd,
  ReportSection,
  ResponsiveTable,
  Stat,
  TBody,
  TFoot,
  THead,
  Td,
  Th,
  Totals,
  Tr,
} from "./report-parts";

const link = "underline-offset-4 hover:underline print:no-underline";

export function ReportBody({ report }: { report: ReportData }) {
  switch (report.type) {
    case "sales":
      return <SalesView data={report.data} />;
    case "top-dishes":
      return <TopDishesView data={report.data} />;
    case "orders":
      return <OrdersView data={report.data} />;
    case "payments":
      return <PaymentsView data={report.data} />;
    case "credit":
      return <CreditView data={report.data} />;
  }
}

/** A short label / value list in a box (settlements, reasons, methods). */
function Figures({ rows, label, testId }: { rows: [ReactNode, ReactNode, string?][]; label: string; testId?: string }) {
  return (
    <dl aria-label={label} className="grid gap-x-8 rounded-xl bg-paper px-4 py-2 shadow-1 ring-1 ring-line sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 print:gap-x-4 print:px-0 print:ring-0" data-testid={testId}>
      {rows.map(([name, value, key], i) => (
        <div key={key ?? i} className="flex items-baseline justify-between gap-3 border-b border-line py-2 print:py-0.5 print:text-[8pt]">
          <dt className="min-w-0">{name}</dt>
          <dd className="font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// 1. Sales by day ----------------------------------------------------------------------------------

const SETTLEMENTS: { key: keyof SalesFigures; label: string }[] = [
  { key: "cash", label: "Cash" },
  { key: "gcash", label: "GCash" },
  { key: "maya", label: "Maya" },
  { key: "bank", label: "Bank transfer" },
  { key: "other", label: "Other" },
  { key: "credit", label: "Charged to accounts" },
  { key: "unpaid", label: "Unpaid" },
];

export function SalesView({ data }: { data: SalesReport }) {
  const t = data.totals;
  return (
    <>
      <Totals>
        <Stat label="Gross sales" amount={t.gross} strong testId="total-gross" />
        <Stat label="Orders picked up" value={t.pickedUp} />
        <Stat label="Average order" amount={t.average} />
        <Stat label="Orders cancelled" value={t.cancelled} hint="Not in the sales." />
      </Totals>

      <ReportSection id="settlement" title="By settlement" intro="How the picked-up orders were settled. Unpaid: the payment was voided and not collected again." keepTogether>
        <Figures label="Sales by settlement" testId="sales-settlement" rows={SETTLEMENTS.map((s) => [s.label, <Money key={s.key} amount={String(t[s.key])} />, s.key])} />
      </ReportSection>

      <ReportSection id="days" title="By day">
        {data.days.length === 0 ? (
          <Empty>No orders were picked up or cancelled in this range.</Empty>
        ) : (
          <ResponsiveTable
            caption="Sales by day"
            testId="sales-table"
            cards={data.days.map((d) => (
              <Card
                key={d.day}
                title={formatShortDay(d.day)}
                aside={<Money amount={d.gross} />}
                rows={[
                  ["Orders picked up", d.pickedUp],
                  ["Average order", <Money key="a" amount={d.average} />],
                  ...SETTLEMENTS.filter((s) => Number(d[s.key]) !== 0).map((s): [ReactNode, ReactNode] => [s.label, <Money key={s.key} amount={String(d[s.key])} />]),
                  ["Orders cancelled", d.cancelled],
                ]}
              />
            ))}
          >
            <THead>
              <tr>
                <Th>Date</Th>
                <Th numeric>Picked up</Th>
                <Th numeric>Gross</Th>
                <Th numeric>Average</Th>
                <Th numeric>Cash</Th>
                <Th numeric>GCash</Th>
                <Th numeric>Maya</Th>
                <Th numeric>Bank</Th>
                <Th numeric>Other</Th>
                <Th numeric>Account</Th>
                <Th numeric>Unpaid</Th>
                <Th numeric>Cancelled</Th>
              </tr>
            </THead>
            <TBody>
              {data.days.map((d) => (
                <Tr key={d.day}>
                  <Td nowrap>{formatShortDay(d.day)}</Td>
                  <Td numeric>{d.pickedUp}</Td>
                  <MoneyTd amount={d.gross} className="font-semibold" />
                  <MoneyTd amount={d.average} />
                  <MoneyTd amount={d.cash} />
                  <MoneyTd amount={d.gcash} />
                  <MoneyTd amount={d.maya} />
                  <MoneyTd amount={d.bank} />
                  <MoneyTd amount={d.other} />
                  <MoneyTd amount={d.credit} />
                  <MoneyTd amount={d.unpaid} />
                  <Td numeric>{d.cancelled}</Td>
                </Tr>
              ))}
            </TBody>
            <TFoot>
              <Tr>
                <Td>Total</Td>
                <Td numeric>{t.pickedUp}</Td>
                <MoneyTd amount={t.gross} />
                <MoneyTd amount={t.average} />
                <MoneyTd amount={t.cash} />
                <MoneyTd amount={t.gcash} />
                <MoneyTd amount={t.maya} />
                <MoneyTd amount={t.bank} />
                <MoneyTd amount={t.other} />
                <MoneyTd amount={t.credit} />
                <MoneyTd amount={t.unpaid} />
                <Td numeric>{t.cancelled}</Td>
              </Tr>
            </TFoot>
          </ResponsiveTable>
        )}
        <Footnote>
          Sales are picked-up orders only. A credit order counts as a sale when it&apos;s picked up; the money comes in when the customer pays the account (see Payments and collections).
        </Footnote>
      </ReportSection>
    </>
  );
}

// 2. Top dishes ------------------------------------------------------------------------------------

export function TopDishesView({ data }: { data: TopDishesReport }) {
  const t = data.totals;
  const top = data.dishes.slice(0, 10);
  return (
    <>
      <Totals>
        <Stat label="Sales" amount={t.sales} strong />
        <Stat label="Dishes sold" value={t.quantity} />
        <Stat label="Different dishes" value={t.dishes} />
        <Stat label="Orders picked up" value={t.orders} />
      </Totals>

      {data.dishes.length === 0 ? (
        <Empty>No dishes were sold on picked-up orders in this range.</Empty>
      ) : (
        <>
          <ReportSection id="top" title={top.length < 10 ? `Top ${top.length}` : "Top 10"} intro="By quantity sold." keepTogether>
            <BarList
              label="Top dishes by quantity"
              testId="top-bars"
              bars={top.map((d) => ({ key: d.dishId, label: `${d.rank}. ${d.name}`, value: d.quantity, text: d.quantity }))}
            />
          </ReportSection>

          <ReportSection id="all" title="Every dish sold">
            <ResponsiveTable
              caption="Every dish sold"
              testId="dishes-table"
              cards={data.dishes.map((d) => (
                <Card
                  key={d.dishId}
                  title={`${d.rank}. ${d.name}`}
                  aside={<Money amount={d.sales} />}
                  rows={[
                    ["Category", d.category],
                    ["Quantity", d.quantity],
                    ["Orders", d.orders],
                  ]}
                />
              ))}
            >
              <THead>
                <tr>
                  <Th numeric>Rank</Th>
                  <Th>Dish</Th>
                  <Th>Category</Th>
                  <Th numeric>Quantity</Th>
                  <Th numeric>Orders</Th>
                  <Th numeric>Sales</Th>
                </tr>
              </THead>
              <TBody>
                {data.dishes.map((d) => (
                  <Tr key={d.dishId}>
                    <Td numeric>{d.rank}</Td>
                    <Td>{d.name}</Td>
                    <Td>{d.category}</Td>
                    <Td numeric>{d.quantity}</Td>
                    <Td numeric>{d.orders}</Td>
                    <MoneyTd amount={d.sales} />
                  </Tr>
                ))}
              </TBody>
              <TFoot>
                <Tr>
                  <Td />
                  <Td>Total</Td>
                  <Td>{countText(t.dishes, "dish", "dishes")}</Td>
                  <Td numeric>{t.quantity}</Td>
                  <Td numeric>{t.orders}</Td>
                  <MoneyTd amount={t.sales} />
                </Tr>
              </TFoot>
            </ResponsiveTable>
            <Footnote>Sales are at the prices on each order (copied when it was placed). The total equals gross sales in Sales by day.</Footnote>
          </ReportSection>
        </>
      )}
    </>
  );
}

// 3. Orders and wait times -----------------------------------------------------------------------------

function WaitBox({ title, intro, wait, testId }: { title: string; intro: string; wait: WaitFigures; testId: string }) {
  return (
    <div className="rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line print:p-2" data-testid={testId}>
      <h3 className="font-semibold print:text-[9pt]">{title}</h3>
      <p className="text-sm text-muted print:text-[7pt]">{intro}</p>
      <dl className="mt-3 grid grid-cols-3 gap-3 print:mt-1">
        <div>
          <dt className="text-sm text-muted print:text-[7pt]">Average</dt>
          <dd className="text-2xl font-semibold tabular-nums print:text-[12pt]">{minutesText(wait.average)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted print:text-[7pt]">9 in 10 within</dt>
          <dd className="text-2xl font-semibold tabular-nums print:text-[12pt]">{minutesText(wait.p90)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted print:text-[7pt]">Orders</dt>
          <dd className="text-2xl font-semibold tabular-nums print:text-[12pt]">{wait.orders}</dd>
        </div>
      </dl>
    </div>
  );
}

const STATUSES: { status: OrderStatus; key: keyof OrdersReport["byStatus"] }[] = [
  { status: "pending", key: "pending" },
  { status: "processing", key: "processing" },
  { status: "ready", key: "ready" },
  { status: "completed", key: "completed" },
  { status: "cancelled", key: "cancelled" },
];

export function OrdersView({ data }: { data: OrdersReport }) {
  const s = data.byStatus;
  const open = s.pending + s.processing + s.ready;
  return (
    <>
      <Totals>
        <Stat label="Orders placed" value={s.total} strong />
        <Stat label="Picked up" value={s.completed} />
        <Stat label="Cancelled" value={s.cancelled} />
        <Stat label="Still open" value={open} hint="Placed, preparing or ready." />
      </Totals>

      <ReportSection id="wait" title="Wait times" keepTogether>
        <div className="grid gap-3 md:grid-cols-2 print:grid-cols-2 print:gap-2">
          <WaitBox title="Placed to ready" intro="Orders for as soon as possible that reached Ready." wait={data.placedToReady} testId="wait-ready" />
          <WaitBox title="Ready to picked up" intro="Every order picked up." wait={data.readyToPickedUp} testId="wait-pickup" />
        </div>
        <Footnote>
          &quot;9 in 10 within&quot; is the 90th percentile: nine out of ten orders took this long or less. Orders for later today wait on purpose, so they are left out of placed to ready.
        </Footnote>
      </ReportSection>

      <div className="grid gap-x-6 md:grid-cols-2 print:grid-cols-2">
        <ReportSection id="status" title="By status now" keepTogether>
          <ul className="divide-y divide-line rounded-xl bg-paper px-4 shadow-1 ring-1 ring-line print:px-0 print:ring-0" data-testid="orders-status">
            {STATUSES.map(({ status, key }) => (
              <li key={status} className="flex min-h-11 items-center justify-between gap-3 py-1.5 print:min-h-0 print:py-0.5">
                <StatusChip status={status} className="print:min-h-0 print:text-[8pt]" />
                <span className="font-semibold tabular-nums print:text-[8pt]">{s[key]}</span>
              </li>
            ))}
          </ul>
        </ReportSection>

        <ReportSection id="cancellations" title="Cancellations by reason" keepTogether>
          <ul className="divide-y divide-line rounded-xl bg-paper px-4 shadow-1 ring-1 ring-line print:px-0 print:ring-0" data-testid="orders-cancellations">
            {data.cancellations.map((c) => (
              <li key={c.reason} className="flex min-h-11 items-center justify-between gap-3 py-1.5 print:min-h-0 print:py-0.5 print:text-[8pt]">
                <span>{CANCEL_REASON_LABEL[c.reason] ?? c.reason}</span>
                <span className="font-semibold tabular-nums">{c.orders}</span>
              </li>
            ))}
          </ul>
        </ReportSection>
      </div>

      <ReportSection id="hours" title="Orders per hour" intro="When the orders were placed (Philippine time)." keepTogether>
        {data.byHour.length === 0 ? (
          <Empty>No orders in this range.</Empty>
        ) : (
          <BarList label="Orders per hour" testId="hour-bars" bars={data.byHour.map((h) => ({ key: String(h.hour), label: hourLabel(h.hour), value: h.orders, text: h.orders }))} />
        )}
      </ReportSection>
    </>
  );
}

// 4. Payments and collections --------------------------------------------------------------------------

const METHOD_TEXT = { ...METHOD_LABEL, credit: "Account" };

export function PaymentsView({ data }: { data: PaymentsReport }) {
  const t = data.totals;
  return (
    <>
      <Totals>
        <Stat label="Collected" amount={t.collected} strong hint="Order payments and credit payments." testId="total-collected" />
        <Stat label="Cash expected in the drawer" amount={t.cashExpected} hint="Cash kept, after change." testId="total-cash" />
        <Stat label="Charged to accounts" amount={t.charged} hint="No money moved: not collected." />
        <Stat label="Adjustments" amount={t.adjustments} />
      </Totals>

      <ReportSection id="methods" title="Collections by method" keepTogether>
        {data.collectedByMethod.length === 0 ? (
          <Empty>No money was received in this range.</Empty>
        ) : (
          <Figures
            label="Collections by method"
            testId="payments-methods"
            rows={[
              ...data.collectedByMethod.map((m): [ReactNode, ReactNode, string] => [
                <>
                  {METHOD_TEXT[m.method]} <span className="text-sm text-muted print:text-[7pt]">({m.entries})</span>
                </>,
                <Money key={m.method} amount={m.amount} />,
                m.method,
              ]),
              [<strong key="t">Total collected</strong>, <Money key="total" amount={t.collected} />, "total"],
            ]}
          />
        )}
      </ReportSection>

      <ReportSection id="cash" title="Cash in the drawer by day" intro="Cash order payments and cash credit payments: what the drawer should hold at closing, before any float." keepTogether>
        {data.cashByDay.length === 0 ? (
          <Empty>No cash was received in this range.</Empty>
        ) : (
          <ResponsiveTable
            caption="Cash in the drawer by day"
            testId="cash-table"
            cards={data.cashByDay.map((c) => (
              <Card key={c.day} title={formatShortDay(c.day)} aside={<Money amount={c.cash} />} rows={[["Cash entries", c.entries]]} />
            ))}
          >
            <THead>
              <tr>
                <Th>Date</Th>
                <Th numeric>Cash entries</Th>
                <Th numeric>Cash expected</Th>
              </tr>
            </THead>
            <TBody>
              {data.cashByDay.map((c) => (
                <Tr key={c.day}>
                  <Td nowrap>{formatShortDay(c.day)}</Td>
                  <Td numeric>{c.entries}</Td>
                  <MoneyTd amount={c.cash} className="font-semibold" />
                </Tr>
              ))}
            </TBody>
            <TFoot>
              <Tr>
                <Td>Total</Td>
                <Td numeric />
                <MoneyTd amount={t.cashExpected} />
              </Tr>
            </TFoot>
          </ResponsiveTable>
        )}
      </ReportSection>

      <ReportSection id="entries" title="Entries by day, kind and method">
        {data.rows.length === 0 ? (
          <Empty>Nothing was recorded in this range.</Empty>
        ) : (
          <ResponsiveTable
            caption="Entries by day, kind and method"
            testId="entries-table"
            cards={data.rows.map((r) => (
              <Card
                key={`${r.day}-${r.kind}-${r.method}`}
                title={`${formatShortDay(r.day)}: ${KIND_LABEL[r.kind]}`}
                aside={<Money amount={r.amount} />}
                rows={[
                  ["Method", METHOD_TEXT[r.method]],
                  ["Entries", r.entries],
                ]}
              />
            ))}
          >
            <THead>
              <tr>
                <Th>Date</Th>
                <Th>Kind</Th>
                <Th>Method</Th>
                <Th numeric>Entries</Th>
                <Th numeric>Amount</Th>
              </tr>
            </THead>
            <TBody>
              {data.rows.map((r) => (
                <Tr key={`${r.day}-${r.kind}-${r.method}`}>
                  <Td nowrap>{formatShortDay(r.day)}</Td>
                  <Td>{KIND_LABEL[r.kind]}</Td>
                  <Td>{METHOD_TEXT[r.method]}</Td>
                  <Td numeric>{r.entries}</Td>
                  <MoneyTd amount={r.amount} />
                </Tr>
              ))}
            </TBody>
            <TFoot>
              <Tr>
                <Td>Total</Td>
                <Td colSpan={2}>Collected {formatPeso(t.collected)}, charged {formatPeso(t.charged)}</Td>
                <Td numeric>{t.entries}</Td>
                <Td />
              </Tr>
            </TFoot>
          </ResponsiveTable>
        )}
      </ReportSection>

      <ReportSection id="voided" title="Voided entries" intro="Listed here only; they are left out of every total above.">
        {data.voided.length === 0 ? (
          <Empty>No entries were voided in this range.</Empty>
        ) : (
          <ResponsiveTable
            caption="Voided entries"
            testId="voided-table"
            cards={data.voided.map((v) => (
              <Card
                key={v.id}
                title={
                  <>
                    {KIND_LABEL[v.kind]}, {METHOD_TEXT[v.method]}
                  </>
                }
                aside={<Money amount={v.amount} className="text-muted line-through" />}
                rows={[
                  ["Recorded", `${formatShortDay(manilaDay(v.recordedAt))}, ${formatTime(v.recordedAt)}`],
                  ["Customer", v.customerName],
                  ...(v.pickupNo !== null ? [["Order", `#${formatPickupNo(v.pickupNo)}`] as [ReactNode, ReactNode]] : []),
                  ...(v.referenceNo ? [["Reference", v.referenceNo] as [ReactNode, ReactNode]] : []),
                  ["Voided by", v.voidedByName ?? "Not recorded"],
                  ["Reason", v.voidReason],
                ]}
              />
            ))}
          >
            <THead>
              <tr>
                <Th>Recorded</Th>
                <Th>Order</Th>
                <Th>Customer</Th>
                <Th>Kind</Th>
                <Th>Method</Th>
                <Th>Reference</Th>
                <Th numeric>Amount</Th>
                <Th>Voided by</Th>
                <Th>Reason</Th>
              </tr>
            </THead>
            <TBody>
              {data.voided.map((v) => (
                <Tr key={v.id}>
                  <Td nowrap>
                    {formatShortDay(manilaDay(v.recordedAt))}, {formatTime(v.recordedAt)}
                  </Td>
                  <Td nowrap>
                    {v.orderCode && v.pickupNo !== null ? (
                      <Link href={`/staff/orders/${v.orderCode}`} prefetch={false} className={link}>
                        #{formatPickupNo(v.pickupNo)}
                      </Link>
                    ) : (
                      "None"
                    )}
                  </Td>
                  <Td>{v.customerName}</Td>
                  <Td>{KIND_LABEL[v.kind]}</Td>
                  <Td>{METHOD_TEXT[v.method]}</Td>
                  <Td className="break-all">{v.referenceNo ?? ""}</Td>
                  <Td numeric>
                    <Money amount={v.amount} className="text-muted line-through" />
                  </Td>
                  <Td>{v.voidedByName ?? "Not recorded"}</Td>
                  <Td>{v.voidReason}</Td>
                </Tr>
              ))}
            </TBody>
          </ResponsiveTable>
        )}
      </ReportSection>
    </>
  );
}

// 5. Credit balances -------------------------------------------------------------------------------

function sinceText(iso: string | null, days: number | null): string {
  if (!iso) return "None";
  const when = formatShortDay(manilaDay(iso));
  if (days === null) return when;
  return days === 0 ? `${when} (today)` : `${when} (${countText(days, "day")})`;
}

export function CreditView({ data }: { data: CreditReport }) {
  const t = data.totals;
  return (
    <>
      <Totals>
        <Stat label="Owed to the canteen" amount={t.outstanding} strong testId="total-outstanding" />
        <Stat label="Customers with a balance" value={t.customers} />
        <Stat label="Their credit limits" amount={t.limit} />
        <Stat label="Still available to them" amount={t.available} />
      </Totals>

      <ReportSection id="balances" title="Balances" intro="Payments pay off the oldest charges first, so the oldest unpaid charge is the first one not covered yet.">
        {data.rows.length === 0 ? (
          <Empty>Nobody owes the canteen anything right now.</Empty>
        ) : (
          <ResponsiveTable
            caption="Credit balances"
            testId="credit-table"
            cards={data.rows.map((r) => (
              <Card
                key={r.customerId}
                title={
                  <Link href={`/staff/customers/${r.customerId}`} prefetch={false} className={link}>
                    {r.customerName}
                  </Link>
                }
                aside={<Money amount={r.balance} />}
                rows={[
                  ["Account", r.status ? CREDIT_STATUS_LABEL[r.status] : "No credit account"],
                  ["Limit", <Money key="l" amount={r.limit} />],
                  ["Available", <Money key="a" amount={r.available} />],
                  ["Last payment", r.lastPaymentAt ? formatDate(r.lastPaymentAt) : "None"],
                  ["Oldest unpaid charge", sinceText(r.oldestUnpaidAt, r.oldestUnpaidDays)],
                ]}
              />
            ))}
          >
            <THead>
              <tr>
                <Th>Customer</Th>
                <Th>Account</Th>
                <Th numeric>Limit</Th>
                <Th numeric>Balance</Th>
                <Th numeric>Available</Th>
                <Th>Last payment</Th>
                <Th>Oldest unpaid charge</Th>
              </tr>
            </THead>
            <TBody>
              {data.rows.map((r) => (
                <Tr key={r.customerId}>
                  <Td>
                    <Link href={`/staff/customers/${r.customerId}`} prefetch={false} className={link}>
                      {r.customerName}
                    </Link>
                  </Td>
                  <Td>{r.status ? CREDIT_STATUS_LABEL[r.status] : "None"}</Td>
                  <MoneyTd amount={r.limit} />
                  <MoneyTd amount={r.balance} className="font-semibold" />
                  <MoneyTd amount={r.available} />
                  <Td nowrap>{r.lastPaymentAt ? formatShortDay(manilaDay(r.lastPaymentAt)) : "None"}</Td>
                  <Td nowrap>{sinceText(r.oldestUnpaidAt, r.oldestUnpaidDays)}</Td>
                </Tr>
              ))}
            </TBody>
            <TFoot>
              <Tr>
                <Td>Total</Td>
                <Td>{countText(t.customers, "customer")}</Td>
                <MoneyTd amount={t.limit} />
                <MoneyTd amount={t.outstanding} />
                <MoneyTd amount={t.available} />
                <Td />
                <Td />
              </Tr>
            </TFoot>
          </ResponsiveTable>
        )}
        <Footnote>Available = limit − balance − orders in progress that will be charged, and ₱0.00 for a suspended account.</Footnote>
      </ReportSection>
    </>
  );
}
