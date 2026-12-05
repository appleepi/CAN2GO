# Deploying CAN2GO

Step by step, from an empty Supabase account to a working canteen site on Vercel. Written for the student team and the canteen's IT person. Do the steps once, in order; allow about an hour.

| You need | Notes |
|---|---|
| A Supabase account | the free plan is fine for the class demo (see "Free-tier limits" below) |
| A Vercel account | the Hobby plan is fine for the class demo; a canteen running its business on it should use Pro (Vercel Hobby is for personal, non-commercial use) |
| A computer with Node 22+ and git | to run the one-off scripts (make the first admin, clear demo data) |
| A copy of the repository | `git clone <repo URL>`, then `npm ci` in the folder |

> **Keep the secret key secret.** Supabase gives you a *publishable* key (`sb_publishable_…`, safe in the browser; older projects call it the *anon* key) and a *secret* key (`sb_secret_…`; older projects: *service_role*). The secret key bypasses every access rule. It goes only in your own `.env.local` (gitignored) for the scripts in `scripts/`. The app itself never uses it, and **it does not go into Vercel**. Never put it in chat, email, screenshots or the repository. The build fails on purpose if a secret reaches browser code (`npm run check:bundle` runs after every `npm run build`).

---

## 1. Create the Supabase project
1. Sign in to the Supabase dashboard → **New project**.
2. Name: `can2go` (any name works). Region: **Southeast Asia (Singapore)**, the closest to the Philippines.
3. Choose a strong database password and keep it in a password manager (you need it for exports, step 12).
4. Wait until the project is ready.

## 2. Apply the database migrations, in order
The database is built by the SQL files in `supabase/migrations/`. They must run **in file-name order**, each one **once**.

| # | File | What it adds |
|---|---|---|
| 1 | `20261126120000_extensions_and_enums.sql` | `pgcrypto`, `pg_trgm`, the status and payment types |
| 2 | `20261127100000_accounts_and_customers.sql` | profiles, customers, staff notes, the activity log, the sign-up trigger, roles |
| 3 | `20261127120000_menu_and_settings.sql` | categories, dishes, settings, the public menu functions |
| 4 | `20261127120100_menu_photos_storage.sql` | the `menu-photos` bucket and its rules |
| 5 | `20261127140000_orders.sql` | orders, order lines, pickup numbers, notifications, `place_order` |
| 6 | `20261127140100_orders_realtime.sql` | puts `orders` and `notifications` in the Realtime publication |
| 7 | `20261127160000_board_and_payments.sql` | the payments ledger, status changes, hand-over |
| 8 | `20261127180000_credit_and_voids.sql` | credit accounts, voids, deletion requests |
| 9 | `20261127200000_reports.sql` | the dashboard and the five reports |
| 10 | `20261127220000_hardening.sql` | the activity log viewer, clearing demo data, Phase 7 fixes |
| 11 | `20261127230000_review_fixes.sql` | final review fixes: available credit never above the limit, deleted or switched-off accounts can't edit their details, unpaid picked-up orders |
| 12 | `20261129090000_bbc_cafe_settings.sql` | BBC Cafe (D-111): the settings defaults become "BBC Cafeteria – CSU Main" / "Pickup counter"; the row is renamed only if it still holds the untouched demo values |

**Option A, Supabase CLI** (needs the CLI to download; works on a normal machine):
```bash
npx supabase init                       # once: the repository has no supabase/config.toml, and link needs one
npx supabase login
npx supabase link --project-ref <ref>   # <ref> is in the project URL: https://<ref>.supabase.co
npx supabase db push                    # applies every migration not applied yet, in order
```
`supabase init` adds `supabase/config.toml` for the CLI; the migrations and `supabase/seed.sql` stay as they are. If it asks about editor settings, either answer is fine. (Not verified on the build machine: the CLI can't be downloaded there.) Option B needs none of this.
Don't use `--include-seed`; the demo data is step 7.

**Option B, SQL editor** (nothing to install): Dashboard → **SQL Editor** → New query. Open each file above, copy all of it, paste, **Run**. One file at a time, in the table's order; each must finish without an error before the next. Running a file twice fails with "already exists", which means it was already applied.

Never run `supabase/tests/00_shim.sql` on a real project: it fakes Supabase for the local tests only.

## 3. Check the Realtime publication, the bucket and the access rules
In the SQL editor:
```sql
-- must list exactly: notifications, orders
select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1;

-- must show menu-photos, public = true
select id, public from storage.buckets;
```
If the first query lists nothing, Realtime isn't on for those tables: run migration 6 again, or in the dashboard open **Database → Publications → supabase_realtime** and switch on `orders` and `notifications`. Without it the site still works: the board and order pages fall back to refreshing every 10–15 seconds.

Then paste `scripts/audit/rls-audit.sql` into the SQL editor and run it (or `DATABASE_URL=<connection string> npm run audit:rls`). A clean result: every table has RLS on, `anon_grants` is `-` everywhere, and the "functions without a fixed search_path" section is empty. The automated version of this check is `tests/db/07_hardening.test.ts`.

## 4. Copy the keys
Dashboard → **Project Settings → API Keys** (the names have changed over time; look for the project URL, the publishable key and the secret key):
- Project URL → `NEXT_PUBLIC_SUPABASE_URL`
- Publishable key → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- Secret key → `SUPABASE_SECRET_KEY` (**your `.env.local` only**)

On your computer, copy `.env.example` to `.env.local` and fill in the four values (the site URL comes in step 5).

## 5. Create the Vercel project
1. Vercel dashboard → **Add New → Project** → import the GitHub repository. Framework: Next.js (detected). Build command and output: the defaults.
2. **Environment variables** (Production, and Preview if you use it):

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | the project URL from step 4 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key |
| `NEXT_PUBLIC_SITE_URL` | the site's public address, e.g. `https://<your-project>.vercel.app` (no trailing slash). **Required in production**: sign-up and password-reset emails link to it, and the site refuses to send those emails without it |

Do **not** add `SUPABASE_SECRET_KEY` to Vercel. The app doesn't use it.

3. Project Settings → **Functions** → region: **Singapore** (closest to the database).
4. **Deploy**. When the Supabase URL or the site URL changes, **redeploy**: the security headers (the allowed Supabase address in the Content-Security-Policy) are fixed at build time.

## 6. Auth: site URL, redirect, email
Supabase dashboard → **Authentication**:
1. **URL Configuration**: Site URL = your `NEXT_PUBLIC_SITE_URL`. Add `https://<your site>/auth/callback` to the Redirect URLs.
2. **Email**. Supabase's built-in email only reaches the project's team members and has a very low hourly limit. Choose one:
   - **For the class demo only**: in the Email provider settings, switch off **Confirm email**. New accounts can sign in at once. Password reset emails still use the built-in sender (team members only).
   - **For real customers**: set up **custom SMTP** (the SMTP settings under Authentication) with a mail provider the canteen chooses, and keep **Confirm email** on.
3. Accounts are created only through the site's **/register** page: the database refuses a sign-up without the privacy consent, so "Add user" in the Supabase dashboard fails on purpose.

## 7. Demo data (for the class demo)
SQL editor → paste the whole of `supabase/seed.sql` → **Run**. It adds the DEMO settings, 7 categories, 32 dishes with DEMO prices, 12 fictional customers (`@example.com`, `0917-000-00xx`, no sign-ins), 3 credit accounts, today's orders and 14 days of history for the reports. Every row is marked as demo. It is safe to run twice (it adds nothing the second time). The dates are relative to the day you run it; run it on the morning of the demo for "today's" orders.

Remove it before going live: **More → Demo data → Clear demo data** in the app (admin), or `npm run demo:clear` on your computer (uses the secret key in `.env.local`).

## 8. The first admin (the owner)
1. Open the site → **Create an account** with the owner's email. (If email confirmation is on, confirm the email first.)
2. On your computer, with `.env.local` filled in (step 4):
   ```bash
   npm run make-admin -- owner@example.com
   ```
   It finds the account and makes it an active admin. It never prints the key.
3. Sign out and in again. The account menu now has **Staff pages**.

## 9. Staff accounts
Each crew member registers at **/register**. The owner opens **Users**, finds them and sets the role to **Staff**. To remove access: **Deactivate** (or set the role back to Customer). The last active admin can't be demoted or deactivated.

## 10. Smoke test on the real site (10 minutes)
Use two devices or two browsers (one signed in as a customer, one as staff), following the demo script in `README.md`:
1. Phone: the menu shows *Open until …* (inside the DEMO hours, Mon–Sat 7:00 AM–5:00 PM Philippine time), add dishes, check out, **Place order** → a ticket with a pickup number.
2. Staff board: the order appears without reloading (if it takes about 10 seconds, Realtime isn't on: step 3). **Start preparing**, **Mark ready**: the phone's ticket turns yellow. **Hand over** with cash.
3. Open `/staff` as the customer → "This page is for canteen staff" (403).
4. Owner: **Reports → Sales by day** → **Download CSV**.

The automated browser tests that need a real project run with:
```bash
E2E_SUPABASE=1 npx playwright test e2e/accounts-live.spec.ts
```
(with the real values in `.env.local` and **Confirm email** switched off; they register a test account `e2e-<number>@example.com`, so use a demo project. Add `E2E_STAFF_EMAIL` and `E2E_STAFF_PASSWORD` of a staff account to also check staff 200 / admin-only 403).

## 11. Before real customers use it
- The canteen confirms every DEMO value in **Settings** and the real menu and prices.
- The privacy notice (`/privacy`) is reviewed by the canteen operator (and CSU's Data Protection Officer if the university runs the canteen); the privacy contact is set in Settings. The DPO also decides whether students under 18 need parental consent.
- Custom SMTP is set up and **Confirm email** is on (step 6).
- Demo data is cleared (step 7).
- Plans: a business should not run on Vercel Hobby (non-commercial) or on a Supabase free project (pauses, no backups). Move both to paid plans, or at least do step 12 every week.

## 12. Free-tier limits, backups and exports
**Supabase Free** (check Supabase's pricing page; these change):
- At most **2 active free projects** per account. Pause or delete an old one if you hit the limit.
- A free project **pauses after about a week without activity**. The site then shows "The menu didn't load". Open the dashboard and **Restore** the project; open the site once a few days before a demo.
- **No automatic backups** on the free plan (paid plans have daily backups).

**Export the data yourself** (weekly while on the free plan, and before any big change). Get the connection string from the dashboard (**Connect**), with the database password from step 1:
```bash
pg_dump "<connection string>" --schema=public --data-only --format=custom --file=can2go-$(date +%F).dump
```
(`pg_dump` comes with PostgreSQL; use version 16 or newer.) Keep the files somewhere private: they contain customers' names and contact details. A quick spreadsheet copy of one table: Table Editor → the table → **Export to CSV**. The reports' **Download CSV** gives the figures for a date range.

## 13. Incident checklist (personal data breach)
For when customer data may have been seen, changed or lost by someone who shouldn't have it (a leaked secret key, a lost laptop with an export, a wrong role given to an account). This is a checklist, not legal advice. The canteen operator is the personal information controller under the Data Privacy Act of 2012 (RA 10173).

1. **Contain it now.** Rotate the leaked key (Supabase: create a new secret key and delete the old one; update `.env.local`), deactivate the misused account in **Users**, pause online ordering if needed.
2. **Write down** what happened, when it was discovered (the clock starts then), which data and roughly how many people. The **Activity log** shows who changed roles, payments and records.
3. **Tell the canteen operator and the Data Protection Officer** the same day.
4. **72 hours.** Under NPC Circular 16-03, when a breach requires notification, the National Privacy Commission and the affected people must be notified **within 72 hours** of knowing about it. The DPO decides whether it requires notification and sends it.
5. **Fix the cause**, then check it is fixed (`npm run audit:rls`, `npm run test:db`).
6. **Keep a record** of the incident and what was done, even if no notification was required.

## 14. Updating the site later
- Code: push to the main branch; Vercel deploys it.
- New migrations: apply only the new files, in order (step 2), **before** the deploy that needs them.
- Changed the Supabase URL or the site URL: update Vercel's environment variables and redeploy.

## Troubleshooting
| What you see | Likely cause |
|---|---|
| "The menu didn't load" on every page | the Supabase project is paused, or the URL/key in Vercel is wrong (redeploy after fixing) |
| The board updates only every 10 seconds | `orders` isn't in the Realtime publication (step 3) |
| Sign-up says email links aren't set up | `NEXT_PUBLIC_SITE_URL` is missing in Vercel (step 5) |
| Sign-up emails never arrive | built-in email reaches team members only: custom SMTP, or switch off Confirm email for the demo (step 6) |
| `make-admin` says no account uses that email | register at /register first (step 8) |
| A staff member gets 403 on the board | their role is still Customer, or the account is deactivated (step 9) |
