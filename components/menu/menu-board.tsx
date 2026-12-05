"use client";
/**
 * The menu on the home page (§5.2, §11): search, sticky category chips,
 * *Today's specials* (featured dishes), then the list grouped by category.
 * Tapping a dish opens the dish sheet. The chips and the search are plain
 * links and a GET form, so the server filters (menu_list) and they work
 * before the page's JavaScript has loaded.
 */
import { Search, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { useCart } from "@/components/order/cart-context";
import { ScrollRow } from "@/components/ui/scroll-row";
import { usePinned } from "@/components/ui/use-pinned";
import { buttonClass } from "@/components/ui/button";
import { cx } from "@/lib/cx";
import { GLYPHS } from "@/lib/menu/glyphs";
import type { CartLimits, MenuCategory, MenuDish } from "@/lib/menu/types";
import { formatPeso } from "@/lib/money";
import { DishGlyph } from "./dish-glyph";
import { DishSheet } from "./dish-sheet";
import { MenuRow } from "./menu-row";
import { useRefreshWhileVisible } from "./use-refresh-while-visible";

type Props = {
  categories: MenuCategory[];
  dishes: MenuDish[];
  limits: CartLimits;
  /** what the list is filtered by (from the URL) */
  search: string;
  category: string;
  /** where the chips and the search form point ("/" on the real page) */
  basePath?: string;
  /** refresh availability on focus and every 30 s (off in /dev/ui) */
  live?: boolean;
  /** open this dish's sheet on load (/dev/ui only) */
  initialDishId?: string | null;
};

function hrefFor(basePath: string, params: Record<string, string>) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function MenuBoard({ categories, dishes, limits, search, category, basePath = "/", live = true, initialDishId = null }: Props) {
  const [cart, setCart] = useCart();
  const [openId, setOpenId] = useState<string | null>(initialDishId);
  const [announcement, setAnnouncement] = useState("");
  useRefreshWhileVisible(live);
  const chipsRef = useRef<HTMLElement>(null);
  const chipsPinned = usePinned(chipsRef, 64); // top-16

  const openDish = dishes.find((d) => d.id === openId) ?? null;
  const qtyInCart = new Map(cart.lines.map((l) => [l.dishId, l.qty]));
  const filtered = Boolean(search || category);
  const specials = filtered ? [] : dishes.filter((d) => d.isFeatured);
  const groups = categories
    .filter((c) => !category || c.slug === category)
    .map((c) => ({ category: c, dishes: dishes.filter((d) => d.categoryId === c.id) }))
    // while searching, only the categories with a match
    .filter((g) => !search || g.dishes.length > 0);
  const unknownCategory = Boolean(category) && groups.length === 0 && !search;

  return (
    <div>
      {/* The search slab straddles the bottom edge of the menu board (MenuHero, D-106). */}
      <form action={basePath} role="search" className="relative z-10 -mt-7 flex gap-2 rounded-xl bg-paper p-2 shadow-3 ring-1 ring-line">
        {category && <input type="hidden" name="category" value={category} />}
        <label htmlFor="menu-search" className="sr-only">
          Search the menu
        </label>
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
          <input
            id="menu-search"
            name="q"
            type="search"
            defaultValue={search}
            maxLength={60}
            placeholder="Search the menu"
            className="block min-h-11 w-full rounded-lg bg-paper pr-3 pl-10 text-base ring-1 ring-line-strong ring-inset placeholder:text-muted"
          />
        </div>
        {/* secondary: the one filled action on the menu is the order bar (D-104, Taste) */}
        <button type="submit" className={buttonClass("secondary")}>
          Search
        </button>
      </form>

      {/* Pinned under the header (top-16) it turns into a paper bar across the
          whole width (cqw: the shell's <main> is the container) with the shadow. */}
      <nav
        ref={chipsRef}
        aria-label="Categories"
        data-pinned={chipsPinned ? "" : undefined}
        className={cx(
          "sticky top-16 z-20 mx-[calc(50%-50cqw)] mt-3 transition-[background-color,box-shadow] duration-150",
          chipsPinned ? "bg-paper shadow-2" : "bg-canvas",
        )}
      >
        <div className="mx-auto max-w-3xl md:px-4">
          <ScrollRow className="gap-2 px-4 py-2 md:px-0">
            <li className="shrink-0">
              <Chip href={hrefFor(basePath, { q: search })} current={!category} label="All" />
            </li>
            {categories.map((c) => (
              <li key={c.id} className="shrink-0">
                <Chip href={hrefFor(basePath, { category: c.slug, q: search })} current={category === c.slug} label={c.name} icon={c.icon} />
              </li>
            ))}
          </ScrollRow>
        </div>
      </nav>

      {search && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
          <span>
            Results for <strong className="font-semibold text-ink">&ldquo;{search}&rdquo;</strong>
          </span>
          <Link href={hrefFor(basePath, { category })} className="inline-flex min-h-11 items-center gap-1 font-semibold text-red-deep underline-offset-4 hover:underline">
            <X aria-hidden className="size-4" />
            Clear search
          </Link>
        </p>
      )}

      {specials.length > 0 && (
        <section aria-labelledby="specials-heading" className="mt-5">
          <h2 id="specials-heading" className="font-display text-2xl font-extrabold">
            Today&apos;s specials
          </h2>
          {/* Specials are chalked on the board (D-106): ink tiles, stub-yellow
              glyph and price in the signage face, like the canteen's own board. */}
          <ScrollRow data-testid="specials" className="-mx-4 mt-2 gap-3 px-4 pt-1 pb-4 md:mx-0 md:px-0">
            {specials.map((d) => (
              <li key={d.id} className="w-40 shrink-0">
                <button
                  type="button"
                  onClick={() => setOpenId(d.id)}
                  aria-haspopup="dialog"
                  className="board lift flex w-full flex-col rounded-xl p-2 text-left shadow-2"
                >
                  <DishGlyph icon={d.categoryIcon} src={d.thumbUrl} size="tile" tone="board" muted={d.availability === "sold_out"} />
                  <span className="mt-2.5 line-clamp-2 min-h-12 px-1 font-semibold">{d.name}</span>
                  {d.availability === "sold_out" ? (
                    <span className="px-1 pb-1 font-semibold text-white/75">Sold out</span>
                  ) : (
                    <span className="px-1 pb-0.5 font-display text-2xl font-extrabold text-stub tabular-nums">{formatPeso(d.price)}</span>
                  )}
                </button>
              </li>
            ))}
          </ScrollRow>
        </section>
      )}

      <div className="mt-5 space-y-8">
        {groups.map(({ category: c, dishes: list }) => (
          <section key={c.id} aria-labelledby={`cat-${c.slug}`} data-testid="menu-category">
            <CategoryHeading id={`cat-${c.slug}`} name={c.name} icon={c.icon} />
            {list.length === 0 ? (
              <p className="mt-2 rounded-lg bg-paper px-4 py-5 text-muted shadow-1 ring-1 ring-line">Nothing in this category today.</p>
            ) : (
              <ul className="mt-2 rounded-xl bg-paper px-4 shadow-1 ring-1 ring-line">
                {list.map((d) => (
                  <MenuRow key={d.id} dish={d} inCart={qtyInCart.get(d.id)} onSelect={setOpenId} />
                ))}
              </ul>
            )}
          </section>
        ))}
        {search && groups.length === 0 && (
          <div data-testid="no-results" className="rounded-xl bg-paper px-5 py-8 text-center shadow-1 ring-1 ring-line">
            <p className="text-lg">No dishes match &ldquo;{search}&rdquo;.</p>
            <Link href={basePath} className="mt-2 inline-flex min-h-11 items-center font-semibold text-red-deep underline-offset-4 hover:underline">
              Show the whole menu
            </Link>
          </div>
        )}
        {unknownCategory && (
          <div className="rounded-xl bg-paper px-5 py-8 text-center shadow-1 ring-1 ring-line">
            <p className="text-lg">Nothing in this category today.</p>
            <Link href={basePath} className="mt-2 inline-flex min-h-11 items-center font-semibold text-red-deep underline-offset-4 hover:underline">
              Show the whole menu
            </Link>
          </div>
        )}
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {openDish && (
        <DishSheet
          key={openDish.id}
          dish={openDish}
          cart={cart}
          limits={limits}
          onCartChange={setCart}
          onClose={(message) => {
            setOpenId(null);
            if (message) setAnnouncement(message);
          }}
        />
      )}
    </div>
  );
}

function Chip({ href, current, label, icon }: { href: string; current: boolean; label: string; icon?: MenuCategory["icon"] }) {
  const glyph = icon ? GLYPHS[icon] : null;
  const Icon = glyph?.icon;
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={current ? "page" : undefined}
      className={cx(
        "flex min-h-11 items-center gap-1.5 rounded-full px-4 font-semibold whitespace-nowrap ring-1 ring-inset",
        current ? "bg-ink text-white shadow-2 ring-ink" : "bg-paper text-ink shadow-1 ring-line-strong hover:bg-canvas",
      )}
    >
      {/* the category's own colour on the chip (D-107); white on the current chip */}
      {Icon && <Icon aria-hidden className={cx("size-4", !current && glyph?.tone.fg)} strokeWidth={2.25} />}
      {label}
    </Link>
  );
}

/** A section of the menu: the category's glyph once, then its name in the signage face (D-106). */
function CategoryHeading({ id, name, icon }: { id: string; name: string; icon: MenuCategory["icon"] }) {
  const { icon: Icon, tone } = GLYPHS[icon];
  return (
    <h2 id={id} className="flex items-center gap-2.5 font-display text-2xl font-extrabold">
      <span aria-hidden className={cx("flex size-9 shrink-0 items-center justify-center rounded-full", tone.bg, tone.fg)}>
        <Icon className="size-5" strokeWidth={2} />
      </span>
      {name}
    </h2>
  );
}
