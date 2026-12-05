# CAN2GO

A web-based canteen ordering system. Students order ahead on their phones, get a **pickup number**, follow the order and are told when it is ready. Staff work from a live **order board**, record payments and credit, and mark dishes sold out. The owner manages the menu, prices, users, credit limits and reports.

CSC 106 Software Engineering 1 project of team CAN2GO (Caraga State University, ABJI1). The SRS is in `docs/source/`; the plan that the build follows is `docs/PROJECT_PLAN.md`.

## Features
- **Menu** (FR-01): public, with categories, search, *Today's specials* and availability (*Available*, *Only 3 left*, *Sold out*).
- **Ordering** (FR-02): a cart on the device; checkout with *As soon as possible* or a time later today; *Pay at the counter* or *Charge to my account*. The database places each order exactly once, at the canteen's prices, and only if every dish is still available.
- **Tracking and notifications** (FR-03): the ticket with the pickup number, live status (*Placed → Preparing → Ready for pickup → Picked up*), a bell, pop-ups and an optional browser notification.
- **Order board** (FR-04): New / Preparing / Ready columns that update live, one-tap status changes, cancel with a reason, a new-order chime, a pause switch and a quick sold-out list.
- **Payments and credit** (FR-05): cash with a change helper, GCash/Maya/bank with a reference, charges to credit accounts with limits, credit payments, adjustments, voids with a reason (the ledger is append-only), printable receipts.
- **Dashboard and reports** (FR-06): today's figures and five reports (sales, top dishes, orders and wait times, payments and collections, credit balances) with print and CSV.
- **Admin**: menu and prices, settings, users and roles, the activity log, clearing demo data.
- **Security** (NFR-02): every `/staff` page answers HTTP 403 to anyone who isn't staff; Row Level Security in the database; the secret key never reaches the browser.

## Stack
Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage, Realtime, Row Level Security) · Vercel. Tests: Vitest (unit and SQL), Playwright (Chromium) with axe-core.

## Documents
| File | For |
|---|---|
| `docs/USER_GUIDE.md` | customers, staff and the owner: how to use it, and what each report figure means |
| `docs/DEPLOY.md` | setting it up on Supabase and Vercel, the first admin, email, backups, the incident checklist |
| `docs/TEST_CASES.md` | every FR, NFR, user story and business rule mapped to its tests, with today's results |
| `docs/PROJECT_PLAN.md` | the plan: scope, specs, data model, design, security, phases |
| `docs/DECISIONS.md`, `docs/PROGRESS.md`, `docs/BACKLOG.md` | why things are the way they are, what was built when, what's next |

## Run it on your computer

You need **Node 22 or newer**, **git**, and for the database tests **PostgreSQL 16** (the server binaries, no service needs to run) and **bash** (macOS, Linux, or WSL on Windows).

```bash
git clone <repo URL> can2go
cd can2go
npm ci
```

### 1. The database tests (local Postgres, no Docker, no Supabase account)
```bash
npm run test:db
```
This creates a throw-away Postgres cluster in `/tmp/can2go-pg` (socket only, port 54331), applies a small Supabase stand-in (`supabase/tests/00_shim.sql`) and every migration, and runs `tests/db/`. It expects the Postgres 16 binaries in `/usr/lib/postgresql/16/bin` (Debian/Ubuntu: `sudo apt install postgresql-16`). Elsewhere, point `PG_BIN` at them, e.g. on macOS with Homebrew:
```bash
PG_BIN="$(brew --prefix postgresql@16)/bin" npm run test:db
```
When the scripts run as root they switch to the OS user `postgres` (Postgres refuses to run as root).

### 2. Build and run the app without a backend
The app builds and runs with no Supabase project: pages fail soft ("The menu didn't load", a small "backend not configured" note in development).
```bash
npm run build
npm run start            # http://localhost:3000
npm run dev              # development server; /dev/ui is the component gallery with sample data
```
In development, `/dev/ui/<screen>` shows every signed-in screen with sample data (for example `/dev/ui/staff-board`, `/dev/ui/checkout`, `/dev/ui/staff-report-sales`). They answer 404 in production.

### 3. Connect it to Supabase
Copy `.env.example` to `.env.local` and fill in the values (see `docs/DEPLOY.md` steps 1–6). With a project of your own you can sign up, order and run the board for real.

**Optional, local Supabase with Docker:** on a machine with Docker you can run Supabase itself locally instead of a cloud project: `npx supabase init` (once), then `npx supabase start` applies `supabase/migrations/` and prints a local URL and keys for `.env.local`; load the demo data with `psql "<the local DB URL it prints>" -f supabase/seed.sql`. (Not verified on the build machine, which has no Docker. The database tests always use the harness in step 1.)

## npm scripts
| Script | What it does |
|---|---|
| `npm run dev` | development server (http://localhost:3000; `/dev/ui` gallery) |
| `npm run build` | production build, then the secret-in-bundle scan (`postbuild`) |
| `npm run start` | serves the production build |
| `npm run check` | lint + typecheck + unit tests |
| `npm run lint`, `npm run typecheck`, `npm test` | the three parts of `check` |
| `npm run test:db` | resets the local test database (shim + all migrations) and runs the SQL tests |
| `npm run test:race -- [n]` | the concurrency race tests n times in a row (default 10): NFR-03 evidence |
| `npm run test:e2e` | Playwright (Chromium): the main suite, then the accessibility and layout pass (`playwright.a11y.config.ts`); both start a production build and a dev server with placeholder env; screenshots in `/tmp/can2go-shots` |
| `npm run db:local -- start\|stop\|reset [--seed]\|psql` | the local test cluster |
| `npm run db:seed -- --local` | loads `supabase/seed.sql` (demo data) into the local test database; safe twice. For a Supabase project, run the file in the SQL editor |
| `npm run demo:clear -- --local` | removes the demo rows from the local test database; without `--local` it clears a real project (secret key in `.env.local`) |
| `npm run make-admin -- <email>` | makes a registered account an active admin on a real project (secret key in `.env.local`) |
| `npm run audit:rls` | prints the RLS and privilege audit of the local test database (`DATABASE_URL=… npm run audit:rls` for another database) |
| `npm run perf:db` | NFR-01 timing on the local test database: `menu_list()` and `place_order()` with 50 clients and ~300 dishes, then the reports over a year of generated orders |
| `npm run perf:http` | times `/` and `/help` on a running production build, 50 requests at a time |
| `npm run check:bundle` | the secret-in-bundle scan on its own |

## Demo accounts
The seed creates **no sign-in accounts** (only 12 fictional customers without sign-ins, for the history). For a demo, register these at `/register` on the demo project (fictional `@example.com` addresses):
1. **Owner**: register, then `npm run make-admin -- owner@example.com`.
2. **Staff**: register, then the owner sets the role to *Staff* in **Users**.
3. **Student**: register as *Student*; this is the phone in the demo.
4. **Faculty with credit**: register as *Faculty or employee*; the owner opens the customer in **Customers** and gives a ₱500 limit in the credit panel.

Before the canteen goes live, the owner clears the demo rows in **More → Demo data**.

## Demo script (about 8 minutes, plan §14)
1. **Phone view** (360 px). Menu: *Open until 5:00 PM*, *Today's specials*, *Rice meals*, search "adobo", a sold-out dish greyed out (FR-01).
2. Add Chicken adobo, Extra rice and Iced tea → checkout → *12:15 PM*, *Pay at the counter* → **#0xx Placed** (FR-02).
3. **Tablet, staff board.** The order arrives with the chime → **Start preparing** → the phone shows *Preparing* and a notification (FR-03, FR-04) → **Mark ready** → the phone's ticket turns yellow: "Ready for pickup".
4. **Hand over:** cash, ₱200 received → change ₱90.00 → *Picked up*; the receipt (FR-05).
5. **Credit:** the faculty demo account orders with *Charge to my account* → hand over → balance shown; staff record a credit payment (FR-05).
6. Staff mark *Leche flan* sold out → it greys out on the phone (BR-1). Show the race-test output: 20 tries for 5 servings → 5 orders (`npm run test:race -- 1`, NFR-03).
7. **Owner:** dashboard → *Sales by day* → *Top dishes* → *Credit balances* → print / CSV (FR-06).
8. A customer opens `/staff` → **403** (NFR-02). Narrow the window to 360 px (NFR-04).
9. `docs/TEST_CASES.md`: results mapped to the FR, NFR and US IDs.

**Quick smoke test without a backend** (a fresh clone, 5 minutes): `npm ci`, `npm run test:db`, `npm run build`, `npm run start`, open http://localhost:3000 (the menu says it didn't load: expected without Supabase) and http://localhost:3000/staff (HTTP 403 with a sign-in link). Then `npm run dev` and open http://localhost:3000/dev/ui/staff-board and http://localhost:3000/dev/ui/order-ready to see the board and the ticket with sample data.

## Building it further with Claude Code
`CLAUDE.md` is the project memory Claude Code reads at the start of every session; `.claude/agents/can2go-builder.md` is the builder agent used for each phase, and `CLAUDE_CODE_PROMPT.md` the kickoff prompt.
