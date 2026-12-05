# Design audit: depth and the category chips (D-104, D-105)

**Date:** 27 Nov 2026 · **Owner's feedback** on the live menu (screenshot at about 900 px wide): (1) "What is this cut?": the category chip row was clipped mid-word ("Des…") with a grey browser scrollbar under it; (2) "The UI is too flat, add more depth". The owner asked for the pass to be checked with Taste and Impeccable and approved downloading both from npm for it.

**Binding direction:** plan §11 stays: the stub-yellow claim-stub ticket is the one bold element; everything else is quiet (canvas, ink, leaf-green actions); status = icon + word; no gradients, glass or purple. Depth is added as an elevation scale by hierarchy (plan §11 "Elevation").

**Tools and how they were run**
- **Taste** (offline skill files, `/tmp/skillpkgs/taste/package/skills/taste/`): `redesign` with `AUDIT_DEPTH=structural` (colour contrast, spacing, type scale, hierarchy, alignment), `PRESERVATION=balanced`, `SCOPE=system`; `default` for the anti-slop rules (one primary action, one accent, spacing scale, borders as a last resort, at most two shadow levels, labelled icons). The frontend-design skill (`/mnt/skills/public/frontend-design`) was applied as well (vary elevation by hierarchy, avoid the identical-card SaaS kit).
- **Impeccable** 4.11.1 detector (`impeccable detect`, run as `node /tmp/skillpkgs/impeccable/package/cli/bin/cli.js detect …` from the repo), **telemetry off** (`impeccable telemetry off`; status confirmed). Only the detector was used; its findings were interpreted against its own one-line advice. The detector was checked first on a deliberately bad page (it reported gradient text, side tabs, a kicker, tiny text and a cream background), so "0 findings" means clean, not "not run".
- **Before** = HEAD `08ad99b`, exported with `git archive` to `/tmp/can2go-before` (own `node_modules`); **after** = the working tree. Both scanned the same way: the source (`app components lib`) and URL scans at **1280×800 and 360×740** of `/`, `/cart` and 26 `/dev/ui` screens, against `next dev` on 127.0.0.1 with placeholder Supabase values (so `/` shows the menu's fail-soft state; the gallery screens carry the real layouts with fixture data).
  - Key screens (`docs/design-audit/impeccable-before.txt`, `impeccable-after.txt`): `/`, `/cart`, menu, menu sheet, cart, checkout, order (Preparing, Ready), My orders, staff board, board hand-over dialog, staff orders, staff payments, sales report, top-dishes report.
  - Extra screens (`impeccable-extra-before.txt`, `impeccable-extra-after.txt`): board with *Done today* open, account and staff customer with unpaid orders, the Ready toast, staff menu, staff customer, staff order, checkout on credit, record credit payment, menu search, activity log, orders report, credit report.
- Screenshots: before `/tmp/can2go-shots/base/base-*.png`; after `/tmp/can2go-shots/depth-*.png` (360, 768, 1280 px).

## 1. Impeccable: before and after

| Scope | Before: primary | Before: advisory | After: primary | After: advisory |
|---|---|---|---|---|
| Key screens (15 pages × 2 viewports) | 10 | 0 | 0 | 0 |
| Extra screens (13 pages × 2 viewports) | 12 | 0 | 0 | 0 |
| **Total** | **22** | **0** | **0** | **0** |
| Source scan `app components lib` | 0 | 0 | 0 | 0 |

Before, by rule: **nested-cards 15**, **side-tab 6**, **line-length 1**. Where: the staff board (each order card inside a ringed column; the 6 px stub bar on a new order's rounded card), the board with *Done today* open (cards inside the *Done today* card), the unpaid-orders box inside the credit card (account and staff customer), the Ready toast's side bar, and the sales report's 14 px intro lines (~86 characters). After: none. No finding was waived (no inline ignores, no config, no DESIGN.md).

Impeccable does not judge the two things the owner raised (clipping inside a scroll box, flatness); those are covered by Taste below, the screenshots, and the e2e checks in `e2e/menu.spec.ts`.

## 2. Taste redesign audit (structural), ranked

Severity: critical = usability problem or the owner's complaint; major = noticeable quality issue; minor = polish.

| # | Severity | Finding (before) | Fix | Status |
|---|---|---|---|---|
| T1 | critical | **Category chips clipped** mid-word at every width where they didn't fit (owner: "What is this cut?"), with a thin grey browser scrollbar under them; nothing said the row scrolled. The specials strip did the same on phones. | `ScrollRow`: from 768 px the row **wraps** (nothing to scroll, nothing hidden); below it scrolls sideways with **no scrollbar** and the edge with more content **fades**; Tab scrolls a chip clear of the fade. E2E: no scrollbar and no chip outside the row at 768/900/1280; on a phone no scrollbar, end fade, Tab to the last chip. | resolved |
| T2 | critical | **One surface level** (owner: "too flat"): page `#F3F5F1`, every card white with the same 1 px line, no shadow; board columns were white boxes holding white cards; nothing showed what floats, what you can pick up, or what sits under what. | Elevation scale by hierarchy (D-104, §11): canvas one step darker (`#ECEFE9`); resting `shadow-1` for lists/tables/forms; raised `shadow-2` for what you act on (specials, board cards, the headline report figure); lifted `shadow-3` on hover, for the scrolled header, menus, toasts and a new order; modal `shadow-4`; bars cast upwards; filled buttons have a light top edge and sink when pressed; fields sit slightly below the surface; the ticket has a warm paper shadow following its notches. | resolved |
| T3 | major | **Ten identical cards** for the board's "Today so far" figures (the SaaS-card kit), competing with the order cards below for attention. | One resting panel split by hairlines; the order cards are the only raised things on the board. | resolved |
| T4 | major | **Cards inside cards** on the board: ringed columns around order cards, the order note and the ASAP label as boxes inside each card, *Done today*'s cards inside a card (Impeccable nested-cards). | Open lanes (heading + count over the canvas); note = icon + text; ASAP and time = pills; *Done today*'s summary is a resting bar and its cards sit on the canvas below it. | resolved |
| T5 | major | **Side bars on rounded boxes**: a new order's 6 px stub bar, the Ready toast's 6 px bar (Impeccable side-tab). | A 2 px stub ring; a new order also sits one level higher (`shadow-3`) until seen, so elevation carries meaning. The word *New* / the bell icon still carries the state. | resolved |
| T6 | major | **Two filled primary buttons in view**: the menu's *Search* next to the sticky *View order* bar; a report's *Print* next to *Show*. | *Search* and the report's *Print* are secondary; *Print* stays primary on the receipt page, where it is the only action. | resolved |
| T7 | major | **Box inside a card**: *Unpaid orders* was a tinted, ringed box inside the credit card (account, staff customer). | A section of the card: chili icon + heading, a divided list. | resolved |
| T8 | minor | The big credit figures (Big Shoulders 40 px) ran past their tile at 360 px ("₱355.00"). | `clamp()` size on phones, 40 px from 640 px; measured inside the tile at 360 px. | resolved |
| T9 | minor | 14 px intro text on reports used the 16 px measure: ~86 characters a line. | `max-w-prose-sm` (31rem, ~75 characters). | resolved |
| T10 | minor | On long customer pages (cart, order, account) the header scrolled away; nothing marked the top edge while content passed under the pinned chips. | The header bar is sticky and gets its shadow only once the page scrolls; the status line scrolls away; the chips pin under it as a full-width paper bar that carries the shadow. The staff ink band is sticky from 768 px. | resolved |
| T11 | minor | Board card and toast padding used 14 px (`p-3.5`), off the 4/8/12/16 scale. | 16 px. Smaller half-steps (6/10 px) remain inside chips, badges and list rows, where they set optical alignment; not changed. | resolved (cards) |
| T12 | minor | Taste red flag: **more than two shadow levels**. | Deliberate: the owner asked for layered depth. At rest, content uses two levels (resting and raised) plus the sticky bars; lifted and modal appear only in answer to an action (hover, scroll, a new order, a dialog). Shadows are ink-tinted and short; print is flat. | deliberate |
| T13 | minor | Taste: **more than one accent** (leaf, stub yellow, status hues). | Deliberate (§11): stub yellow is the ticket and the Ready moment; the status hues are chip pairs that always come with an icon and a word. Leaf is the only action colour. | deliberate |
| T14 | minor | Taste: **borders as a last resort**: cards keep a 1 px line ring beside their shadow. | Deliberate: on the cool canvas the paper step is small (1.16:1) and the shadows are light; the hairline keeps edges readable on cheap phone screens and the canteen's tablet in daylight. Rings were removed where they nested (T4, T7). | deliberate |
| T15 | minor | Taste: **one primary action per screen** on the board: every order card has a filled button. | Deliberate: the board is a work queue; each card's next step (*Start preparing*, *Mark ready*, *Hand over*) is that order's one primary action. | deliberate |
| T16 | minor | Type scale: some views show four sizes (e.g. the menu: title, section heading, body, small). | Deliberate: it is §11's six-step scale; no new sizes were added (the credit figure clamp stays between two steps of it). | deliberate |

**Spacing and alignment:** everything comes from Tailwind's 4 px scale (T11 for the exceptions). The pinned chip bar aligns its chips with the page column (`cqw` units from the shell's `<main>` container), so the chips don't jump sideways when the bar pins.

**Re-audit (same depth):** every critical and major finding is resolved; T12–T16 are deliberate. No interactive element was removed and no copy of an action changed; *Search* and *Print* only changed style.

## 3. Contrast of the pairs this pass changed or added

Computed with the WCAG 2.x formula (script, not estimates). All other pairs are unchanged and listed in plan §11 and `lib/design/tokens.ts` (the unit test checks every pair there).

| Where | Foreground | Background | Ratio | Needs | Result |
|---|---|---|---|---|---|
| Body text on the page (ink on canvas) | `#17201B` | `#ECEFE9` | 14.37:1 | 4.5:1 | pass |
| Secondary text on the page (muted on canvas) | `#55605A` | `#ECEFE9` | 5.64:1 | 4.5:1 | pass |
| Links on the page (leaf on canvas) | `#1E5B3A` | `#ECEFE9` | 6.92:1 | 4.5:1 | pass |
| Paused status (amber on canvas) | `#7A4D00` | `#ECEFE9` | 6.26:1 | 4.5:1 | pass |
| Errors on the page (chili on canvas) | `#B42318` | `#ECEFE9` | 5.66:1 | 4.5:1 | pass |
| Segmented tabs, unselected (ink on well) | `#17201B` | `#E5E9E2` | 13.57:1 | 4.5:1 | pass |
| Muted text on well | `#55605A` | `#E5E9E2` | 5.33:1 | 4.5:1 | pass |
| Selected segment (white on ink) | `#FFFFFF` | `#17201B` | 16.68:1 | 4.5:1 | pass |
| *Picked up* chip (muted on muted-tint) | `#55605A` | `#E3E7E0` | 5.23:1 | 4.5:1 | pass |
| ASAP pill on board cards (ink on muted-tint) | `#17201B` | `#E3E7E0` | 13.32:1 | 4.5:1 | pass |
| *Unpaid orders* heading (chili on paper) | `#B42318` | `#FFFFFF` | 6.57:1 | 4.5:1 | pass |
| Board note icon (leaf on paper) | `#1E5B3A` | `#FFFFFF` | 8.04:1 | 3:1 | pass |
| Focus ring on canvas | `#1F5FD6` | `#ECEFE9` | 4.93:1 | 3:1 | pass |
| Focus ring on well | `#1F5FD6` | `#E5E9E2` | 4.66:1 | 3:1 | pass |
| Input and chip borders (line-strong on the paper fill) | `#8A938D` | `#FFFFFF` | 3.16:1 | 3:1 | pass |
| New-order ring (stub on paper) | `#FFD84D` | `#FFFFFF` | 1.38:1 | decoration | the word *New* carries the state |

Note: line-strong against the canvas outside a field is 2.72:1 (it was 2.88:1 on the old canvas, so below 3:1 before too). The boundary that identifies a field or chip is the ring against its own white fill (3.16:1).

## 4. What changed (files)

- Tokens: `app/globals.css` (canvas, well, muted-tint, `shadow-1..4`, `shadow-up`, `shadow-press`, `inset-shadow-well`, `max-w-prose-sm`, field inset shadow, `lift`, `.scroll-row`, `.glyph-well`, `.sticky-bar`, the ticket's paper shadow, flat print), `lib/design/tokens.ts` (+ test), `app/layout.tsx` and `app/manifest.ts` (theme colour), `brand/README.md`.
- New: `components/ui/scroll-row.tsx`, `components/ui/use-pinned.ts`, `components/shell/sticky-header.tsx`.
- Applied: shells (customer, staff), `components/ui/{button,dialog,menu-button,overflow-menu}`, menu (`menu-board`, `menu-row`, `dish-sheet`), order (`cart-bar`, `order-card`, plus resting shadows across cart, checkout, order and My orders), board (`order-board`, `board-card`, `dashboard-tiles`, `pause-control`), reports (`report-frame`, `report-parts`, `report-views`), `credit-figures`, `unpaid-orders`, `notification-toasts`, `print-button`, the receipt screen and every other paper card (resting shadow).
- Gallery: `/dev/ui` has an Elevation section.
- Tests: `e2e/menu.spec.ts` (sticky header + pinned chips; chips wrap with no scrollbar and no clipped chip at 768/900/1280 px; phone row without scrollbar, fade, keyboard), `e2e/dev-ui.spec.ts` (the *Picked up* chip's new background), `lib/design/tokens.test.ts`.
- Plan §11: colour table values and the Elevation table; decisions D-104, D-105.

---

# Design audit: the BBC Cafe theme (D-108 to D-112)

**Date:** 29 Nov 2026 · **Brief (owner via the lead):** retheme CAN2GO for the business that will use it, **BBC Cafeteria – CSU Main** ("BBC Cafe", "Brew. Bite. Connect."). Customers see the cafe's logo; CAN2GO stays as the system's name in small type. Cream paper, ink black and the logo's red, checked for contrast; supporting accents from the space (amber wood slats, banana leaves, the lounge's yellow, orange and pink); the ticket stays the one bold element; status colours keep their meaning; more colour and depth, no generic SaaS look, no purple. Reference images: the cafe's logo, the slat wall with the "BBC" letters, the counter, the lounge and the Facebook page.

**Tools and how they were run** (owner-approved, as in the pass above)
- **Taste** (`/tmp/skillpkgs/taste/package/skills/taste/`): `redesign` with `AUDIT_DEPTH=structural`, `PRESERVATION=balanced`, `SCOPE=system`; `default` anti-slop rules (one accent with derived states, contrast, one primary action, spacing scale, borders last, at most two shadow levels, labelled icons). The frontend-design skill was applied as well (a point of view from the product's own world).
- **Impeccable** 4.11.1 detector, **telemetry off** (`impeccable telemetry status`: off). Source scan (`app components lib`) plus URL scans at **1280×800 and 360×740** against `next dev` on 127.0.0.1 with placeholder Supabase values: 16 key screens (`/`, `/login`, `/cart` and 13 gallery screens: menu, menu sheet, cart, checkout, order Preparing and Ready, My orders, staff board, hand-over, staff orders, payments, sales and top-dishes reports) and 18 extra screens (board with *Done today*, account and staff customer with unpaid orders, the Ready toast, staff menu, staff customer, staff order, checkout on credit, record credit payment, menu search, activity log, orders and credit reports, the order page Placed/Picked up/Cancelled, the menu with pinned orders, `/register`).
- **Before** = HEAD `022c251` (the working tree was clean when it was scanned); **after** = the working tree. Raw output: `docs/design-audit/impeccable-bbc-key-before.txt`, `impeccable-bbc-extra-before.txt`, `impeccable-bbc-key-after.txt`, `impeccable-bbc-extra-after.txt`.
- Screenshots: before `/tmp/can2go-shots/bbc-before/before-*.png`; after `/tmp/can2go-shots/bbc-*.png` (360, 768, 1280 px: menu, menu with pinned orders, dish sheet, sign-in, register, cart and empty cart, checkout, the ticket in all five states, My orders, staff board, new order, hand-over, sales report, staff menu).

## 1. Impeccable: before and after

| Scope | Before: primary | Before: advisory | After: primary | After: advisory |
|---|---|---|---|---|
| Key screens (16 pages × 2 viewports) | 0 | 0 | 0 | 0 |
| Extra screens (18 pages × 2 viewports) | 6 | 0 | 0 | 0 |
| Source scan `app components lib` | 0 | 0 | 0 | 0 |

Before, all **low-contrast** and all real: the orders pinned on the menu board showed their pickup number **white on paper and white on yellow** (4 findings: `menu-pinned` at both widths), and the Ready toast's title was **white on paper** (2 findings). Both came from D-106 (components placed inside the ink board/header inherited its white text) and are fixed (D-112).

**Mid-pass run** (first slat-wall version): 0 real findings, but every page with the board got the advisory `repeating-stripes-gradient` (the slats were a `repeating-linear-gradient`), and `menu-sheet` reported text "1.0:1" behind the open dialog (the detector pixel-samples text over background images, and that text was covered by the sheet). Both answered by rebuilding the slat wall as a hand-made SVG tile on a layer under the content (D-110): a deliberate texture, and the element itself is solid ink. Real worst-case contrast on the texture is computed below. No finding was waived: no inline ignores, no config, no DESIGN.md.

## 2. Taste redesign audit (structural), ranked

| # | Severity | Finding (before) | Fix | Status |
|---|---|---|---|---|
| B1 | critical | **Wrong brand for the business.** Customers saw "CAN2GO" with a green ticket mark on a cool green-grey page; nothing of BBC Cafe (its logo, cream, black and red) appeared anywhere. | The cafe's own logo in the header (on-ink version), the footer and the staff header; "Order ahead with CAN2GO" in small type; metadata, manifest, icons and favicon are the cafe's; the canteen name in the data is the cafe's (D-108, D-111). | resolved |
| B2 | critical | **Pinned order numbers invisible** on the menu board (white on paper / yellow) (Impeccable). | `OrderCard` and `Ticket` set ink text. | resolved |
| B3 | critical | **Ready toast title invisible** (white on paper) (Impeccable). | The toast sets ink text. | resolved |
| B4 | major | **Focus ring 2.88:1 on the ink board** (blue `#1F5FD6` on ink): below 3:1 for the header, status line and board links. | Stub-yellow ring inside `.board` (10.80:1); blue stays on light surfaces (4.04–5.59:1). | resolved |
| B5 | major | **Colour roles collide once red arrives:** the brand red as text fails on the cream (2.89:1) and under white (3.69:1); a red action, a red error and a red ticket would all look alike. | Derived `red-deep` for actions (6.15:1 under white, 4.81:1 as text on the cream); the logo red only for large lettering and marks on ink; errors in a darker brick `chili`; selections in ink; the ticket stays yellow (D-109, D-110). | resolved |
| B6 | major | **Decoration from somewhere else:** the banderitas came from a generic carinderia, not from this cafe. | The cafe's slat wall, stained dark, behind the board's titles and the footer (D-110). | resolved |
| B7 | major | **More than one filled colour per menu row:** 30+ add (+) buttons in the action colour competed with the order bar (one primary action per screen). | The (+) is ink; the red order bar is the one filled red on the menu. | resolved |
| B8 | minor | **"Order ahead" twice** at the top of the menu (header and subtitle). | Subtitle: "Choose now, then collect it with your pickup number." | resolved |
| B9 | minor | The logo's tagline box is unreadable at header size (its words are about 1/20 of the logo's height). | Headers use the wordmark crop without the box; the tagline is live text in the footer. | resolved |
| B10 | minor | With the logo and "CAN2GO" side by side the staff nav ran off the header at 768 px. | The "CAN2GO" label hides from 768 to 1023 px; the link keeps its name ("CAN2GO staff, order board"). | resolved |
| B11 | minor | Repeating-gradient stripes (Impeccable advisory, mid-pass). | Hand-made SVG slat tile with stain variation, grooves and grain. | resolved |
| B12 | minor | Taste: more than one accent (red actions, stub ticket, leaf Ready, category hues). | Deliberate (as T13 above): red is the only action colour; the ticket, the status chips and the category colours each carry one meaning and never act as buttons. | deliberate |
| B13 | minor | Taste: shadows on more than two levels; hairline rings beside shadows; per-card buttons on the board. | Deliberate, unchanged from T12, T14, T15 above (shadows now espresso-tinted for the cream page). | deliberate |

**Type and spacing:** no new sizes or fonts (Big Shoulders and Figtree stay; the logo's hand-drawn letters are an image). The header's "Order ahead / with CAN2GO" is 14 px (the scale's smallest step); spacing stays on Tailwind's 4 px scale. **Re-audit (same depth):** every critical and major finding is resolved; B12 and B13 are deliberate. No interactive element was removed; no action's words changed.

## 3. The palette and its contrast

Computed with the WCAG 2.x formula (`lib/design/tokens.ts`; `tokens.test.ts` checks every pair and the printed ratios).

| Pair | Ratio | Needs | Result |
|---|---|---|---|
| ink `#1F1F1F` on paper `#FFFCF5` / canvas `#EEE3C7` / well `#E5D8B6` | 16.09 / 12.91 / 11.64 | 4.5 | pass |
| muted `#5A5243` on paper / canvas / well / muted-tint `#DDD5C4` | 7.53 / 6.04 / 5.45 / 5.28 | 4.5 | pass |
| white on red-deep `#BF1D24` (buttons, order bar) / on red-deeper `#9A171C` | 6.15 / 8.36 | 4.5 | pass |
| red-deep on canvas / paper (links) | 4.81 / 6.00 | 4.5 | pass |
| logo red `#FD3333` on ink (large "menu", nav underline) | 4.47 | 3 (large, non-text) | pass |
| logo red on canvas / paper; white on logo red | 2.89 / 3.60 / 3.69 | — | never used for text (test asserts it) |
| white on ink (header, selected chips) | 16.48 | 4.5 | pass |
| ink on stub `#FFCA3A` (ticket) / stub on ink (prices) | 10.80 / 10.80 | 4.5 | pass |
| white / white 75 % / stub / red on the lightest slat tone `#463625` | 11.57 / 7.32 / 7.58 / 3.14 | 4.5 / 4.5 / 4.5 / 3 (large) | pass |
| leaf `#2E6A1F` on leaf-tint / on canvas; white on leaf | 5.48 / 5.14 / 6.57 | 4.5 | pass |
| amber on `#FFF1CC` · achuete on `#FDEDE4` · chili `#A3231A` on `#FDE6E1` · white on chili | 6.47 · 5.70 · 6.25 · 7.47 | 4.5 | pass |
| food deep hues on their tints / on paper; tints on ink | ≥ 5.08 / ≥ 6.36; ≥ 12.30 | 4.5 / 4.5; 3 | pass |
| focus `#1F5FD6` on paper / canvas / well; stub ring on ink | 5.59 / 4.49 / 4.04; 10.80 | 3 | pass |
| line-strong `#8A7F6C` on paper / canvas (field borders) | 3.84 / 3.08 | 3 | pass |
| leaf disc on stub (Ready stamp) | 4.30 | 3 (non-text) | pass |

## 4. What changed (files)

- Brand: `brand/bbc/` (original JPG + generated PNGs), `public/brand/bbc-*.webp|png`, `public/brand/slat-wall.svg`, `app/favicon.ico`, `app/icon.png`, `app/apple-icon.png`, `scripts/brand/make-bbc-assets.py` (new), `scripts/brand/make-favicon.py`, `brand/README.md`, `lib/brand.ts` (+ test), `components/brand/logo.tsx` (rewritten: `BbcLogo`, `SystemName`), `components/brand/banderitas.tsx` (removed).
- Tokens: `app/globals.css` (colours, espresso shadows, red press shadow, ink accent, red caret, board focus ring, `.slat-wall`), `lib/design/tokens.ts` (+ test), `app/manifest.ts`, `app/layout.tsx`.
- Applied: shells (customer header + footer, staff header), menu hero and sign-in layout, button variants, order bar, menu rows, chips and segments, checkout and register choices, checkboxes, links across customer and staff pages, report bars, notifications, toast, order card, ticket, help and category icons, the gallery's colour and brand sections.
- Data: migration `20261129090000_bbc_cafe_settings.sql`, `supabase/seed.sql`, fixtures.
- Tests: `lib/design/tokens.test.ts`, `lib/brand.test.ts`, `components/menu/menu.test.tsx`, `tests/db/10_bbc_cafe.test.ts`, `tests/db/02_menu.test.ts`, `e2e/public.spec.ts` (brand in the header, footer and title; logo files and manifest), `e2e/dev-ui.spec.ts` (chip and stub colours), `e2e/credit.spec.ts`, `components/credit/credit.test.tsx`, `components/staff/reports/reports.test.tsx`.
- Plan §11 (amended 29 Nov 2026), §5.9, Amendments; decisions D-108 to D-112.
