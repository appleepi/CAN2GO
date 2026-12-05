/**
 * The picture on an empty order (D-107): three category glyphs on their
 * food-palette wells, set like dishes waiting on a tray. Decoration only.
 */
import { GLYPHS } from "@/lib/menu/glyphs";
import type { GlyphKey } from "@/lib/menu/types";
import { cx } from "@/lib/cx";

const TRAY: { key: GlyphKey; tilt: string }[] = [
  { key: "breakfast", tilt: "-rotate-6 translate-y-1" },
  { key: "rice", tilt: "z-10 -mx-2 scale-110" },
  { key: "drinks", tilt: "rotate-6 translate-y-1" },
];

export function EmptyOrderArt() {
  return (
    <div aria-hidden className="mb-4 flex justify-center">
      {TRAY.map(({ key, tilt }) => {
        const { icon: Icon, tone } = GLYPHS[key];
        return (
          <span key={key} className={cx("flex size-14 items-center justify-center rounded-2xl shadow-2 ring-4 ring-paper", tone.bg, tone.fg, tilt)}>
            <Icon className="size-7" strokeWidth={1.75} />
          </span>
        );
      })}
    </div>
  );
}
