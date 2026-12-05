/**
 * The colour tokens of plan §11, as data: for the /dev/ui gallery and for the
 * unit test that checks app/globals.css uses the same values and that every
 * text pair meets WCAG contrast. Components use the Tailwind classes
 * (bg-leaf, text-ink ...), never these hex values.
 */

export type ColorToken = { name: string; hex: string; role: string };

export const COLOR_TOKENS: ColorToken[] = [
  // BBC Cafe theme (D-108): the logo's cream, ink and red; the space's wood
  // slats and banana leaves; the lounge's yellow, orange and pink.
  { name: "ink", hex: "#1F1F1F", role: "Text; the header and menu board (the logo's black)" },
  { name: "muted", hex: "#5A5243", role: "Secondary text" },
  { name: "canvas", hex: "#EEE3C7", role: "Page background: the logo's cream" },
  { name: "paper", hex: "#FFFCF5", role: "Cards, sheets, tables (warm white, one step above the cream)" },
  { name: "white", hex: "#FFFFFF", role: "Text on red, leaf, chili and ink" },
  { name: "well", hex: "#E5D8B6", role: "Sunken areas: segmented tabs" },
  { name: "line", hex: "#E8DEC6", role: "Dividers" },
  { name: "line-strong", hex: "#8A7F6C", role: "Input borders (non-text, 3:1)" },
  { name: "red", hex: "#FD3333", role: "The logo's red: logo, large type and marks on ink; never small text" },
  { name: "red-deep", hex: "#BF1D24", role: "Actions: buttons (white text), links, current nav item" },
  { name: "red-deeper", hex: "#9A171C", role: "Pressed and hover" },
  { name: "stub", hex: "#FFCA3A", role: "The ticket and the Ready moment (the lounge's yellow); never text on light" },
  { name: "slat", hex: "#C47A2C", role: "Wood slats: decoration on ink only" },
  { name: "focus", hex: "#1F5FD6", role: "Focus ring (2 px + offset); stub yellow on the ink board" },
  { name: "amber", hex: "#7A4D00", role: "Placed chip text; paused" },
  { name: "amber-tint", hex: "#FFF1CC", role: "Placed chip background" },
  { name: "achuete", hex: "#A63A0A", role: "Preparing chip text" },
  { name: "achuete-tint", hex: "#FDEDE4", role: "Preparing chip background" },
  { name: "leaf", hex: "#2E6A1F", role: "Banana leaf: Ready, success, switches that are on" },
  { name: "leaf-tint", hex: "#E2EFD3", role: "Ready chip background; success notices" },
  { name: "muted-tint", hex: "#DDD5C4", role: "Picked up chip background; disabled" },
  { name: "chili", hex: "#A3231A", role: "Cancelled chip; errors; destructive buttons" },
  { name: "chili-tint", hex: "#FDE6E1", role: "Cancelled chip and error background" },
  // The food palette (D-107, recoloured in D-108 from the cafe's lounge and
  // stalls): category identity only (glyphs, chips, the specials wells), never
  // a status. Each deep hue meets 4.5:1 on its tint and on paper.
  { name: "mango", hex: "#765000", role: "Breakfast glyph (the yellow beanbag)" },
  { name: "mango-tint", hex: "#FFE7A3", role: "Breakfast well" },
  { name: "wood", hex: "#8A4512", role: "Rice meals glyph (the slat wall)" },
  { name: "wood-tint", hex: "#F7DDBF", role: "Rice meals well" },
  { name: "kiwi", hex: "#48661A", role: "Noodles glyph (the kiwi cushion)" },
  { name: "kiwi-tint", hex: "#E3F0C6", role: "Noodles well" },
  { name: "orange", hex: "#A33D00", role: "Snacks glyph (the orange beanbag)" },
  { name: "orange-tint", hex: "#FFDDC4", role: "Snacks well" },
  { name: "coffee", hex: "#6B4430", role: "Drinks glyph (Dear Coffee)" },
  { name: "coffee-tint", hex: "#EBDCCF", role: "Drinks well" },
  { name: "pink", hex: "#A8155E", role: "Desserts glyph (the pink beanbag, Bubbly Babe Cakes)" },
  { name: "pink-tint", hex: "#FFD9EA", role: "Desserts well" },
];

/** The elevation scale (D-104), for the /dev/ui gallery: Tailwind `shadow-<name>` / `inset-shadow-well`. */
export const ELEVATION_LEVELS = [
  { name: "inset-shadow-well", role: "Sunken: segmented tabs (on bg-well)" },
  { name: "shadow-1", role: "Resting: lists, tables, forms, info tiles, secondary buttons" },
  { name: "shadow-2", role: "Raised: specials, board cards, the headline report figure" },
  { name: "shadow-3", role: "Lifted: hover on raised cards, the scrolled header, menus, toasts" },
  { name: "shadow-4", role: "Modal: dialogs and sheets" },
] as const;

export type ColorPair = { label: string; fg: string; bg: string; min: number };

/** Every text/background pair the UI uses, with the WCAG minimum it must meet. */
export const COLOR_PAIRS: ColorPair[] = [
  { label: "ink on paper", fg: "ink", bg: "paper", min: 4.5 },
  { label: "ink on canvas", fg: "ink", bg: "canvas", min: 4.5 },
  { label: "ink on well (segmented tabs)", fg: "ink", bg: "well", min: 4.5 },
  { label: "ink on muted-tint (ASAP pill)", fg: "ink", bg: "muted-tint", min: 4.5 },
  { label: "muted on well", fg: "muted", bg: "well", min: 4.5 },
  { label: "muted on paper", fg: "muted", bg: "paper", min: 4.5 },
  { label: "muted on canvas", fg: "muted", bg: "canvas", min: 4.5 },
  { label: "white on red-deep (buttons)", fg: "white", bg: "red-deep", min: 4.5 },
  { label: "white on red-deeper (pressed)", fg: "white", bg: "red-deeper", min: 4.5 },
  { label: "red-deep on canvas (links)", fg: "red-deep", bg: "canvas", min: 4.5 },
  { label: "red-deep on paper (links)", fg: "red-deep", bg: "paper", min: 4.5 },
  { label: "red on ink (large lettering, marks)", fg: "red", bg: "ink", min: 3 },
  { label: "leaf on canvas (status line: open)", fg: "leaf", bg: "canvas", min: 4.5 },
  { label: "leaf on paper (success text)", fg: "leaf", bg: "paper", min: 4.5 },
  { label: "white on leaf (Ready stamp, done steps)", fg: "white", bg: "leaf", min: 4.5 },
  { label: "amber on paper (status line: paused)", fg: "amber", bg: "paper", min: 4.5 },
  { label: "chili on paper (field errors)", fg: "chili", bg: "paper", min: 4.5 },
  { label: "chili on canvas (errors on the page)", fg: "chili", bg: "canvas", min: 4.5 },
  { label: "white on ink (header, selected chips)", fg: "white", bg: "ink", min: 4.5 },
  { label: "ink on stub (the ticket)", fg: "ink", bg: "stub", min: 4.5 },
  { label: "stub on ink (prices on the board)", fg: "stub", bg: "ink", min: 4.5 },
  { label: "leaf disc on stub (Ready stamp, non-text)", fg: "leaf", bg: "stub", min: 3 },
  { label: "slat on ink (wood strip, non-text)", fg: "slat", bg: "ink", min: 3 },
  { label: "Placed chip", fg: "amber", bg: "amber-tint", min: 4.5 },
  ...(["mango", "wood", "kiwi", "orange", "coffee", "pink"] as const).flatMap((c) => [
    { label: `${c} glyph on its tint`, fg: c, bg: `${c}-tint`, min: 4.5 },
    { label: `${c} glyph on paper (chips)`, fg: c, bg: "paper", min: 4.5 },
    { label: `${c} tint well on ink (specials)`, fg: `${c}-tint`, bg: "ink", min: 3 },
  ]),
  { label: "Preparing chip", fg: "achuete", bg: "achuete-tint", min: 4.5 },
  { label: "Ready chip", fg: "leaf", bg: "leaf-tint", min: 4.5 },
  { label: "Picked up chip", fg: "muted", bg: "muted-tint", min: 4.5 },
  { label: "Cancelled chip", fg: "chili", bg: "chili-tint", min: 4.5 },
  { label: "white on chili (destructive)", fg: "white", bg: "chili", min: 4.5 },
  { label: "focus ring on paper", fg: "focus", bg: "paper", min: 3 },
  { label: "focus ring on canvas", fg: "focus", bg: "canvas", min: 3 },
  { label: "focus ring on well", fg: "focus", bg: "well", min: 3 },
  { label: "stub focus ring on ink (the board)", fg: "stub", bg: "ink", min: 3 },
  { label: "line-strong on paper (input border)", fg: "line-strong", bg: "paper", min: 3 },
  { label: "line-strong on canvas", fg: "line-strong", bg: "canvas", min: 3 },
];

export function tokenHex(name: string): string {
  const token = COLOR_TOKENS.find((t) => t.name === name);
  if (!token) throw new Error(`Unknown colour token: ${name}`);
  return token.hex;
}

/** WCAG 2.x relative luminance of a #RRGGBB colour. */
export function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #RRGGBB colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
