/**
 * A dish's picture: the thumbnail when there is a photo, otherwise the
 * category's glyph on a well in the category's colour (D-107; §11: the design
 * works without photos).
 */
import { GLYPHS } from "@/lib/menu/glyphs";
import type { GlyphKey } from "@/lib/menu/types";
import { cx } from "@/lib/cx";

type Props = {
  icon: GlyphKey;
  /** the photo or thumbnail URL, when the dish has one */
  src?: string | null;
  /** row = 44 px square; tile = the specials strip; sheet = the dish sheet's header */
  size?: "row" | "tile" | "sheet";
  muted?: boolean;
  /** light = on paper (rows, the sheet); board = on the ink specials tiles (D-106): only the sold-out look differs */
  tone?: "light" | "board";
  className?: string;
};

const BOX = {
  row: "size-11 rounded-lg",
  tile: "h-24 w-full rounded-lg",
  sheet: "h-44 w-full rounded-xl sm:h-56",
} as const;

const ICON = { row: "size-5", tile: "size-9", sheet: "size-14" } as const;

/** Sold out: a grey well on paper, a faint one on the ink board. Otherwise the category's own colours (D-107). */
const OFF = { light: "bg-muted-tint text-muted", board: "bg-white/5 text-white/50" } as const;

export function DishGlyph({ icon, src, size = "row", muted = false, tone = "light", className }: Props) {
  if (src) {
    return (
      // Photos are already resized in the browser (960 / 320 px WebP), so next/image adds nothing here.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className={cx(BOX[size], "shrink-0 bg-canvas object-cover", muted && "opacity-60 grayscale", className)}
      />
    );
  }
  const { icon: Icon, tone: colours } = GLYPHS[icon];
  return (
    <span
      aria-hidden
      className={cx(
        BOX[size],
        "flex shrink-0 items-center justify-center",
        muted ? OFF[tone] : cx(colours.bg, colours.fg),
        className,
      )}
    >
      <Icon className={ICON[size]} strokeWidth={1.75} />
    </span>
  );
}
