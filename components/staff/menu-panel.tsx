"use client";
/**
 * /staff/menu (§5.2): the availability panel for staff and admins. Every dish
 * (hidden ones too) with its state, a sold-out switch and a servings field,
 * filtered by category. Admins also get "Add dish", "Edit" and "Categories".
 *
 * Each row has two small forms on the same action: the switch (keeps the saved
 * servings) and the servings field with Save (keeps the switch). The database
 * decides the state: sold out when the switch is off or servings reach 0.
 */
import { Ban, CircleCheck, EyeOff, Pencil, Star, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useActionState, useId } from "react";
import { DishGlyph } from "@/components/menu/dish-glyph";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { cx } from "@/lib/cx";
import type { StaffCategory, StaffDish } from "@/lib/data/menu-staff";
import { IDLE, type FormAction } from "@/lib/forms";
import { GLYPHS } from "@/lib/menu/glyphs";
import type { AvailabilityState } from "@/lib/menu/types";
import { formatPeso } from "@/lib/money";

type Props = {
  dishes: StaffDish[];
  categories: StaffCategory[];
  /** the selected category slug, or "" for all */
  category: string;
  isAdmin: boolean;
  setAvailabilityAction: FormAction;
  /** where the filter links point ("/staff/menu") */
  basePath?: string;
};

const STATE: Record<AvailabilityState, { icon: typeof Ban; className: string }> = {
  available: { icon: CircleCheck, className: "bg-leaf-tint text-leaf" },
  low: { icon: TriangleAlert, className: "bg-amber-tint text-amber" },
  sold_out: { icon: Ban, className: "bg-chili-tint text-chili" },
};

export function AvailabilityChip({ availability, servingsLeft }: { availability: AvailabilityState; servingsLeft: number | null }) {
  const { icon: Icon, className } = STATE[availability];
  const word = availability === "sold_out" ? "Sold out" : availability === "low" ? `Only ${servingsLeft} left` : "Available";
  return (
    <span data-testid="availability-chip" data-state={availability} className={cx("inline-flex min-h-7 w-fit items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold whitespace-nowrap", className)}>
      <Icon aria-hidden className="size-4 shrink-0" strokeWidth={2.25} />
      {word}
    </span>
  );
}

export function MenuPanel({ dishes, categories, category, isAdmin, setAvailabilityAction, basePath = "/staff/menu" }: Props) {
  const soldOut = dishes.filter((d) => d.availability === "sold_out" && d.isActive).length;
  return (
    <div>
      {isAdmin && (
        <div className="mb-4 flex flex-wrap gap-2">
          <ButtonLink href="/staff/menu/new">Add dish</ButtonLink>
          <ButtonLink href="/staff/menu/categories" variant="secondary">
            Categories
          </ButtonLink>
        </div>
      )}
      <nav aria-label="Filter by category">
        <ul className="flex gap-2 overflow-x-auto pb-1">
          <li className="shrink-0">
            <FilterLink href={basePath} current={!category} label="All" />
          </li>
          {categories.map((c) => (
            <li key={c.id} className="shrink-0">
              <FilterLink href={`${basePath}?category=${c.slug}`} current={category === c.slug} label={c.name} icon={c.icon} />
            </li>
          ))}
        </ul>
      </nav>

      <p className="mt-4 text-muted" data-testid="sold-out-count">
        {soldOut === 0 ? "Nothing is sold out." : soldOut === 1 ? "1 dish is sold out." : `${soldOut} dishes are sold out.`}
      </p>

      {dishes.length === 0 ? (
        <p className="mt-4 rounded-xl bg-paper px-5 py-8 text-center text-muted shadow-1 ring-1 ring-line">
          {category ? "No dishes in this category yet." : "No dishes yet."}
          {isAdmin && (
            <>
              {" "}
              <Link href="/staff/menu/new" className="font-semibold text-red-deep underline underline-offset-4">
                Add the first dish
              </Link>
              .
            </>
          )}
        </p>
      ) : (
        <div className="mt-3 overflow-hidden rounded-xl bg-paper shadow-1 ring-1 ring-line">
          <div
            aria-hidden
            className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto] gap-4 border-b border-line px-5 py-3 text-sm font-semibold text-muted lg:grid"
          >
            <span>Dish</span>
            <span>Shown as</span>
            <span className="w-32">Sold-out switch</span>
            <span className={isAdmin ? "w-80" : "w-60"}>Servings left today</span>
          </div>
          <ul data-testid="staff-menu" className="divide-y divide-line">
            {dishes.map((d) => (
              <DishItem key={d.id} dish={d} isAdmin={isAdmin} action={setAvailabilityAction} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

type SwitchDish = Pick<StaffDish, "id" | "name" | "isAvailable" | "servingsLeft">;

/**
 * The sold-out switch as a tiny form on setAvailabilityAction: flips
 * is_available and keeps the saved servings. Used in the rows here and in the
 * board's quick sold-out drawer.
 */
export function SoldOutSwitchForm({
  dish,
  formAction,
  pending,
  className,
}: {
  dish: SwitchDish;
  formAction: (formData: FormData) => void;
  pending: boolean;
  className?: string;
}) {
  return (
    <form action={formAction} className={className}>
      <input type="hidden" name="dishId" value={dish.id} />
      <input type="hidden" name="available" value={String(!dish.isAvailable)} />
      <input type="hidden" name="servings" value={dish.servingsLeft === null ? "" : String(dish.servingsLeft)} />
      <button
        type="submit"
        role="switch"
        aria-checked={dish.isAvailable}
        aria-label={`${dish.name} on sale`}
        disabled={pending}
        className="flex min-h-11 items-center gap-2.5 rounded-lg pr-2 font-semibold disabled:opacity-60"
      >
        <span aria-hidden className={cx("relative h-7 w-12 shrink-0 rounded-full transition-colors", dish.isAvailable ? "bg-leaf" : "bg-line-strong")}>
          <span className={cx("absolute top-1 size-5 rounded-full bg-white shadow-1 transition-[left]", dish.isAvailable ? "left-6" : "left-1")} />
        </span>
        <span aria-hidden>{dish.isAvailable ? "On sale" : "Sold out"}</span>
      </button>
    </form>
  );
}

function FilterLink({ href, current, label, icon }: { href: string; current: boolean; label: string; icon?: StaffCategory["icon"] }) {
  const Icon = icon ? GLYPHS[icon].icon : null;
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cx(
        "flex min-h-11 items-center gap-1.5 rounded-full px-4 font-semibold whitespace-nowrap ring-1 ring-inset",
        current ? "bg-ink text-white ring-ink" : "bg-paper text-ink ring-line-strong hover:bg-canvas",
      )}
    >
      {Icon && <Icon aria-hidden className="size-4" />}
      {label}
    </Link>
  );
}

function DishItem({ dish, isAdmin, action }: { dish: StaffDish; isAdmin: boolean; action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const servingsId = useId();
  const servingsHint = `${servingsId}-hint`;
  const savedServings = dish.servingsLeft === null ? "" : String(dish.servingsLeft);
  const hidden = !dish.isActive || !dish.categoryActive;

  return (
    <li data-testid="staff-dish" data-state={dish.availability} className="px-4 py-4 lg:px-5">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto] lg:items-center lg:gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <DishGlyph icon={dish.categoryIcon} src={dish.thumbUrl} muted={dish.availability === "sold_out"} />
          <div className="min-w-0">
            <p className="font-semibold">
              {dish.name}
              {dish.isFeatured && (
                <Star aria-label="Featured" className="ml-1.5 inline size-4 -translate-y-px fill-current text-amber" />
              )}
            </p>
            <p className="text-sm text-muted">
              {dish.categoryName}, <span className="tabular-nums">{formatPeso(dish.price)}</span>
            </p>
            {hidden && (
              <p className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-muted">
                <EyeOff aria-hidden className="size-4" />
                {dish.isActive ? "Category hidden from the menu" : "Hidden from the menu"}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 lg:contents">
        <AvailabilityChip availability={dish.availability} servingsLeft={dish.servingsLeft} />

        {/* the switch: flips is_available, keeps the saved servings */}
        <SoldOutSwitchForm dish={dish} formAction={formAction} pending={pending} className="lg:w-32" />
        </div>

        {/* servings: empty = not counted; keeps the switch */}
        <div className={cx("flex items-end gap-2", isAdmin ? "lg:w-80" : "lg:w-60")}>
          <form action={formAction} className="flex items-end gap-2">
            <input type="hidden" name="dishId" value={dish.id} />
            <input type="hidden" name="available" value={String(dish.isAvailable)} />
            <div>
              <label htmlFor={servingsId} className="block text-sm font-semibold lg:sr-only">
                Servings left today<span className="sr-only">, {dish.name}</span>
              </label>
              <input
                key={savedServings}
                id={servingsId}
                name="servings"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                defaultValue={savedServings}
                placeholder="Not counted"
                aria-describedby={servingsHint}
                className="mt-1 block min-h-11 w-32 rounded-lg bg-paper px-3 text-base tabular-nums ring-1 ring-line-strong ring-inset placeholder:text-muted lg:mt-0"
              />
              <span id={servingsHint} className="sr-only">
                Leave empty when servings aren&apos;t counted.
              </span>
            </div>
            <button type="submit" disabled={pending} className={buttonClass("secondary")}>
              Save
            </button>
          </form>
          {isAdmin && (
            <Link href={`/staff/menu/${dish.id}`} className={buttonClass("ghost", "md", "px-3")}>
              <Pencil aria-hidden className="size-4" />
              Edit
              <span className="sr-only"> {dish.name}</span>
            </Link>
          )}
        </div>
      </div>
      {state.status !== "idle" && state.message && (
        <p role={state.status === "error" ? "alert" : "status"} className={cx("mt-2 text-sm font-medium", state.status === "error" ? "text-chili" : "text-leaf")}>
          {state.fieldErrors?.servings ?? state.message}
        </p>
      )}
    </li>
  );
}
