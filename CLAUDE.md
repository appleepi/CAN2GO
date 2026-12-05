# CAN2GO: project memory for Claude Code

**What:** a web-based canteen ordering system. Students browse today's menu, order ahead, get a pickup number, follow their order and are notified when it's ready. Staff run a live order board, record payments and credit, and mark dishes sold out. The owner manages the menu, prices, users, credit limits and reports. It is the CSC 106 Software Engineering 1 project of team CAN2GO (Caraga State University, ABJI1).

**Spec:** `docs/PROJECT_PLAN.md`. Sections are cited as §n. The SRS is in `docs/source/`. Requirement IDs (FR-xx, NFR-xx, US-xx, SN-xx) come from the SRS register (§3.1); BR-1…BR-8 are the SRS §7 business rules in order. Cite them in tests and commits.

**Stack:** Next.js (App Router, TypeScript strict) · Tailwind · Supabase (Postgres, Auth, Storage, Realtime, RLS) · Vercel. Check the installed versions' own docs before using an API.

**Core rules**
- Orders are written only by `place_order` (one transaction: opening hours, limits, availability, servings, prices copied from the database, idempotent on `(customer_id, client_request_id)`) and changed only by the status and payment RPCs. Never trust a price, total or customer ID from the browser (§8.1).
- The status machine lives in SQL (§8.2). Staff RPCs take the status the staff member saw and refuse stale changes.
- Money is `numeric(10,2)`, and all money math is in SQL; the browser only formats (₱1,234.00). Payments are append-only (void with a reason); one settlement per order; hand over only when the order is settled (§5.7, §8.3).
- "Now" and "today" are Asia/Manila, from `canteen_now()` / `canteen_today()`. DB tests pin them.
- `/staff/*` answers **403** to anyone who isn't active staff or admin; admin-only pages answer 403 to staff; RLS backs this up. One pure access function decides.
- Notifications are written by database triggers only.
- RLS is enabled in the same migration that creates a table. The secret key is used only by server-side scripts.
- Realtime always has a polling fallback (§8.4).
- Demo data is fictional and has `is_demo = true`.

**Design:** plan §11 (amended 29 Nov 2026). Customers see **BBC Cafe** (BBC Cafeteria – CSU Main; the cafe's logo in `brand/bbc/`), with CAN2GO as the system name in small type. The stub-yellow claim-stub ticket is the one bold element; everything else comes from the cafe: cream canvas, ink, red-deep actions, ink selections, the dark slat wall on the board (D-108…D-112). Status chips are icon + word.

**Commands** (set up in Phase 0; keep this list current)
- `npm run dev`: the app at http://localhost:3000 (`/dev/ui` is the component gallery and `/dev/ui/<screen>` the signed-in screens with fixtures, incl. `receipt-80mm` / `receipt-a4` and `staff-report-<type>`, development only)
- `npm run check`: lint + typecheck (`next typegen && tsc`) + unit tests (Vitest, `lib/**/*.test.ts`, `components/**/*.test.tsx`)
- `npm run test:db`: (re)creates the local Postgres test database (shim + every migration) and runs `tests/db/` in order
- `npm run test:race -- [n]`: runs the race tests n times in a row (default 10) on the local test database (NFR-03 evidence): §8.5 #1–#4 (03, 05) and the Phase 7 races in `tests/db/08_races.test.ts` (credit payment vs void, two credit hand-overs, admins demoting each other, two staff on one order, two payments for one order)
- `npm run db:seed -- --local`: loads `supabase/seed.sql` (settings, 7 categories, 32 DEMO dishes, 12 demo customers, 3 credit accounts, today's 12 demo orders with their payments, a credit payment and a voided entry, and 14 days of order history for the reports) into the local test database; safe to run twice. For a Supabase project, run the same file in the SQL editor
- `npm run db:local -- start|stop|reset [--seed]|psql`: the local test cluster (`scripts/db/local.sh`; on a machine with Docker, `supabase start` can replace it)
- `npm run test:e2e`: Playwright (Chromium) against a production build and a dev server, both with placeholder env, run twice: `playwright.config.ts` (the main suite), then `playwright.a11y.config.ts` (axe-core WCAG 2.1 A/AA, keyboard, dialogs, reduced motion, and NFR-04 at 360/768/1280 px: no sideways scroll, no overlapping controls). Screenshots go to `/tmp/can2go-shots` (`SHOTS_DIR`). To iterate against servers you started: `E2E_REUSE=1 E2E_PROD_PORT=… E2E_DEV_PORT=… npx playwright test e2e/<spec>`
- `npm run demo:clear -- --local`: removes the demo rows from the local test database through `clear_demo_data()`; without `--local` it clears a real project (secret key in `.env.local`) and removes the deleted dishes' photos
- `npm run audit:rls`: prints the RLS/grants/function audit (`scripts/audit/rls-audit.sql`) of the local test DB (`DATABASE_URL=…` for another database); `tests/db/07_hardening.test.ts` fails on the same problems
- `npm run perf:db`: NFR-01 timing on the local test DB (resets it with the seed): `menu_list()` + `place_order()` with 50 clients and ~300 dishes, then `staff_dashboard()` and the five reports over a year of generated orders. `npm run perf:http`: times `/` and `/help` on a running production build (50 at a time)
- `npm run make-admin -- <email>`: promotes a registered account to an active admin (reads `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SECRET_KEY` from `.env.local`; needs a real project)
- `npm run build`: production build, then `postbuild` scans the browser files for server secrets (`npm run check:bundle` runs the scan alone)
- `python3 scripts/brand/make-bbc-assets.py`: rebuilds the BBC Cafe logo files (`brand/bbc/`, `public/brand/bbc-*`, `app/icon.png`, `app/apple-icon.png`) from the cafe's original `brand/bbc/bbc-logo.jpg` (needs Pillow + NumPy); then `python3 scripts/brand/make-favicon.py` rebuilds `app/favicon.ico` from `brand/bbc/bbc-icon-{16,32,48}.png`

**Reports (Phase 6):** SQL `staff_dashboard()` and `report_sales|top_dishes|orders|payments|credit` (staff + admin; each run logged in `activity_log`); pages `/staff/reports/[type]?from=&to=` (default this week); CSV `/api/reports/<type>.csv` (guarded like `/staff`, BOM, formula-injection guard). Sales = picked-up orders; collections = order + credit payments, never credit charges (D-79).

**Admin tools (Phase 7):** `/staff/activity` (`admin_activity_log(action, from, to, limit, offset)`, labels in `lib/activity/labels.ts`, incl. `report.run`) and `/staff/data` (`admin_demo_data_summary()`, `clear_demo_data()`: admin, the secret key or a direct SQL session; deletes demo rows and keeps demo dishes/categories/customers that real orders use, D-88). Both sit under **More** in the staff navigation (`secondary` nav items, D-92).

**Security (Phase 7):** static CSP and headers from `lib/security/headers.ts` (HSTS on HTTPS; redeploy after changing the Supabase URL); import zod only from `lib/zod.ts`; `postbuild` scans the browser files for secrets; `tests/db/07_hardening.test.ts` holds the allowlists (tables, anon/authenticated functions, column UPDATE grants, the Realtime tables, the bucket): adding to one is a security decision for `docs/DECISIONS.md`. `npm audit --omit=dev`: 0 vulnerabilities (27 Nov 2026).

**Layout:** `app/` routes · `components/` (ui, brand, shell, menu, order, auth, staff, content) · `lib/env.ts` (the only env reader) · `lib/supabase/` (server, public, client, proxy) · `lib/auth/access.ts` (the one staff-access function) · `lib/actions/` (Server Actions) · `lib/data/` (page data, fails soft; `viewer.ts` = who is signed in) · `lib/fixtures/` (gallery only) · `supabase/migrations/` · `supabase/tests/00_shim.sql` (local tests only, never a migration) · `tests/db/` · `e2e/` · `proxy.ts` (Next 16's request interceptor).

**Handover docs:** `README.md` (setup, scripts, demo accounts, the 8-minute demo script), `docs/USER_GUIDE.md`, `docs/DEPLOY.md`, `docs/TEST_CASES.md`.

**Working files:** `docs/PROGRESS.md` (status), `docs/DECISIONS.md` (why), `docs/BACKLOG.md` (later). Machine limits for the current build machine: the BUILD_ENV file named in the builder's brief.
