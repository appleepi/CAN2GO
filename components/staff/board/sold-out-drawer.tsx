"use client";
/**
 * The board's quick sold-out panel (§5.5): every dish on the menu with the
 * same sold-out switch as /staff/menu (setAvailabilityAction ->
 * set_dish_availability), and a filter box to find a dish fast. Servings and
 * the rest stay on /staff/menu.
 */
import { Ban } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { AvailabilityChip, SoldOutSwitchForm } from "@/components/staff/menu-panel";
import type { StaffDish } from "@/lib/data/menu-staff";
import { cx } from "@/lib/cx";
import { IDLE, type FormAction } from "@/lib/forms";

type Props = { dishes: StaffDish[]; action: FormAction; initialOpen?: boolean };

export function SoldOutDrawer({ dishes, action, initialOpen = false }: Props) {
  const [open, setOpen] = useState(initialOpen);
  const [filter, setFilter] = useState("");
  const onMenu = dishes.filter((d) => d.isActive && d.categoryActive);
  const soldOut = onMenu.filter((d) => d.availability === "sold_out").length;
  const shown = onMenu.filter((d) => d.name.toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} data-testid="sold-out-button">
        <Ban aria-hidden className="size-4" />
        Sold out
        {soldOut > 0 && (
          <span className="rounded-full bg-chili px-1.5 text-sm leading-5 text-white tabular-nums">
            {soldOut}
            <span className="sr-only"> dishes sold out</span>
          </span>
        )}
      </Button>
      {open && (
        <Dialog
          title="Sold out"
          description="Switch a dish off when it runs out. Open menus update within 30 seconds."
          onClose={() => setOpen(false)}
          placement="drawer"
          testId="sold-out-drawer"
        >
          <label htmlFor="dish-filter" className="block text-sm font-semibold">
            Find a dish
          </label>
          <input
            id="dish-filter"
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="e.g. adobo"
            className="mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base ring-1 ring-line-strong ring-inset placeholder:text-muted"
          />
          <ul className="mt-3 divide-y divide-line">
            {shown.map((d) => (
              <SoldOutRow key={d.id} dish={d} action={action} />
            ))}
            {shown.length === 0 && <li className="py-6 text-center text-muted">No dish matches.</li>}
          </ul>
          <p className="mt-4 text-sm">
            <Link href="/staff/menu" className="font-semibold text-red-deep underline underline-offset-4">
              Servings and the full menu list
            </Link>
          </p>
        </Dialog>
      )}
    </>
  );
}

function SoldOutRow({ dish, action }: { dish: StaffDish; action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <li data-testid="sold-out-row" className="py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{dish.name}</p>
          <AvailabilityChip availability={dish.availability} servingsLeft={dish.servingsLeft} />
        </div>
        <SoldOutSwitchForm dish={dish} formAction={formAction} pending={pending} className="shrink-0" />
      </div>
      {state.status === "error" && state.message && (
        <p role="alert" className={cx("mt-1 text-sm font-medium text-chili")}>
          {state.message}
        </p>
      )}
    </li>
  );
}
