/**
 * Category glyphs (§11 "a menu board, not a photo grid"): shown instead of a
 * photo, since a canteen rarely has good food photos. The keys are stored in
 * categories.icon; the icons are lucide-react.
 */
import {
  CirclePlus,
  CookingPot,
  CupSoda,
  EggFried,
  IceCreamBowl,
  Sandwich,
  Soup,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { GLYPH_KEYS, type GlyphKey } from "./types";

/**
 * Each glyph has a colour from the food palette (D-107, recoloured from the
 * cafe's lounge and stalls in D-108: mango, wood, kiwi, orange, coffee, pink):
 * `fg` for the glyph on paper or on its tint, `bg` for its tinted well.
 * Category identity only, never a status. Full class names so Tailwind finds them.
 */
export type GlyphTone = { fg: string; bg: string };

export const GLYPHS: Record<GlyphKey, { icon: LucideIcon; label: string; tone: GlyphTone }> = {
  breakfast: { icon: EggFried, label: "Breakfast (fried egg)", tone: { fg: "text-mango", bg: "bg-mango-tint" } },
  rice: { icon: CookingPot, label: "Rice meals (pot)", tone: { fg: "text-wood", bg: "bg-wood-tint" } },
  noodles: { icon: Soup, label: "Noodles (bowl)", tone: { fg: "text-kiwi", bg: "bg-kiwi-tint" } },
  snacks: { icon: Sandwich, label: "Snacks (sandwich)", tone: { fg: "text-orange", bg: "bg-orange-tint" } },
  drinks: { icon: CupSoda, label: "Drinks (cup)", tone: { fg: "text-coffee", bg: "bg-coffee-tint" } },
  desserts: { icon: IceCreamBowl, label: "Desserts (sundae)", tone: { fg: "text-pink", bg: "bg-pink-tint" } },
  addons: { icon: CirclePlus, label: "Add-ons (plus)", tone: { fg: "text-leaf", bg: "bg-leaf-tint" } },
  general: { icon: Utensils, label: "General (spoon and fork)", tone: { fg: "text-muted", bg: "bg-muted-tint" } },
};

/** A glyph key from the database, or "general" for anything unknown. */
export function toGlyphKey(value: unknown): GlyphKey {
  return (GLYPH_KEYS as readonly unknown[]).includes(value) ? (value as GlyphKey) : "general";
}
