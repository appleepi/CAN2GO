"use client";
/**
 * The dashboard at the top of /staff (FR-06, US-06, §5.8): today so far, from
 * staff_dashboard(). Kept compact so the board stays the main thing: phones
 * show two figures (orders and sales today; the queue is on the board's
 * tabs) and "More figures" opens the rest; tablets and desktops show every
 * tile, in two rows: the orders, then the money. Numbers in Big Shoulders (§11). The figures are
 * as of the page load (they refresh with the page, e.g. after a hand-over).
 */
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { formatPeso } from "@/lib/money";
import { METHOD_LABEL } from "@/lib/orders/payment";
import type { Dashboard } from "@/lib/reports/types";
import { formatTime } from "@/lib/time";

type TileProps = { label: string; children: ReactNode; hint?: ReactNode; secondary?: boolean; open: boolean; testId?: string };

function Tile({ label, children, hint, secondary, open, testId }: TileProps) {
  return (
    <li
      className={cx("min-w-0 bg-paper px-3 py-2", secondary && !open && "hidden md:block")}
      data-testid={testId}
    >
      <p className="truncate text-sm text-muted">{label}</p>
      <p className="font-display text-2xl leading-tight font-extrabold tabular-nums md:text-xl lg:text-2xl">{children}</p>
      {hint && <div className="text-sm leading-snug text-muted">{hint}</div>}
    </li>
  );
}

const peso = (amount: string) => formatPeso(amount);

export function DashboardTiles({ data, initialOpen = false }: { data: Dashboard; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const soldOut = data.soldOut.names.slice(0, 3).join(", ") + (data.soldOut.count > 3 ? `, and ${data.soldOut.count - 3} more` : "");
  return (
    <section aria-labelledby="today-title" data-testid="dashboard">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="today-title" className="font-semibold">
          Today so far
        </h2>
        <p className="text-sm text-muted">
          As of {formatTime(data.now)}.{" "}
          <Link href="/staff/reports/sales" prefetch={false} className="font-semibold text-red-deep underline underline-offset-4">
            Reports
          </Link>
        </p>
      </div>
      {/* two rows on tablets and desktops: the orders, then the money. One resting
          panel split by hairlines (the 1 px gaps show the line colour), not ten
          separate cards: the figures are for reading; the order cards below are
          the raised things to act on (D-104). */}
      <ul id="dashboard-tiles" className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line shadow-1 ring-1 ring-line md:grid-cols-5">
        <Tile label="Orders today" open={open} testId="tile-orders">
          {data.ordersToday}
        </Tile>
        <Tile label="In the queue" open={open} secondary hint={`${data.new} new, ${data.preparing} preparing`} testId="tile-queue">
          {data.inQueue}
        </Tile>
        <Tile label="Ready, waiting" open={open} secondary testId="tile-ready">
          {data.ready}
        </Tile>
        <Tile label="Picked up" open={open} secondary hint={`${data.cancelled} cancelled`} testId="tile-picked-up">
          {data.pickedUp}
        </Tile>
        <Tile label="Average wait" open={open} secondary hint="Placed to ready" testId="tile-wait">
          {data.avgWaitMinutes === null ? "None yet" : `${data.avgWaitMinutes} min`}
        </Tile>
        <Tile label="Sales today" open={open} hint="Picked-up orders" testId="tile-sales">
          {peso(data.salesToday)}
        </Tile>
        <Tile
          label="Collected today"
          open={open}
          secondary
          testId="tile-collected"
          hint={
            data.collectedByMethod.length === 0 ? (
              "Nothing yet"
            ) : (
              <ul aria-label="Collected by method">
                {data.collectedByMethod.map((m) => (
                  <li key={m.method} className="flex justify-between gap-2 tabular-nums">
                    <span className="truncate">{METHOD_LABEL[m.method]}</span>
                    <span>{peso(m.amount)}</span>
                  </li>
                ))}
              </ul>
            )
          }
        >
          {peso(data.collectedToday)}
        </Tile>
        <Tile label="Charged to accounts" open={open} secondary hint="Not collected yet" testId="tile-charged">
          {peso(data.chargedToday)}
        </Tile>
        <Tile label="Credit outstanding" open={open} secondary hint="All customers" testId="tile-credit">
          {peso(data.creditOutstanding)}
        </Tile>
        <Tile
          label="Sold out now"
          open={open}
          secondary
          testId="tile-sold-out"
          hint={
            data.soldOut.count === 0 ? (
              "Everything is available"
            ) : (
              <Link href="/staff/menu" className="line-clamp-2 underline-offset-4 hover:underline">
                {soldOut}
              </Link>
            )
          }
        >
          {data.soldOut.count}
        </Tile>
      </ul>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="dashboard-tiles"
        onClick={() => setOpen((o) => !o)}
        className="mt-1 inline-flex min-h-11 items-center gap-1 font-semibold text-red-deep md:hidden"
      >
        {open ? "Fewer figures" : "More figures"}
        <ChevronDown aria-hidden className={cx("size-5 transition-transform", open && "rotate-180")} />
      </button>
    </section>
  );
}
