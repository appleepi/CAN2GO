/**
 * Building blocks for the reports (FR-06, §5.8, §11 "table-first on desktop,
 * cards on phones, print styles for reports"): totals, sections, dense tables
 * that fit A4 portrait when printed (12 mm margins: about 700 px of paper),
 * stacked cards for phones, and a small CSS bar list. Presentational only:
 * every figure comes from the SQL report functions.
 *
 * On screen below 768 px a report shows cards instead of a table; tablets and
 * desktops show the table. In print the table always shows (8 pt, tighter
 * padding, wrapping text instead of cutting columns), the header repeats on
 * every page and rows don't split across pages.
 */
import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";

/** A peso amount in tabular figures: ₱1,234.00. */
export function Money({ amount, className }: { amount: string; className?: string }) {
  return <span className={cx("tabular-nums whitespace-nowrap", className)}>{formatPeso(amount)}</span>;
}

// Totals ---------------------------------------------------------------------------------------------

export function Totals({ children, label = "Totals" }: { children: ReactNode; label?: string }) {
  return (
    <section aria-label={label} className="mb-6 print:mb-4">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4 print:gap-2" data-testid="report-totals">
        {children}
      </ul>
    </section>
  );
}

type StatProps = { label: string; amount?: string; value?: ReactNode; hint?: ReactNode; strong?: boolean; testId?: string };

/** One total: money (`amount`) or a count/text (`value`). `strong` = the report's headline figure. */
export function Stat({ label, amount, value, hint, strong, testId }: StatProps) {
  return (
    <li
      className={cx(
        "min-w-0 rounded-xl p-3 ring-1 sm:p-4 print:rounded-md print:p-2",
        strong ? "bg-ink text-white shadow-2 ring-ink print:bg-paper print:text-ink" : "bg-paper shadow-1 ring-line",
      )}
      data-testid={testId}
    >
      <p className={cx("text-sm print:text-[8pt]", strong ? "text-white/85 print:text-muted" : "text-muted")}>{label}</p>
      {/* shrinks with the screen so ₱18,265.00 fits half a 360 px phone; 1.75rem from about 510 px up */}
      <p className="mt-1 text-[length:clamp(1.125rem,5.5vw,1.75rem)] leading-tight font-semibold tabular-nums print:text-[12pt]">
        {amount !== undefined ? <Money amount={amount} /> : value}
      </p>
      {hint && <p className={cx("mt-1 text-sm print:text-[7pt]", strong ? "text-white/85 print:text-muted" : "text-muted")}>{hint}</p>}
    </li>
  );
}

// Sections -------------------------------------------------------------------------------------------

/** keepTogether: a short section that moves to the next printed page whole instead of splitting. */
export function ReportSection({ id, title, intro, children, keepTogether }: { id: string; title: string; intro?: ReactNode; children: ReactNode; keepTogether?: boolean }) {
  return (
    <section aria-labelledby={`${id}-title`} className={cx("mb-8 min-w-0 print:mb-4", keepTogether && "print:break-inside-avoid")} data-testid={`section-${id}`}>
      <h2 id={`${id}-title`} className="text-lg font-semibold print:break-after-avoid print:text-[11pt]">
        {title}
      </h2>
      {intro && <p className="mt-0.5 max-w-prose-sm text-sm text-muted print:max-w-none print:break-after-avoid print:text-[8pt]">{intro}</p>}
      <div className="mt-3 print:mt-1.5">{children}</div>
    </section>
  );
}

/** The message instead of an empty table. */
export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl bg-paper px-4 py-6 text-center text-muted shadow-1 ring-1 ring-line print:p-2 print:text-[8pt]" data-testid="report-empty">
      {children}
    </p>
  );
}

// Tables (tablets, desktops and print) ----------------------------------------------------------------

/** A table for 768 px and up, and always in print. `cards` is what phones see instead. */
export function ResponsiveTable({ caption, cards, children, testId }: { caption: string; cards: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <>
      <div
        role="region"
        aria-label={caption}
        tabIndex={0}
        className="hidden overflow-x-auto rounded-xl bg-paper shadow-1 ring-1 ring-line md:block print:block print:overflow-visible print:rounded-none print:ring-0"
        data-testid="report-table-box"
      >
        <table className="w-full border-collapse text-left text-sm print:text-[8pt]" data-testid={testId}>
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </div>
      <ul className="space-y-2 md:hidden print:hidden" aria-label={caption} data-testid={testId ? `${testId}-cards` : undefined}>
        {cards}
      </ul>
    </>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return <thead className="bg-canvas text-sm text-muted print:table-header-group print:bg-paper print:text-[7pt] print:text-ink">{children}</thead>;
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody className="divide-y divide-line">{children}</tbody>;
}

export function TFoot({ children }: { children: ReactNode }) {
  return <tfoot className="border-t-2 border-ink bg-canvas font-semibold print:table-row-group print:bg-paper">{children}</tfoot>;
}

export function Tr({ children, className }: { children: ReactNode; className?: string }) {
  return <tr className={cx("align-top break-inside-avoid", className)}>{children}</tr>;
}

type CellProps = { numeric?: boolean; nowrap?: boolean };

export function Th({ numeric, nowrap, className, ...props }: ThHTMLAttributes<HTMLTableCellElement> & CellProps) {
  return (
    <th
      scope="col"
      className={cx("px-3 py-2 font-semibold print:border-b print:border-ink print:px-1 print:py-1", numeric && "text-right", nowrap && "whitespace-nowrap", className)}
      {...props}
    />
  );
}

export function Td({ numeric, nowrap, className, ...props }: TdHTMLAttributes<HTMLTableCellElement> & CellProps) {
  return <td className={cx("px-3 py-2 print:px-1 print:py-0.5", numeric && "text-right tabular-nums whitespace-nowrap", nowrap && "whitespace-nowrap", className)} {...props} />;
}

/** A money cell; ₱0.00 is shown muted so the real figures stand out. */
export function MoneyTd({ amount, className }: { amount: string; className?: string }) {
  return (
    <Td numeric className={className}>
      <Money amount={amount} className={cx(Number(amount) === 0 && "text-muted")} />
    </Td>
  );
}

// Cards (phones) -------------------------------------------------------------------------------------

/** One stacked row on a phone: a title line and label/value pairs. */
export function Card({ title, aside, rows, className }: { title: ReactNode; aside?: ReactNode; rows: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <li className={cx("rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 font-semibold">{title}</p>
        {aside && <div className="shrink-0 font-semibold tabular-nums">{aside}</div>}
      </div>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        {rows.map(([label, value], i) => (
          <div key={i} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

// A small bar list (orders per hour, top dishes): no chart library ------------------------------------

export type Bar = { key: string; label: ReactNode; value: number; text: ReactNode };

/** Each bar's length is its value against the largest one. The numbers are written out too. */
export function BarList({ bars, label, testId }: { bars: Bar[]; label: string; testId?: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <ul aria-label={label} className="space-y-2 rounded-xl bg-paper p-4 shadow-1 ring-1 ring-line print:space-y-1 print:p-0 print:ring-0" data-testid={testId}>
      {bars.map((b) => (
        <li key={b.key} className="grid grid-cols-[minmax(0,7rem)_1fr_3rem] items-center gap-3 text-sm print:text-[8pt] sm:grid-cols-[minmax(0,12rem)_1fr_3rem]">
          <span className="truncate">{b.label}</span>
          <span className="h-3 rounded-full bg-muted-tint [print-color-adjust:exact]" aria-hidden>
            <span className="block h-3 rounded-full bg-red-deep [print-color-adjust:exact]" style={{ width: `${Math.round((b.value / max) * 100)}%` }} />
          </span>
          <span className="text-right font-semibold tabular-nums">{b.text}</span>
        </li>
      ))}
    </ul>
  );
}

export function Footnote({ children }: { children: ReactNode }) {
  return <p className="mt-2 max-w-prose-sm text-sm text-muted print:max-w-none print:text-[7pt]">{children}</p>;
}
