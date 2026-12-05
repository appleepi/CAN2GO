# Backlog (later, not in the MVP)

From plan §4 "Later", plus anything found during the build.

- Push notifications when the site is closed (service worker + VAPID keys); SMS or email notifications
- Counter (walk-in) orders entered by staff, so every sale is in the reports
- Online payment through a gateway (GCash/Maya): merchant account, verification, API keys
- Dish options and sizes; meal sets
- Ordering for another day; "order again"; favorites
- Estimated ready time learned from history; kitchen display screen
- Filipino-language UI
- No-show tracking and blocking repeat no-shows
- Ageing buckets in the credit report; credit statements
- Ingredient inventory

## Found during the build
- ~~Phase 1: Sign out in both account menus; staff shell on `/staff` with the 403 guard~~ (done in Phase 1).
- ~~Phase 3: add *My orders* to the customer account menu and *Orders* to the customer detail page~~ (done). Phase 4: *Notifications* and the bell (`CustomerViewer.unread`). Each phase adds its pages to `STAFF_NAV` (the nav lists only pages that exist).
- ~~Phase 6: `/api/reports/*` (CSV) needs the same guard: add its prefix to `classifyRoute` (staff class), to the proxy matcher, and a plain-text 403 for API paths~~ (done, D-83).
- ~~Phase 7 / DEPLOY.md: accounts can only be created through `/register` (or with sign-up metadata): the sign-up trigger refuses users without privacy consent, so the dashboard's "Add user" fails. Document it for IT (D-19).~~ (done: `docs/DEPLOY.md` step 6).
- ~~Phase 7: a race test for two admins demoting each other at once~~ (done, `tests/db/08_races.test.ts`; it found a gap with three admins, fixed by re-checking the role after the lock, D-91).
- Needs a person: the DPO decides whether customers under 18 need parental consent (§12); the privacy notice has no section for it yet (listed in `docs/DEPLOY.md` step 11).
- ~~Phase 7: Playwright's full-page screenshot of `/dev/ui` sometimes lands before hydration and logs a caret-colour hydration diff in the dev server~~ (fixed in Phase 3: `caret: "initial"`, D-53).
- Later: let a customer change their sign-in email (Supabase `updateUser({ email })` + keep `customers.email` in step).
- ~~Phase 2: show the canteen status line on `/` from `canteen_status()`~~ (done in Phase 2).
- Later: a nonce-based CSP (D-09). Not done in Phase 7: most customer and staff pages are already dynamic, but a nonce would make the static ones (`/help`, `/privacy`, the auth pages) dynamic too; the static policy has no `unsafe-eval` and `frame-ancestors 'none'`.

- Later: delete a dish's old photo files from `menu-photos` when the admin replaces or removes the photo (today they stay in the bucket; harmless, small WebP files). Needs a server-side cleanup or a delete from the admin's browser after a successful save (D-37).
- ~~Phase 3: the pinned active-order ticket on `/`; `/checkout`~~ (done).
- ~~Phase 4: the board's pause switch calls `setOrderingPausedAction` (already staff + admin); the quick sold-out panel can reuse `MenuPanel`'s row~~ (done: `SoldOutSwitchForm`).
- ~~Phase 7 (NFR-01): time `menu_list()` with ~300 dishes and 50 clients~~ (done, `npm run perf:db`, D-96).
- Later: compact the categories editor on phones (one category is a tall card at 360 px), and a drag-to-reorder for dishes and categories (today: the "Place in the list" number).

- ~~Phase 4: `cancel_my_order` refused while settled; the order page's payment line from `order_payment_status()`; the Ready pop-up, browser notification, bell and `/notifications`; link the staff customer page's orders; the board's subscription~~ (done).
- ~~Phase 5: `void_payment` uses the hook in `payments_guard`; `charge_order_to_credit` and *Charge to account* in the hand-over dialog~~ (done, D-68, D-72).
- ~~Phase 6: the dashboard tiles go in the board's `dashboard` slot (`OrderBoard` prop)~~ (done, D-84).
- ~~Phase 7: race tests for two staff tapping the same order at once and two payments for one order at once~~ (done, D-98).
- Later: consider enforcing "completed needs a settlement" in `orders_guard` too, so a direct edit in the SQL editor can't complete an unpaid order (today the RPCs enforce it, D-56). Not done in Phase 7: the seed and the Phase 3/6 tests write completed orders before their payment, so it needs a deferred constraint trigger and a rework of those fixtures.
- Later: browser notifications through a service worker (`registration.showNotification`), for phones where `new Notification()` isn't allowed (Chrome on Android); today those phones get the in-app pop-up only (D-62).
- Later: `/staff/orders` shows up to 200 results; add paging if the canteen needs longer history there (the reports cover history in Phase 6).
- Later: a `ready_by` column if the canteen wants to know who marked an order ready (the plan's who/when list has none).
- Later: a live e2e spec for checkout → order page → cancel against a real project (`E2E_SUPABASE=1`); the order engine is covered by `tests/db/03_orders.test.ts` here. Not written in Phase 7: it couldn't be run or checked without a project.
- Later: the order-page ticket and the status card both show the pickup time; fine for now, revisit with the team's usability test.

## Found in Phase 5
- ~~Phase 6: a "cash expected in the drawer" figure on `/staff/payments` or the payments report (cash order payments + cash credit payments, voided left out), computed in SQL (D-75)~~ (done in the payments report, D-79). Later: show today's figure on `/staff/payments` too.
- ~~Phase 7: race tests for a credit payment and a void of a charge on the same account at once, and two hand-overs charging the same account at once~~ (done, D-98).
- Later: refunds for a negative balance (a charge voided after it was paid, D-73); today the balance shows as negative and nothing more can be collected.
- Later: a 58 mm receipt layout (§5.7 mentions 58/80 mm printers; Phase 5 built 80 mm and A4) and a receipt the customer can open from their order page.
- Later: removing the auth user from the app (needs the secret key in a server-only script, D-15); today the admin deletes it in the Supabase dashboard after anonymizing (D-74).
- ~~Phase 7 / USER_GUIDE: explain to staff that voids are same-day and own-entries only~~ (done, `docs/USER_GUIDE.md` "Voids").

## Found in Phase 6
- ~~Phase 7: `/staff/activity` should list the `report.run` rows~~ (done, D-93).
- ~~Phase 7 (NFR-01): time the report functions over a year of generated orders~~ (done, `npm run perf:db`; it found the JIT cost in `report_credit`, D-90).
- Later: refresh the dashboard tiles with the board's poll (today they refresh with the page, e.g. after an action, D-84).
- Later: an opening cash float per day, so "cash expected in the drawer" can be compared with a counted drawer (a cash-up screen).
- Later: counter (walk-in) orders, so every sale is in the reports (already in the plan's Later list).
- ~~Phase 7 / USER_GUIDE: explain the report definitions~~ (done, `docs/USER_GUIDE.md` "Reports: what each figure means").

## Found in Phase 7
- Later: *Top dishes* over a whole year takes ~0.2 s alone and ~1 s at p95 with 10 reports running at once on the 2-CPU build machine (D-96). Fine for a canteen; if it grows, pre-aggregate daily dish totals.
- Later: link activity-log rows to their order, customer or dish page (`/staff/activity` shows names and codes as text today).
- Later: an activity-log CSV export for audits.
- Needs a machine with Firefox and WebKit: run `npm run test:e2e` with those Playwright projects added (NFR-04 "common browsers"); only Chromium could run here.
- Needs a Supabase project: the gated `e2e/accounts-live.spec.ts`, Realtime delivery, the Server Actions against PostgREST, photo upload, email links, `make-admin` and `demo:clear` against a real project.

## Found in the final review
- Later: `admin_anonymize_customer` checks the credit balance and orders in progress but not unpaid picked-up orders (a voided settlement, D-101); decide whether those should block a deletion request too.
- Later: `/staff/users` doesn't know about anonymization, so it can still offer *Activate* for a deleted customer's sign-in; switching it on does nothing useful (it stays refused everywhere, D-100), so the switch could be hidden there.
- Later: unpaid picked-up orders (D-101) aren't in the reports or the dashboard; a "To collect" figure or report would show them across customers.
- Later: a deactivated or deleted sign-in can still READ its own orders and notifications until its session expires (writes are refused, D-100); Supabase can sign the user out when the auth user is deleted.


## Found in the BBC Cafe retheme (29 Nov 2026)
- Needs the cafe: the real pickup counter wording (the setting is just "Pickup counter" now, D-111), opening hours, prices and menu (still DEMO), and dish photos.
- Needs the cafe and its DPO: the privacy notice still has `[name of the canteen]` / `[name of the canteen operator]` placeholders; fill them in (BBC Cafeteria – CSU Main and its operator) when the operator approves the text. Not changed here (draft legal text).
- Needs the cafe: a vector (SVG/AI) of the logo, if one exists. The app uses images made from the 960 px JPG (sharp up to about 3× header size); a vector would make print and large sizes crisper.
- Later: the cafe hosts other stalls ("Dear Coffee", "Bubbly Babe Cakes"). If they take orders through CAN2GO too, a stall per category (or per dish) would need its own counter wording and maybe its own board filter.
- Later: Drinks use the cup glyph; for a cafe whose first word is "Brew", a coffee-cup glyph (`lucide` `Coffee`) for a coffee category could be added as a new glyph key (a migration: `categories.icon` has a CHECK list).
- Later: the fonts (Big Shoulders, Figtree) are CAN2GO's; the logo's tagline box uses a geometric sans close to Figtree, so they sit well, but the cafe may have its own type preference.
