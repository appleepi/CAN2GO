/**
 * The brand (D-108). Customers see BBC Cafe: the cafe's own logo, used as an
 * image (brand/bbc/, made from the owner's JPG by scripts/brand/make-bbc-assets.py;
 * nothing is redrawn). CAN2GO, the ordering system, appears in small type
 * beside it ("Order ahead with CAN2GO", the footer, the staff side).
 *
 * - `BbcLogo`: the "BBCafe" wordmark (header sizes) or the lockup with the
 *   "BREW. BITE. CONNECT. | EST. 2025 CSU MAIN" box (large sizes only: its
 *   words are about 1/20 of the logo's height). `tone="ink"` is the inverted
 *   version for the ink header and board: cream letters, the same red.
 * - `SystemName`: "CAN2GO" in Big Shoulders, for the staff header.
 */
import Image from "next/image";
import { BRAND } from "@/lib/brand";
import { cx } from "@/lib/cx";

type Tone = "light" | "ink";

const FILES = {
  wordmark: { light: "/brand/bbc-wordmark.webp", ink: "/brand/bbc-wordmark-on-ink.webp", width: 420, height: 153 },
  lockup: { light: "/brand/bbc-lockup.webp", ink: "/brand/bbc-lockup-on-ink.webp", width: 720, height: 296 },
} as const;

type BbcLogoProps = {
  tone?: Tone;
  variant?: keyof typeof FILES;
  /** set the height (h-*); the width follows */
  className?: string;
  /** "" when a labelled link already names it */
  alt?: string;
  /** the header logo is above the fold: load it at once (Next 16: `loading`, not `priority`) */
  eager?: boolean;
};

export function BbcLogo({ tone = "light", variant = "wordmark", className, alt = BRAND.name, eager }: BbcLogoProps) {
  const file = FILES[variant];
  return (
    <Image
      src={file[tone]}
      width={file.width}
      height={file.height}
      alt={alt}
      // Already sized for the screen (3x the largest use); no optimiser round trip.
      unoptimized
      loading={eager ? "eager" : "lazy"}
      className={cx("w-auto shrink-0 select-none", className ?? "h-9")}
      draggable={false}
    />
  );
}

/** "CAN2GO", the ordering system's name, set small (staff header, footers). */
export function SystemName({ tone = "light", className }: { tone?: Tone; className?: string }) {
  return (
    <span className={cx("font-display leading-none font-extrabold tracking-wide", tone === "ink" ? "text-white" : "text-ink", className)}>
      {BRAND.system}
    </span>
  );
}
