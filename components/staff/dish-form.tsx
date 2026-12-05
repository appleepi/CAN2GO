"use client";
/**
 * /staff/menu/new and /staff/menu/[id] (admin, §5.2): a dish's name,
 * category, price, description, photo, "Today's specials", whether it shows on
 * the menu, and its place in the list. Dishes are never deleted: untick
 * "Show on the menu" to hide one.
 *
 * The photo is resized in the browser (960 px + a 320 px thumbnail, WebP) and
 * uploaded to the menu-photos bucket with the admin's session before the form
 * is saved; the form then sends only the two storage paths.
 */
import { ImagePlus, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/auth/auth-layout";
import { DishGlyph } from "@/components/menu/dish-glyph";
import { CheckboxField } from "@/components/ui/checkbox-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { TextArea } from "@/components/ui/text-area";
import { TextField } from "@/components/ui/text-field";
import type { DishEdit, StaffCategory } from "@/lib/data/menu-staff";
import { IDLE, type FormAction } from "@/lib/forms";
import { ACCEPTED_TYPES } from "@/lib/images/resize";
import { uploadDishPhoto } from "@/lib/images/upload";

type Props = {
  /** null for a new dish */
  dish: DishEdit | null;
  categories: StaffCategory[];
  action: FormAction;
};

type Photo = { photoPath: string; thumbPath: string; previewUrl: string | null } | null;

export function DishForm({ dish, categories, action }: Props) {
  const [state, formAction] = useActionState(action, IDLE);
  const v = state.status === "error" ? (state.values ?? {}) : {};
  const e = state.fieldErrors ?? {};
  const [photo, setPhoto] = useState<Photo>(
    dish?.photoPath && dish.thumbPath ? { photoPath: dish.photoPath, thumbPath: dish.thumbPath, previewUrl: dish.photoUrl } : null,
  );
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [name, setName] = useState(v.name ?? dish?.name ?? "");
  const [description, setDescription] = useState(v.description ?? dish?.description ?? "");
  const categoryIcon = categories.find((c) => c.id === (v.categoryId ?? dish?.categoryId))?.icon ?? "general";

  async function onFile(file: File | undefined) {
    if (!file) return;
    setPhotoError(null);
    setUploading(true);
    const result = await uploadDishPhoto(file);
    setUploading(false);
    if (!result.ok) {
      setPhotoError(result.message);
      return;
    }
    setPhoto({ photoPath: result.photoPath, thumbPath: result.thumbPath, previewUrl: URL.createObjectURL(file) });
  }

  return (
    <form action={formAction} noValidate className="max-w-2xl">
      <FormMessage status={state.status} message={state.message} />
      {dish && <input type="hidden" name="id" value={dish.id} />}
      <input type="hidden" name="photoPath" value={photo?.photoPath ?? ""} />
      <input type="hidden" name="thumbPath" value={photo?.thumbPath ?? ""} />

      <div className="space-y-5 rounded-xl bg-paper p-5 shadow-1 ring-1 ring-line">
        <div>
          <TextField
            label="Dish name"
            name="name"
            required
            maxLength={60}
            value={name}
            onChange={(ev) => setName(ev.target.value)}
            error={e.name}
          />
          <p className="mt-1 text-right text-sm text-muted tabular-nums">{name.length}/60</p>
        </div>

        <div>
          <label htmlFor="dish-category" className="block text-sm font-semibold">
            Category
          </label>
          <select
            id="dish-category"
            name="categoryId"
            defaultValue={v.categoryId ?? dish?.categoryId ?? ""}
            aria-invalid={e.categoryId ? true : undefined}
            className="mt-1.5 block min-h-11 w-full rounded-lg bg-paper px-3 text-base ring-1 ring-line-strong ring-inset"
          >
            <option value="" disabled>
              Choose a category
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.isActive ? "" : " (hidden)"}
              </option>
            ))}
          </select>
          {e.categoryId && <p className="mt-1.5 text-sm font-medium text-chili">{e.categoryId}</p>}
        </div>

        <TextField
          label="Price (₱)"
          name="price"
          inputMode="decimal"
          autoComplete="off"
          placeholder="75.00"
          hint="From ₱0.01 to ₱9,999.99. Orders already placed keep the price they were placed at."
          defaultValue={v.price ?? dish?.price ?? ""}
          error={e.price}
          className="sm:max-w-xs"
        />

        <div>
          <TextArea
            label="Description (optional)"
            name="description"
            rows={2}
            maxLength={160}
            value={description}
            onChange={(ev) => setDescription(ev.target.value)}
            error={e.description}
          />
          <p className="mt-1 text-right text-sm text-muted tabular-nums">{description.length}/160</p>
        </div>

        <fieldset>
          <legend className="text-sm font-semibold">Photo (optional)</legend>
          <p className="mt-0.5 text-sm text-muted">JPEG, PNG or WebP up to 5 MB. It is resized on this device before upload. Without a photo, the menu shows the category&apos;s glyph.</p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <DishGlyph icon={categoryIcon} src={photo?.previewUrl} size="tile" className="w-40" />
            <div className="flex flex-col gap-2">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-paper px-4 font-semibold text-ink ring-1 ring-line-strong ring-inset hover:bg-canvas has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus">
                <ImagePlus aria-hidden className="size-5" />
                {photo ? "Choose another photo" : "Choose a photo"}
                <input
                  type="file"
                  accept={ACCEPTED_TYPES.join(",")}
                  className="sr-only"
                  disabled={uploading}
                  onChange={(ev) => {
                    void onFile(ev.target.files?.[0]);
                    ev.target.value = "";
                  }}
                />
              </label>
              {photo && (
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg px-4 font-semibold text-chili hover:bg-chili-tint"
                >
                  <Trash2 aria-hidden className="size-4" />
                  Remove the photo
                </button>
              )}
            </div>
          </div>
          <p role="status" className="mt-2 text-sm">
            {uploading && <span className="text-muted">Preparing and uploading the photo…</span>}
            {photoError && <span className="font-medium text-chili">{photoError}</span>}
            {e.photo && <span className="font-medium text-chili">{e.photo}</span>}
          </p>
        </fieldset>

        <div className="space-y-1">
          <CheckboxField
            name="active"
            label="Show on the menu (untick to hide the dish; dishes are never deleted)"
            defaultChecked={v.name !== undefined ? v.active === "on" : (dish?.isActive ?? true)}
          />
          <CheckboxField
            name="featured"
            label="Feature it in Today's specials"
            defaultChecked={v.name !== undefined ? v.featured === "on" : (dish?.isFeatured ?? false)}
          />
        </div>

        <TextField
          label="Place in the list"
          name="sortOrder"
          inputMode="numeric"
          hint="Lower numbers come first within the category (e.g. 10, 20, 30)."
          defaultValue={v.sortOrder ?? String(dish?.sortOrder ?? 0)}
          error={e.sortOrder}
          className="sm:max-w-xs"
        />

        <SubmitButton size="lg" pendingLabel="Saving…" disabled={uploading}>
          {dish ? "Save changes" : "Add dish"}
        </SubmitButton>
      </div>
    </form>
  );
}
