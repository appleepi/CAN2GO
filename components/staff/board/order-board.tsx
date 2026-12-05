"use client";
/**
 * The order board at /staff (§5.5, FR-04, US-04): columns New (Placed),
 * Preparing and Ready, sorted by pickup time (ASAP = when it was placed), and
 * a collapsible Done today (picked up and cancelled). Phones get tabs instead
 * of columns. Live: Realtime with the 10 s polling fallback
 * (use-live-board.ts). A new order slides in, can chime (a switch, off by
 * default: browsers need a tap before they allow sound) and shows in the tab
 * title as "(2) New orders". The toolbar has the Pause online ordering
 * switch and the quick sold-out panel. The slot on top is for the Phase 6
 * dashboard tiles.
 */
import { Bell, BellOff, Clock, Flame } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LiveBadge } from "@/components/order/live-badge";
import { Notice } from "@/components/ui/notice";
import type { StaffActionResult } from "@/lib/actions/board";
import type { StaffDish } from "@/lib/data/menu-staff";
import { cx } from "@/lib/cx";
import type { FormAction } from "@/lib/forms";
import type { CanteenStatus } from "@/lib/menu/types";
import { formatPeso } from "@/lib/money";
import { arrivedIds, BOARD_COLUMNS, boardTitle, groupBoard, type BoardColumn } from "@/lib/orders/board";
import { BOARD_POLL_MS, type LiveMode } from "@/lib/orders/live-connection";
import { formatPickupNo } from "@/lib/orders/status";
import type { StaffOrder } from "@/lib/orders/types";
import { formatDate } from "@/lib/time";
import type { OpenDialog, StaffOrderActionSet } from "../orders/order-actions";
import { BoardCard } from "./board-card";
import { createChime, type Chime } from "./chime";
import { PauseControl } from "./pause-control";
import { SoldOutDrawer } from "./sold-out-drawer";
import { useLiveBoard } from "./use-live-board";

type Preview = {
  /** the phone tab to show */
  tab?: Exclude<BoardColumn, "done">;
  highlightIds?: string[];
  doneOpen?: boolean;
  dialog?: { orderId: string } & OpenDialog;
  mode?: LiveMode;
  soldOutOpen?: boolean;
  pauseOpen?: boolean;
};

type Props = {
  initialOrders: StaffOrder[];
  /** the canteen day ("2026-12-01") */
  day: string;
  /** canteen_now() when the page was made */
  now: string;
  status: CanteenStatus;
  dishes: StaffDish[];
  actions: StaffOrderActionSet;
  pauseAction: FormAction;
  availabilityAction: FormAction;
  /** the dashboard tiles above the board (§5.8) */
  dashboard?: ReactNode;
  /** fixtures only: no Realtime or polling, a fixed clock and these states */
  preview?: Preview;
};

const COLUMN_ICON = { new: Clock, preparing: Flame, ready: Bell } as const;
const EMPTY: Record<Exclude<BoardColumn, "done">, string> = {
  new: "No new orders.",
  preparing: "Nothing is being prepared.",
  ready: "Nothing is waiting for pickup.",
};

export function OrderBoard({ initialOrders, day, now, status, dishes, actions, pauseAction, availabilityAction, dashboard, preview }: Props) {
  const { orders, mode } = useLiveBoard(initialOrders, day, !preview);
  const columns = groupBoard(orders);
  const [tab, setTab] = useState<Exclude<BoardColumn, "done">>(preview?.tab ?? "new");
  const [highlight, setHighlight] = useState<ReadonlySet<string>>(() => new Set(preview?.highlightIds ?? []));
  const [chimeOn, setChimeOn] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string; receiptCode?: string } | null>(null);
  const clock = useClock(now, !preview);
  const chime = useRef<Chime | null>(null);
  const chimeOnRef = useRef(chimeOn);
  const previous = useRef(orders);

  // New orders: highlight them, chime (if switched on) and say so.
  useEffect(() => {
    const arrived = arrivedIds(previous.current, orders);
    previous.current = orders;
    if (arrived.length === 0) return;
    setHighlight((h) => new Set([...h, ...arrived]));
    const numbers = orders.filter((o) => arrived.includes(o.id)).map((o) => `#${formatPickupNo(o.pickupNo)}`);
    setMessage({ tone: "success", text: `New order ${numbers.join(", ")}.` });
    if (chimeOnRef.current) chime.current?.play();
  }, [orders]);

  // The tab title: "(2) New orders".
  const newCount = columns.new.length;
  // Next.js may write the page's own <title> after this runs (streamed
  // metadata), so the board puts its title back whenever the head changes.
  useEffect(() => {
    const wanted = boardTitle(newCount);
    const before = setDocumentTitle(wanted);
    const observer = new MutationObserver(() => {
      if (document.title !== wanted) setDocumentTitle(wanted);
    });
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      observer.disconnect();
      setDocumentTitle(before);
    };
  }, [newCount]);

  useEffect(() => () => chime.current?.close(), []);

  function toggleChime() {
    const next = !chimeOn;
    setChimeOn(next);
    chimeOnRef.current = next;
    if (next) {
      chime.current ??= createChime();
      chime.current.unlock(); // the tap allows sound, and plays it once so staff hear the level
    }
  }

  const onResult = useCallback((result: StaffActionResult, order: StaffOrder) => {
    const change = result.ok && result.changeDue ? ` Change: ${formatPeso(result.changeDue)}.` : "";
    setMessage({
      tone: result.ok ? "success" : "error",
      text: result.ok ? `${result.message}${change}` : `#${formatPickupNo(order.pickupNo)}: ${result.message}`,
      receiptCode: result.ok ? result.receiptCode : undefined,
    });
    if (result.ok) setHighlight((h) => (h.has(order.id) ? new Set([...h].filter((id) => id !== order.id)) : h));
  }, []);

  const card = (o: StaffOrder) => (
    <li key={o.id}>
      <BoardCard
        order={o}
        now={clock}
        actions={actions}
        onResult={onResult}
        highlight={highlight.has(o.id) && o.status === "pending"}
        initialDialog={preview?.dialog?.orderId === o.id ? preview.dialog : undefined}
      />
    </li>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 pt-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-extrabold">Order board</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-muted">
            <span>{formatDate(`${day}T04:00:00Z`)}</span>
            <LiveBadge mode={preview?.mode ?? mode} pollSeconds={BOARD_POLL_MS / 1000} />
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button
            type="button"
            role="switch"
            aria-checked={chimeOn}
            onClick={toggleChime}
            data-testid="chime-switch"
            className="flex min-h-11 items-center gap-2 rounded-lg px-2 font-semibold hover:bg-canvas"
          >
            {chimeOn ? <Bell aria-hidden className="size-5 text-leaf" /> : <BellOff aria-hidden className="size-5 text-muted" />}
            {chimeOn ? "Chime on" : "Chime off"}
            <span className="sr-only"> for new orders</span>
          </button>
          <PauseControl
            paused={status.state === "paused"}
            message={status.state === "paused" ? status.message : null}
            action={pauseAction}
            initialOpen={preview?.pauseOpen}
          />
          <SoldOutDrawer dishes={dishes} action={availabilityAction} initialOpen={preview?.soldOutOpen} />
        </div>
      </div>

      {status.state === "paused" && (
        <Notice tone="error" className="mt-4">
          Online ordering is paused{status.message ? `: “${status.message}”` : "."} Orders already placed stay here.
        </Notice>
      )}

      {/* the dashboard tiles ("Today so far", §5.8): under the page heading, above the columns */}
      {dashboard && <div data-slot="dashboard" className="mt-5">{dashboard}</div>}

      <p role="status" aria-live="polite" data-testid="board-message" className={cx("mt-3 min-h-6 font-medium", message?.tone === "error" ? "text-chili" : "text-leaf")}>
        {message?.text}
        {message?.receiptCode && (
          <>
            {" "}
            <Link href={`/staff/orders/${message.receiptCode}/receipt`} className="font-semibold underline underline-offset-4">
              Print receipt
            </Link>
          </>
        )}
      </p>

      {/* phones: tabs instead of columns */}
      <div role="tablist" aria-label="Orders by status" className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-well p-1 inset-shadow-well md:hidden">
        {BOARD_COLUMNS.filter((c) => c.id !== "done").map((c) => {
          const id = c.id as Exclude<BoardColumn, "done">;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`column-${id}`}
              onClick={() => setTab(id)}
              className={cx("min-h-11 rounded-lg font-semibold", tab === id ? "bg-ink text-white shadow-2" : "text-ink hover:bg-paper hover:shadow-1")}
            >
              {c.title} <span className="tabular-nums">({columns[id].length})</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 grid gap-4 md:mt-2 md:grid-cols-3">
        {BOARD_COLUMNS.filter((c) => c.id !== "done").map((c) => {
          const id = c.id as Exclude<BoardColumn, "done">;
          const Icon = COLUMN_ICON[id];
          return (
            <section
              key={id}
              id={`column-${id}`}
              role="tabpanel"
              aria-labelledby={`heading-${id}`}
              data-testid={`column-${id}`}
              className={cx("min-w-0 md:block", tab === id ? "block" : "hidden")}
            >
              <h2 id={`heading-${id}`} className="flex items-center gap-2 px-1 pb-2 text-lg font-semibold max-md:sr-only">
                <Icon aria-hidden className="size-5" />
                {c.title}
                <span className="ml-auto rounded-full bg-paper px-2 text-base tabular-nums shadow-1 ring-1 ring-line">{columns[id].length}</span>
              </h2>
              {columns[id].length === 0 ? (
                <p className="rounded-xl px-3 py-8 text-center text-muted">{EMPTY[id]}</p>
              ) : (
                <ul className="space-y-3">{columns[id].map(card)}</ul>
              )}
            </section>
          );
        })}
      </div>

      {/* The summary is the resting bar; opened, the done cards sit on the canvas
          below it, not inside another card (D-104). */}
      <details open={preview?.doneOpen} data-testid="done-today" className="group mt-6">
        <summary className="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl bg-paper px-4 text-lg font-semibold shadow-1 ring-1 ring-line">
          Done today <span className="tabular-nums text-muted">({columns.done.length})</span>
          <span className="ml-auto text-base font-medium text-red-deep group-open:hidden">Show</span>
          <span className="ml-auto hidden text-base font-medium text-red-deep group-open:inline">Hide</span>
        </summary>
        {columns.done.length === 0 ? (
          <p className="px-4 pt-3 text-muted">Nothing picked up or cancelled yet today.</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{columns.done.map(card)}</ul>
        )}
      </details>
    </div>
  );
}

/** Sets the browser tab's title; returns the one it replaced. */
function setDocumentTitle(title: string): string {
  const before = document.title;
  document.title = title;
  return before;
}

/** "Now" for the cards' ages: the server's time, moving on every 30 s in the browser. */
function useClock(serverNow: string, ticking: boolean): number {
  const [clock, setClock] = useState(() => Date.parse(serverNow));
  useEffect(() => {
    if (!ticking) return;
    const offset = Date.parse(serverNow) - Date.now();
    const id = setInterval(() => setClock(Date.now() + offset), 30_000);
    return () => clearInterval(id);
  }, [serverNow, ticking]);
  return clock;
}
