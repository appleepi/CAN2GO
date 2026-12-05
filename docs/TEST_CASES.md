# CAN2GO test cases

Every requirement of the SRS (CSC 106 Lab 5, v1.1) mapped to the automated tests that check it, with the **result of the runs on 27 Nov 2026** (Phase 7, on the build machine). IDs: FR-01…FR-06, NFR-01…NFR-04 and US-01…US-06 from the SRS register (§3.1); BR-1…BR-8 are the SRS §7 business rules in the order listed.

**How to read the result column**
- **pass**: an automated test ran and passed on this run.
- **not verified (needs …)**: no test could run here, and why. The build machine has no Supabase project, no Firefox or WebKit, and no deployed app; see "Limits of these results".

**Test types:** **DB** = SQL tests on Postgres 16 with every migration (`npm run test:db`, `tests/db/`). **Race** = DB tests that fire competing calls on separate connections (`npm run test:race`). **Unit** = Vitest (`npm run check`, `lib/**`, `components/**`). **E2E** = Playwright, Chromium, on the production build or the `/dev/ui` gallery (`npm run test:e2e`, `e2e/`). **Gated E2E** = runs only with `E2E_SUPABASE=1` and a real project. **Perf** = `npm run perf:db`, `npm run perf:http`. **Manual** = the demo script in `README.md` on a deployed project.

## Summary of the runs (27 Nov 2026)

| Command | Result |
|---|---|
| `npm run check` (lint + typecheck + unit) | pass: 47 files, 732 unit and component tests |
| `npm run test:db` | pass: 9 files, 316 DB tests |
| `npm run test:race` (NFR-03) | pass: **10 of 10 runs in a row** (11 race tests per run) |
| `npm run test:e2e`, main config | pass: 317 passed, 2 skipped (`e2e/accounts-live.spec.ts`, gated: needs a Supabase project) |
| `npm run test:e2e`, accessibility and layout config | pass: 220 passed (axe on 9 public pages and 33 screens at 2 widths = 84; 10 keyboard, dialog, label and motion tests; 126 layout checks at 360/768/1280) |
| `npm run build` (+ secret-in-bundle scan) | pass; no server secret in 45 static and 161 prerendered files |
| `npm run perf:db`, menu and orders (NFR-01) | `menu_list()` p50 60 ms, **p95 117 ms** (2,000 calls); `place_order()` p50 48 ms, **p95 558 ms** (1,000 calls); 300 dishes, 50 concurrent clients |
| `npm run perf:db`, reports over a year | 38,768 orders, 77,386 lines, 34,490 ledger entries; 10 concurrent staff sessions, 30 runs each: dashboard p95 93 ms, sales p95 334 ms, top dishes p95 995 ms, orders p95 604 ms, payments p95 839 ms, credit p95 136 ms |
| `npm run perf:http` (production build, placeholder env) | `/` p50 397 ms, **p95 544 ms**; `/help` p95 203 ms (500 requests each, 50 at a time) |
| `npm audit --omit=dev` | 0 vulnerabilities (0 including dev dependencies too) |
| `npm run audit:rls` | clean: 13 tables, RLS on all, no anon table grants, no function without a fixed search_path, Realtime = orders + notifications |
| axe-core (WCAG 2.0/2.1 A and AA) | 0 violations on 9 public pages and 33 signed-in screens, each at 360 and 1280 px (after the 2 fixes in D-94) |

**Final review fixes (27 Nov 2026, D-99…D-103), re-run after the change:** `npm run check` 736 unit and component tests; `npm run test:db` 10 files, 327 DB tests (new `tests/db/09_review_fixes.test.ts`: 11); `npm run test:race -- 2` 2/2; `npm run audit:rls` clean; `npm run build` ok (bundle scan ok); e2e on the touched screens: `e2e/credit.spec.ts`, `e2e/admin-tools.spec.ts`, `e2e/dev-screens.spec.ts` (dev project, 165 passed) and the axe + layout passes for `account`, `account-unpaid`, `staff-customer*`, `staff-data` (36 passed). The full `npm run test:e2e` wasn't re-run; the counts in the table above are from the Phase 7 run (two gallery screens were added since).

**BBC Cafe theme (29 Nov 2026, D-108…D-112), full re-run:** `npm run check` 789 unit and component tests (48 files); `npm run test:db` 11 files, 330 DB tests (new `tests/db/10_bbc_cafe.test.ts`: 3); `npm run audit:rls` clean; `npm run test:e2e` main config 324 passed, 2 skipped (`accounts-live`, needs a Supabase project), a11y config 230 passed (axe WCAG 2.1 A/AA, keyboard, NFR-04 at 360/768/1280); `npm run build` ok (bundle scan ok).

---

## Functional requirements

| TC | Requirement | Type | Steps | Expected | Result | File |
|---|---|---|---|---|---|---|
| TC-FR01-1 | **FR-01** "allow students to browse the canteen menu and view available food items" | DB | Seed; `menu_list()` as anon with no filter, a category, a search | Only active dishes in active categories, grouped, with *Available* / *Only N left* / *Sold out*; no internal columns | pass | `tests/db/02_menu.test.ts` (menu_list) |
| TC-FR01-2 | FR-01 (search) | DB | Search phrases, LIKE wildcards, category filter | Case-insensitive match on name + description; exactly the seed rows | pass | `tests/db/02_menu.test.ts` |
| TC-FR01-3 | FR-01 | DB | `canteen_status()` at pinned times (before opening, open, after closing, Sunday, paused) | open / closed with the next opening / paused with the message | pass | `tests/db/02_menu.test.ts` |
| TC-FR01-4 | FR-01 | Unit | Status words, availability, cart re-check against the menu | "Open until 5:00 PM", "Closed. Opens Monday at 7:00 AM"; sold-out lines blocked | pass | `lib/menu/status.test.ts`, `lib/cart/cart.test.ts`, `components/menu/menu.test.tsx` |
| TC-FR01-5 | FR-01 | E2E | Menu, dish sheet, sold-out sheet, search, category, closed, paused at 360/1280 | Renders; sold-out dish can't be added; no sideways scroll | pass | `e2e/menu.spec.ts`, `e2e/dev-screens.spec.ts` |
| TC-FR01-6 | FR-01 | E2E | `/` on the production build with no backend | "The menu didn't load…" with **Try again**, never a crash | pass | `e2e/public.spec.ts`, `e2e/cart.spec.ts` |
| TC-FR02-1 | **FR-02** "allow students to place food orders through the web-based system" | DB | `place_order` with a good cart | Order + lines saved in one transaction, prices from the database, pickup number, code, *Placed* notification | pass | `tests/db/03_orders.test.ts` |
| TC-FR02-2 | FR-02 | DB | Tampered client price, name, total | Ignored: only dish id, quantity and note are read | pass | `tests/db/03_orders.test.ts` |
| TC-FR02-3 | FR-02 | DB | Closed, paused, 4th order in progress, >15 lines, quantity >10, bad pickup time, malformed lines | Refused with stable keys; nothing saved | pass | `tests/db/03_orders.test.ts` |
| TC-FR02-4 | FR-02 | Unit + DB | Pickup slots: the checkout's list fed back to SQL at pinned times | First/last accepted, one either side refused | pass | `lib/orders/slots.test.ts`, `tests/db/03_orders.test.ts` |
| TC-FR02-5 | FR-02 | E2E | Checkout: *Later today* slots; a second tap of Place order reuses the request ID | 11:45 AM…4:45 PM; one request ID per attempt | pass | `e2e/checkout.spec.ts` |
| TC-FR02-6 | FR-02 | E2E | Checkout by keyboard alone (pickup radios, slot, Place order) | Every stop shows focus; the order is sent | pass | `e2e/a11y-screens.spec.ts` |
| TC-FR02-7 | FR-02 | Gated E2E / Manual | Place a real order through the browser | Ticket with a pickup number | not verified (needs a Supabase project) | README demo script step 2 |
| TC-FR03-1 | **FR-03** "allow students to view and track their order status" | DB | `my_orders` as A, B, staff | Only the caller's own orders with lines and payment status | pass | `tests/db/03_orders.test.ts`, `tests/db/04_board_payments.test.ts` |
| TC-FR03-2 | FR-03 + BR-6 (notifications) | DB | Every status change | Exactly one notification for the order's customer with the §5.6 text; none for anyone else | pass | `tests/db/03_orders.test.ts`, `tests/db/04_board_payments.test.ts` |
| TC-FR03-3 | FR-03 | Unit | Live reducer, polling fallback timing (fake timers), notification reducer | Newer updates win; fallback after 5 s or a drop, every 15 s (30 s bell) | pass | `lib/orders/live.test.ts`, `lib/orders/live-connection.test.ts`, `lib/notifications/live.test.ts` |
| TC-FR03-4 | FR-03 | E2E | Order page in all five statuses, the Ready pop-up, the prompt, My orders, notifications | Renders at 360/1280; ticket yellow on Ready | pass | `e2e/dev-screens.spec.ts` |
| TC-FR03-5 | FR-03 | E2E | Signed-out visitor opens /orders, an order page, /notifications | Sent to sign in, then back | pass | `e2e/orders.spec.ts` |
| TC-FR03-6 | FR-03 (live) | Manual | A real order moves on the board | The phone updates without reloading | not verified (needs a Supabase project: Realtime) | README demo script step 3 |
| TC-FR04-1 | **FR-04** "allow staff to manage and update student orders" | DB | Every from → to status pair for every role (table-driven, 150 cases) | Only the §8.2 moves, only for staff/admin | pass | `tests/db/04_board_payments.test.ts` |
| TC-FR04-2 | FR-04 | DB | Stale expected status; cancel with/without a reason; servings back from *Placed* | `STALE_STATUS`; reason required; servings restored | pass | `tests/db/04_board_payments.test.ts` |
| TC-FR04-3 | FR-04 | Race | Two staff tap Start preparing on one order at once | One moves it, the other `STALE_STATUS:processing`, one notification | pass | `tests/db/08_races.test.ts` (d) |
| TC-FR04-4 | FR-04 | Unit | Board grouping, sorting, reducer, 10 s fallback | Cards in the right column and order | pass | `lib/orders/board.test.ts`, `components/staff/board/board.test.tsx` |
| TC-FR04-5 | FR-04 | E2E | Board at 360 (tabs) / 768 / 1280 (columns), hand-over dialog, cancel dialog, chime, Done today | Works on fixtures; Escape closes; focus returns | pass | `e2e/dev-screens.spec.ts`, `e2e/a11y-screens.spec.ts` |
| TC-FR04-6 | FR-04 | Manual | Real board with a real order | As above, live | not verified (needs a Supabase project) | README demo script steps 3–4 |
| TC-FR05-1 | **FR-05** "allow staff to record and track payment or credit information" | DB | Every row of the §8.3 worked examples (15, table-driven) | Each total, change, rejection, balance and available amount as in the plan | pass | `tests/db/05_credit.test.ts` |
| TC-FR05-2 | FR-05 | DB | Hand over before settled; second settlement; GCash without reference; wrong amount | All refused; hand-over is atomic with its payment | pass | `tests/db/04_board_payments.test.ts` |
| TC-FR05-3 | FR-05 | DB | Voids: own entry same day (staff), others' and older (admin only), reason required, once | As stated; voided entries listed, left out of totals | pass | `tests/db/05_credit.test.ts` |
| TC-FR05-4 | FR-05 | DB | Update/delete a payment as every role, incl. the superuser and a widened grant | Always refused (`PAYMENTS_APPEND_ONLY`); only the void hook and demo clearing (demo rows) pass | pass | `tests/db/04_board_payments.test.ts`, `tests/db/07_hardening.test.ts` |
| TC-FR05-5 | FR-05 | Race | ₱100 available, 5 parallel ₱60 credit orders | Exactly 1 accepted | pass | `tests/db/05_credit.test.ts` (#3) |
| TC-FR05-6 | FR-05 | Race | Two hand-overs charging one account (₱200 limit, 2 × ₱110) | Exactly one charged; the other `NOT_ENOUGH_CREDIT:90.00`, still Ready and unsettled | pass | `tests/db/08_races.test.ts` (b) |
| TC-FR05-7 | FR-05 | Race | A credit payment and a void of the charge at once | One of the two serial results; balance = ledger sum | pass | `tests/db/08_races.test.ts` (a) |
| TC-FR05-8 | FR-05 | Race | Two payments for one order at once | One settles it; the other `ALREADY_SETTLED` | pass | `tests/db/08_races.test.ts` (e) |
| TC-FR05-9 | FR-05 | Unit + E2E | Same figures on the staff customer page and /account; receipt 80 mm and A4 | Equal; nothing crosses the paper edge | pass | `components/credit/credit.test.tsx`, `e2e/credit.spec.ts` |
| TC-FR05-10 | FR-05 | DB | Limit ₱500, charge ₱100, credit payment ₱100, void the charge (D-99) | Balance −₱100.00, available ₱500.00 (not ₱600.00) for staff, the customer and the credit report; a ₱550 credit order, hand-over or charge → `NOT_ENOUGH_CREDIT:500.00`; a ₱500 order is accepted | pass | `tests/db/09_review_fixes.test.ts` |
| TC-FR05-11 | FR-05 | DB + Unit + E2E | A picked-up order whose settlement was voided (D-101) | Listed as "Unpaid orders" (amount + link) on the staff customer page and /account until collected again; customers see only their own (`NOT_YOUR_ACCOUNT`) | pass | `tests/db/09_review_fixes.test.ts`, `components/credit/credit.test.tsx`, `e2e/credit.spec.ts` |
| TC-FR06-1 | **FR-06** "provide a staff dashboard and generate basic canteen activity reports" | DB | Each report on hand-computed fixtures and over the 14-day seed | Every total equals a direct SQL sum; sales = picked up only; collections never include charges | pass | `tests/db/06_reports.test.ts` |
| TC-FR06-2 | FR-06 | DB | Wait-time average and 90th percentile | Match hand-computed values | pass | `tests/db/06_reports.test.ts` |
| TC-FR06-3 | FR-06 | DB | Each report run | One `report.run` row in the log; `/staff/activity` lists it with the range and the staff member | pass | `tests/db/06_reports.test.ts`, `tests/db/07_hardening.test.ts` |
| TC-FR06-4 | FR-06 | Unit | CSV with BOM and formula-injection guard; range parsing | `="…"` guard; 366-day limit | pass | `lib/reports/csv.test.ts`, `lib/reports/range.test.ts` |
| TC-FR06-5 | FR-06 | E2E | Each report at 360/1280, A4 print and PDF, empty week, reversed range | Fits A4 portrait; friendly messages | pass | `e2e/reports.spec.ts` |
| TC-FR06-6 | FR-06 | Perf | Five reports + dashboard over a year (38,768 orders), 10 sessions | Recorded (no target): slowest p95 995 ms (top dishes) | pass (recorded) | `scripts/perf/reports.mjs` |

## Non-functional requirements

| TC | Requirement | Type | Steps | Expected | Result | File |
|---|---|---|---|---|---|---|
| TC-NFR01-1 | **NFR-01** "Menu and order information should load quickly" (≤ 2 s) | Perf | `menu_list()` as anon, 50 concurrent clients, 300 dishes, 2,000 calls | p95 ≤ 2,000 ms | pass: p95 117 ms | `scripts/perf/menu-order.mjs` |
| TC-NFR01-2 | NFR-01 | Perf | `place_order()`, 50 concurrent customers, 1,000 orders, half with one hot counted dish, one day counter | p95 ≤ 2,000 ms | pass: p95 558 ms | `scripts/perf/menu-order.mjs` |
| TC-NFR01-3 | NFR-01 | Perf | `/` and `/help` on the local production build, 500 requests 50 at a time | p95 ≤ 2,000 ms | pass: `/` p95 544 ms (without a database: placeholder env) | `scripts/perf/http.mjs` |
| TC-NFR01-4 | NFR-01 | Manual | Menu and order pages on a phone against the deployed app | ≤ 2 s | not verified (needs a deployment) | — |
| TC-NFR02-1 | **NFR-02** "Only authorized staff/admin accounts can access management functions" | E2E | Anonymous GET on every §6 `/staff` route (incl. `/staff/activity`, `/staff/data`) and odd spellings; the report CSV routes | HTTP 403 page with a sign-in link; plain-text 403 for the CSVs and for POSTs | pass | `e2e/accounts.spec.ts` |
| TC-NFR02-2 | NFR-02 | Unit | The access function for every route × anonymous, no profile, customer, inactive staff/admin, staff, admin | Staff routes: staff+admin; admin routes: admin only; fails closed | pass | `lib/auth/access.test.ts` |
| TC-NFR02-3 | NFR-02 | DB | RLS per role on every table and RPC (customer A vs B, staff, admin, anon) | Own rows only; staff/admin RPCs check the role | pass | `tests/db/01`…`06` |
| TC-NFR02-4 | NFR-02 | DB | The audit: RLS on every table, no anon grants, column-write allowlist, fixed search_path, function allowlists, Realtime tables, bucket policies | Clean | pass | `tests/db/07_hardening.test.ts`, `npm run audit:rls` |
| TC-NFR02-5 | NFR-02 | Build | Secret-in-bundle scan after every build | No secret value or env name in browser files | pass | `scripts/security/check-bundle-secrets.mjs`, `lib/security/secret-scan.test.ts` |
| TC-NFR02-6 | NFR-02 | E2E | Security headers on the production build | CSP, `frame-ancestors 'none'`, nosniff, Referrer-Policy, Permissions-Policy | pass | `e2e/public.spec.ts`, `lib/security/headers.test.ts` |
| TC-NFR02-7 | NFR-02 | Gated E2E | Real customer/staff/admin sessions on `/staff` routes | 403 / 200 / admin-only 403 | not verified (needs a Supabase project) | `e2e/accounts-live.spec.ts` |
| TC-NFR02-8 | NFR-02, §12 | DB | After `admin_anonymize_customer` (also switched back on by mistake) and after deactivation (D-100) | `update_my_profile` → `ACCOUNT_DELETED` / `ACCOUNT_INACTIVE`; direct UPDATEs of profiles, customers and notifications change 0 rows; the row still reads "Deleted customer"; `place_order` / `cancel_my_order` → `NOT_A_CUSTOMER`; `mark_all_notifications_read` refused; an active account still edits | pass | `tests/db/09_review_fixes.test.ts` |
| TC-NFR03-1 | **NFR-03** "properly save orders and prevent lost or duplicate order records" (zero duplicates) | Race | 20 parallel `place_order` with one request ID | Exactly 1 order | pass (10/10 runs) | `tests/db/03_orders.test.ts` (#1) |
| TC-NFR03-2 | NFR-03 | Race | 5 servings, 20 parallel one-serving orders | Exactly 5; servings 0, never negative | pass (10/10) | `tests/db/03_orders.test.ts` (#2) |
| TC-NFR03-3 | NFR-03 | Race | 20 customers at once | 20 distinct pickup numbers | pass (10/10) | `tests/db/03_orders.test.ts` (#4) |
| TC-NFR03-4 | NFR-03 | Race | Two dishes listed in opposite orders by 20 callers | No deadlock; servings exact | pass (10/10) | `tests/db/03_orders.test.ts` |
| TC-NFR03-5 | NFR-03 | Race | The Phase 7 races (a)–(e) | As in TC-FR04-3, TC-FR05-6…8, TC-BR5-3 | pass (10/10) | `tests/db/08_races.test.ts` |
| TC-NFR03-6 | NFR-03 | DB | One sold-out line in an order | Nothing saved; servings unchanged | pass | `tests/db/03_orders.test.ts` |
| TC-NFR04-1 | **NFR-04** "easy to use on common browsers and different screen sizes" | E2E | 9 public pages and 33 signed-in screens at 360, 768 and 1280 px in Chromium | No horizontal scroll; no overlapping controls | pass | `e2e/layout-public.spec.ts`, `e2e/layout-screens.spec.ts` |
| TC-NFR04-2 | NFR-04 (usability) | E2E | axe-core WCAG 2.0/2.1 A + AA on the same pages at 360 and 1280 | 0 violations | pass | `e2e/a11y-public.spec.ts`, `e2e/a11y-screens.spec.ts` |
| TC-NFR04-3 | NFR-04 (usability) | E2E | Keyboard only: skip links, checkout, board, dialogs (focus kept, Escape, focus back), menus; visible focus; labelled fields; reduced motion | As stated | pass | `e2e/a11y-public.spec.ts`, `e2e/a11y-screens.spec.ts` |
| TC-NFR04-4 | NFR-04 | Unit | Every colour pair against WCAG contrast | Text ≥ 4.5:1, non-text ≥ 3:1 | pass | `lib/design/tokens.test.ts` |
| TC-NFR04-5 | NFR-04 | E2E | The same pages in Firefox and Safari (WebKit) | No sideways scroll or overlap | not verified (engine unavailable on the build machine) | — |

## User stories

| TC | Story | Covered by | Result |
|---|---|---|---|
| TC-US01 | **US-01** browse the menu; "The menu shows available food items and their details" | TC-FR01-1…6 | pass (live menu on a real project: not verified, needs a Supabase project) |
| TC-US02 | **US-02** place an order; "A valid order is successfully recorded in the system" | TC-FR02-1…6, TC-NFR03-1…6 | pass (through the browser: not verified, needs a Supabase project) |
| TC-US03 | **US-03** check my order status; "The system displays the current order status" | TC-FR03-1…5 | pass (live delivery: not verified, needs a Supabase project) |
| TC-US04 | **US-04** manage orders; "Order details are saved and can be updated by staff" | TC-FR04-1…5 | pass |
| TC-US05 | **US-05** track payments or credits; "Payment or credit details are properly recorded" | TC-FR05-1…9 | pass |
| TC-US06 | **US-06** view reports (admin or staff); "Reports display the stored order, payment, and system records" | TC-FR06-1…6; staff and admin both allowed, customers refused (`tests/db/06_reports.test.ts` access) | pass |

## Business rules (SRS §7, in order)

| TC | Rule | Type | Expected | Result | File |
|---|---|---|---|---|---|
| TC-BR1-1 | **BR-1** "Students can place an order only when the selected food items are available" | DB | Sold-out, hidden or switched-off dish → `DISH_UNAVAILABLE`; too few servings → `NOT_ENOUGH_SERVINGS`; nothing saved | pass | `tests/db/03_orders.test.ts` |
| TC-BR1-2 | BR-1 | Race | Last servings: 5 servings, 20 buyers → 5 orders | pass | `tests/db/03_orders.test.ts` (#2) |
| TC-BR1-3 | BR-1 | E2E | Sold-out dish can't be added; the cart blocks checkout until fixed | pass | `e2e/menu.spec.ts` |
| TC-BR2-1 | **BR-2** "An order should have a status such as pending, processing, ready, or completed" | DB | The enum and `orders_guard` (+ `cancelled`, plan §15 #4); CHECKs require each step's time | pass | `tests/db/03_orders.test.ts` |
| TC-BR3-1 | **BR-3** "Staff should update the order status as the order is processed" | DB | Staff RPCs with the expected status; table-driven §8.2 | pass | `tests/db/04_board_payments.test.ts` |
| TC-BR3-2 | BR-3 | Race | Two staff at once → one change | pass | `tests/db/08_races.test.ts` (d) |
| TC-BR4-1 | **BR-4** "Payment or credit information should be recorded correctly" | DB | §8.3 table, append-only ledger, one settlement per order, hand over only when settled, voids | pass | `tests/db/04_board_payments.test.ts`, `tests/db/05_credit.test.ts` |
| TC-BR4-2 | BR-4 | Race | Races (a), (b), (e) and #3 | pass | `tests/db/05_credit.test.ts`, `tests/db/08_races.test.ts` |
| TC-BR5-1 | **BR-5** "Only authorized staff/admin accounts should access management functions" | E2E + Unit + DB | The 403 sweep, the access matrix, RLS and the audit (TC-NFR02-1…6) | pass | see NFR-02 |
| TC-BR5-2 | BR-5 | DB | The last active admin can't be demoted or deactivated, by any path | pass | `tests/db/01_accounts.test.ts` |
| TC-BR5-3 | BR-5 | Race | Two admins demoting each other (2 admins; 3 admins) | One change wins; an admin always remains; a just-demoted admin gets `ADMIN_ONLY` (D-91) | pass | `tests/db/08_races.test.ts` (c) |
| TC-BR5-4 | BR-5 | DB | Admin tools: `admin_activity_log`, `clear_demo_data`, `admin_demo_data_summary` refuse staff, customers and anon | pass | `tests/db/07_hardening.test.ts` |
| TC-BR6-1 | **BR-6** "Students should be able to view their order status and receive order notifications" | DB + E2E | TC-FR03-1…5 | pass (live delivery and browser notifications on a phone: not verified, needs a Supabase project) | see FR-03 |
| TC-BR7-1 | **BR-7** "Internet connection is required to access the web-based CAN2GO system" | E2E | Without the backend every page fails soft with a plain message; the cart works with storage blocked | pass | `e2e/public.spec.ts`, `e2e/cart.spec.ts` |
| TC-BR8-1 | **BR-8** Out of scope: delivery, accounting/payroll, native app, social media | Inspection | None of these exist (plan §4 "Out of scope"); no payment gateway | pass (inspection) | `docs/PROJECT_PLAN.md` §4 |

## Admin tools and data (plan §6, Phase 7)

| TC | What | Type | Expected | Result | File |
|---|---|---|---|---|---|
| TC-ADM-1 | `/staff/activity` filters and pages | DB + Unit + E2E | Action filter, Manila days, 50 a page, newest first, readable labels incl. report runs; IDs only in the log | pass | `tests/db/07_hardening.test.ts`, `lib/activity/activity.test.ts`, `e2e/admin-tools.spec.ts` |
| TC-ADM-2 | Clear demo data | DB | Full seed cleared in a safe order; the seed loads again; a second run deletes nothing; logged | pass | `tests/db/07_hardening.test.ts` |
| TC-ADM-3 | Clear demo data keeps real data | DB | A demo dish a real order used stays with its category; the real order and payment stay; a real entry stays undeletable even with the flag | pass | `tests/db/07_hardening.test.ts` |
| TC-ADM-4 | Typed confirmation | E2E + Unit | The button stays disabled until `CLEAR` is typed exactly; the page says that entries recorded on demo orders or for demo customers go too, even if staff recorded them (D-102) | pass | `e2e/admin-tools.spec.ts`, `components/staff/admin/admin.test.tsx` |
| TC-ADM-5 | `npm run demo:clear -- --local` | Script | Deletes the demo rows; a second run reports nothing | pass | `scripts/demo-clear.mjs` |
| TC-ADM-6 | Clear demo data on a real project (incl. photo files) | Gated / Manual | As TC-ADM-2 | not verified (needs a Supabase project) | `docs/DEPLOY.md` step 7 |
| TC-ADM-7 | Fresh clone follows the README | Script | `npm ci`, `npm run test:db`, `npm run build` with no env | pass: a local clone with the Phase 7 changes applied, no `.env.local`: `npm ci`, `npm run test:db` (316 passed), `npm run build` (bundle scan ok), `npm run start`: `/` 200 with "The menu didn't load", `/staff` 403 | `README.md` |

## Limits of these results
- **No Supabase project** on the build machine: the browser never talked to a real database. The SQL logic is tested directly on Postgres 16 with every migration and a small stand-in for Supabase's `auth`/`storage` schemas (`supabase/tests/00_shim.sql`). Sign-up emails, sessions, Realtime delivery, Storage uploads and the Server Actions against PostgREST are **not verified** here.
- **Chromium only**: Firefox and WebKit can't be installed on the build machine.
- **Timing** is from a 2-CPU sandbox with local Postgres and no network between the app and the database. The deployed app adds the network to Supabase (Singapore) and the phone's connection.
- The signed-in screens in the browser tests use fixture data (`/dev/ui`), the same components the real pages render.
