"use client";
/**
 * /staff/menu/categories (admin, §5.2): rename, reorder, change the glyph of,
 * hide or add a category. Categories are hidden, never deleted; a hidden
 * category hides its dishes from the menu.
 */
import { useActionState, useId, useState } from "react";
import { GLYPHS } from "@/lib/menu/glyphs";
import { GLYPH_KEYS, type GlyphKey } from "@/lib/menu/types";
import type { StaffCategory } from "@/lib/data/menu-staff";
import { cx } from "@/lib/cx";
import { IDLE, type FormAction } from "@/lib/forms";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { SubmitButton } from "@/components/ui/submit-button";

type Props = { categories: StaffCategory[]; action: FormAction };

export function CategoriesEditor({ categories, action }: Props) {
  return (
    <div className="space-y-6">
      <ul data-testid="categories" className="divide-y divide-line rounded-xl bg-paper shadow-1 ring-1 ring-line">
        {categories.map((c) => (
          <li key={c.id} className="px-4 py-4 lg:px-5">
            <CategoryForm category={c} action={action} />
          </li>
        ))}
      </ul>
      <section aria-labelledby="add-category" className="rounded-xl bg-paper px-4 py-4 shadow-1 ring-1 ring-line lg:px-5">
        <h2 id="add-category" className="text-lg font-semibold">
          Add a category
        </h2>
        <div className="mt-3">
          <CategoryForm category={null} action={action} nextSortOrder={(categories.at(-1)?.sortOrder ?? 0) + 10} />
        </div>
      </section>
    </div>
  );
}

function CategoryForm({ category, action, nextSortOrder = 0 }: { category: StaffCategory | null; action: FormAction; nextSortOrder?: number }) {
  const [state, formAction] = useActionState(action, IDLE);
  const v = state.status === "error" ? (state.values ?? {}) : {};
  const e = state.fieldErrors ?? {};
  const [icon, setIcon] = useState<GlyphKey>((v.icon as GlyphKey) ?? category?.icon ?? "general");
  const id = useId();
  const Icon = GLYPHS[icon].icon;

  return (
    <form action={formAction} noValidate>
      {category && <input type="hidden" name="id" value={category.id} />}
      <div className="grid items-end gap-3 sm:grid-cols-[auto_minmax(0,2fr)_minmax(0,1.6fr)_7rem] lg:grid-cols-[auto_minmax(0,2fr)_minmax(0,1.6fr)_7rem_auto_auto]">
        <span aria-hidden className="hidden size-11 items-center justify-center rounded-lg bg-well text-ink sm:flex">
          <Icon className="size-5" />
        </span>
        <div>
          <label htmlFor={`${id}-name`} className="block text-sm font-semibold">
            Name
          </label>
          <input
            id={`${id}-name`}
            name="name"
            maxLength={40}
            defaultValue={v.name ?? category?.name ?? ""}
            aria-invalid={e.name ? true : undefined}
            className={cx("mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base ring-1 ring-inset", e.name ? "ring-2 ring-chili" : "ring-line-strong")}
          />
        </div>
        <div>
          <label htmlFor={`${id}-icon`} className="block text-sm font-semibold">
            Glyph
          </label>
          <select
            id={`${id}-icon`}
            name="icon"
            value={icon}
            onChange={(ev) => setIcon(ev.target.value as GlyphKey)}
            className="mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base ring-1 ring-line-strong ring-inset"
          >
            {GLYPH_KEYS.map((key) => (
              <option key={key} value={key}>
                {GLYPHS[key].label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-sort`} className="block text-sm font-semibold">
            Order
          </label>
          <input
            id={`${id}-sort`}
            name="sortOrder"
            inputMode="numeric"
            maxLength={4}
            defaultValue={v.sortOrder ?? String(category?.sortOrder ?? nextSortOrder)}
            className="mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base tabular-nums ring-1 ring-line-strong ring-inset"
          />
        </div>
        <CheckboxField
          name="active"
          label="Shown"
          defaultChecked={v.name !== undefined ? v.active === "on" : (category?.isActive ?? true)}
          className="sm:col-span-2 lg:col-span-1"
        />
        <SubmitButton variant={category ? "secondary" : "primary"} pendingLabel="Saving…">
          {category ? "Save" : "Add category"}
        </SubmitButton>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 text-sm">
        {category && (
          <span className="text-muted">
            {category.dishCount === 1 ? "1 dish" : `${category.dishCount} dishes`}
          </span>
        )}
        {state.status !== "idle" && state.message && (
          <span role={state.status === "error" ? "alert" : "status"} className={cx("font-medium", state.status === "error" ? "text-chili" : "text-leaf")}>
            {e.name ?? e.sortOrder ?? e.icon ?? state.message}
          </span>
        )}
      </div>
    </form>
  );
}
