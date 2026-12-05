# CAN2GO: project plan

**Web-based canteen ordering system (CSC 106 Software Engineering 1, Laboratory 5 SRS)**

| | |
|---|---|
| Version | 0.1, 26 Nov 2026. The owner asked for it to be built straight away; changes go in dated amendments at the end |
| Sources | CSC 106 Lab 5 SRS "CAN2GO", v1.1 (revised 18 Nov 2026), in `docs/source/`. Labs 1, 2 and 4, which the SRS cites, were not supplied |
| Team | CAN2GO, ABJI1: Alyzza Marie D. Lusica (project leader), Kent Jirome P. Magallanes, Andrea Nicole F. Jabagat. Instructor: Elbert S. Moyon |
| Conventions | FR-xx, NFR-xx, US-xx and SN-xx come from the SRS. Where the SRS's register (§3.1) and detail tables (§3.2) number things differently, this plan uses the **register** IDs (see Appendix A). **BR-1…BR-8** number the SRS §7 business rules in the order they're listed. Anything marked **DEMO** is a placeholder until the canteen gives the real value. |

---

## 1. Summary

Students at the canteen lose their break to long lines: one line to order and pay, then a crowd waiting for the food (SRS §1.1). CAN2GO moves the ordering step onto their phones:

- **Students and other customers** see today's menu and what is still available, order ahead, choose "as soon as possible" or a pickup time later today, and get a **pickup number**. They follow the order as it moves from *Placed* to *Preparing* to *Ready for pickup*, and are notified when it is ready. They pay at the counter, or charge it to a **credit account** if the canteen has given them one.
- **Canteen staff** work from one live **order board** (New, Preparing, Ready). New orders appear without reloading, one tap moves an order along, and the hand-over step records the payment. Staff also mark dishes sold out, record credit payments and read the reports.
- **The owner (admin)** manages the menu and prices, opening hours, staff accounts and credit limits, and reads the sales, top-items, wait-time, collections and credit reports.

Three rules must never break:
1. **An order is saved exactly once, completely, at the canteen's prices, and only if every dish is still available** (NFR-03, BR-1). One database transaction places it, a client request ID makes retries harmless, and row locks stop two students from buying the last serving. Race tests prove it.
2. **Only staff and admin reach management functions** (NFR-02, BR-5). The server answers HTTP 403, and Row Level Security blocks the same users in the database.
3. **Payments and credit are recorded correctly** (BR-4). The payment ledger is append-only (corrections are voids with a reason), all money math runs in SQL, and an order can only be handed over once it is paid or charged to an account.

The build runs in **8 increments** (Phases 0–7). Each one is traced to FR-01…FR-06 and NFR-01…NFR-04 and closed with acceptance checks. The stack is **Next.js + Supabase + Vercel** (§10), the same as the owner's other projects.

## 2. From the SRS to the build

No reference website was given; the SRS is the spec. This table lists what we take from it and what we settle.

| SRS | What it says | What the build does |
|---|---|---|
| §1.1, §2.1 | Reduce long lines and waiting times | Order ahead with a **pickup number**; the counter only hands over. The board sorts by pickup time, and the customer is told when the order is ready. |
| §2.2, FR-01, US-01, §5.1 | Menu browsing, food availability, food search | A public menu (no sign-in needed) with categories, search and per-dish availability: *Available*, *Only 3 left*, *Sold out*. Sold-out dishes stay listed but can't be added. |
| §2.2 "Student registration and records" (no FR) | Students register; the canteen keeps records | Accounts with privacy consent (§5.1), and customer records for staff. |
| FR-02, US-02, BR-1 | Order only available food; reject missing information | Checkout is re-checked on the server: availability, prices from the database, limits, opening hours. All-or-nothing. |
| NFR-03 | Zero lost or duplicate orders | A client request ID with a unique constraint, one transaction, and race tests (§8.5). |
| FR-03, US-03, BR-6 | Students view and track their order status | An order page with the ticket and status steps that updates live, plus *My orders*. |
| §3.2 "FR-05 Order Status and Notifications", BR-6 | Notify students about their orders | **In-app notifications** on every status change (bell, list, pop-up), plus a browser notification while the site is open, if the customer allows it. No SMS or email (they need a paid provider; see §4 Later). |
| BR-2 | Statuses: pending, processing, ready, completed | The same values in the database, shown as *Placed*, *Preparing*, *Ready for pickup* and *Picked up*. **We add `cancelled`**: the SRS has no way to drop an order that can't be made or isn't collected (§15 #4). |
| FR-04, US-04, BR-3 | Staff manage and update orders as they're processed | The live order board. The database enforces which status can follow which (§8.2). Cancelling needs a reason. |
| FR-05, US-05, BR-4, §6 Payment (ID, order, amount, status, balance) | Staff record and track payments or credits | A payment ledger: cash (with a change helper), GCash, Maya or bank with a reference number; **credit accounts** with a limit set by the admin; a balance per customer. Append-only with voids. **No payment gateway** (§1.2 excludes it). |
| FR-06, US-06 | Staff dashboard and basic reports for admin **or staff** | Dashboard tiles on the staff home, plus 5 reports with a date range, print layout and CSV. Staff and admin can both see them, as US-06 says. |
| §6 Report (ID, type, date, records) | Reports as an entity | Reports are computed on demand from stored records, so there is no report table. Each run is logged in the activity log (type, date range, who). |
| §2.3 user classes | Owner/Admin/Staff (full), Customer, System Support/IT | App roles `admin`, `staff` and `customer`. IT support works in the Supabase and Vercel dashboards and has no app role. We split "full access" so that prices, users, credit limits and settings are admin-only (§3, §15 #3). |
| NFR-01 | Menu and order information in ≤ 2 s | A server-rendered menu with a small payload and thumbnails. Measured in Phase 7. |
| NFR-04, §2.4 | Phones, tablets, desktops; common browsers | Phone-first. Tested at 360, 768 and 1280 px in Chromium (Firefox and WebKit aren't available on the current build machine). |
| §2.5 | Data accuracy depends on correct staff encoding | Pickers instead of free text, validation on the server, money computed in SQL, and an activity log for corrections. |
| §1.2, §7 BR-8 | Not included: delivery, other businesses, gateway, accounting/payroll, native app, social media | Out of scope (§4). |

## 3. Users and roles

| Role | Who | Can | Cannot |
|---|---|---|---|
| Visitor | Anyone | Browse the menu, prices and availability; see whether the canteen is open | Order (sign-in required) |
| Customer | Students, plus faculty, employees and visitors with an account | Order; cancel their own order while it is *Placed*; track orders; receive notifications; see their order history, payment status and credit account; edit their profile | See other customers; open any `/staff` page; change prices or statuses |
| Staff | Canteen crew at the counter and in the kitchen | Use the order board; change statuses; cancel orders with a reason; record order payments and credit payments; charge an order to a customer's account (within the limit); void their own entries on the same day; mark dishes sold out and set servings; pause online ordering; view customers and their history; view the dashboard and reports | Create or edit dishes and prices, categories, settings, users and roles, or credit limits; void other people's entries; clear demo data |
| Admin (owner) | Canteen owner or manager | Everything staff can do, plus the menu and prices, categories, opening hours and ordering rules, users and roles, credit limits and adjustments, voiding any entry, the activity log, and clearing demo data | Demote or deactivate the last admin |
| IT support | Technical custodian | Supabase and Vercel dashboards: backups, environment variables, deploys | (no in-app role) |

## 4. Scope

**MVP** (covers FR-01…FR-06 and NFR-01…NFR-04):
- Accounts: register with privacy consent, sign in and out, reset password, profile. Customer records for staff.
- Menu: categories; dishes with price, optional photo, availability and an optional servings count; *Today's specials*; a staff availability panel; admin menu management.
- Canteen status: opening days and hours, plus a staff switch that pauses online ordering with a message.
- Ordering: a cart kept on the device; checkout with a pickup time (as soon as possible, or a time later today), a payment choice (pay at the counter, or charge to my account) and notes; idempotent, all-or-nothing placement checked on the server; a pickup number and an order code.
- Tracking: the order page (ticket, status steps, live updates), *My orders*, and cancelling while *Placed*.
- Order board: live queue, one-tap status changes, cancel with a reason, order details, search.
- Notifications: an in-app list, a bell and pop-ups on every status change; an optional browser notification while the site is open; a new-order chime and tab badge for staff.
- Payments: order payments (cash with a change helper; GCash, Maya or bank with a reference number), charges to credit accounts, credit payments, admin adjustments, voids with a reason, payment status everywhere, and a printable receipt.
- Credit accounts: limit, status, balance, available credit and history.
- Dashboard and 5 reports (sales, top items, orders and wait times, payments and collections, credit balances), each with print and CSV.
- Admin: users and roles, settings, activity log, clearing demo data.
- Privacy page, help page, demo seed, and the course documents (test cases, user guide, deployment guide).

**Later** (logged in `docs/BACKLOG.md`):
- Push notifications when the site is closed (service worker + VAPID keys); SMS or email notifications (need a provider).
- Counter orders entered by staff for walk-in customers (POS mode), so every sale is in the reports.
- Online payment through a gateway (GCash/Maya): needs a merchant account, business verification and API keys.
- Dish options and sizes (e.g. a large drink), meal sets.
- Ordering for another day; "order again"; favorites.
- Estimated ready time learned from history; a separate kitchen display screen.
- Filipino-language UI.
- No-show tracking and blocking repeat no-shows.
- Ageing buckets in the credit report; credit statements.
- Ingredient inventory.

**Out of scope** (SRS §1.2, BR-8): delivery outside the canteen, other restaurants or businesses (one canteen only), advanced payment-gateway integration, accounting and payroll, a native mobile app, social-media integration, and anything unrelated to canteen ordering.

## 5. Feature specs

### 5.1 Accounts and customer records (§2.2 registration, NFR-02)
- **Register:** full name; email; password (at least 8 characters); "I am a…" (*Student*, *Faculty or employee*, *Visitor*); mobile number (optional, PH format, stored as `+639XXXXXXXXX`); student number (optional, students only; it helps staff recognise credit-account holders); and a **required privacy-consent checkbox** linking to `/privacy`. This creates the auth user, a profile with role `customer` and a linked customer record (database trigger).
- **Sign in** with email and password; **forgot / reset password** by email (needs custom SMTP for real use, §12); **profile** edit (name, mobile, student number). The email is shown read-only.
- **Staff:** a customer list with search (name, email, mobile, student number) and a detail page with orders, payments and the credit account. Staff-only notes live in a separate table customers can't read. The admin sets the credit limit and status (§5.7).
- **Deletion request:** the admin anonymizes the customer ("Deleted customer", contact details cleared, sign-in removed). This is refused while their credit balance isn't zero. Amounts and dates stay for the canteen's records.

### 5.2 Menu and availability (FR-01, US-01, BR-1)
- **Category:** name, glyph (an icon key), sort order, active. Seed (DEMO): Breakfast, Rice meals, Noodles, Snacks, Drinks, Desserts, Add-ons.
- **Dish:** name (≤ 60 characters), description (≤ 160, optional), category, price (₱, > 0, ≤ 9,999.99), photo (optional; JPEG, PNG or WebP ≤ 5 MB, resized in the browser to 960 px plus a 320 px thumbnail, both WebP), **available** (staff switch), **servings left today** (optional; empty = not counted), featured (admin), active (admin; inactive dishes are hidden), sort order.
- **Availability shown:** *Available*; *Only N left* when servings ≤ the threshold (DEMO 5); *Sold out* when the switch is off or servings reach 0. When orders use up the last serving, the dish turns *Sold out* by itself. Sold-out dishes stay in the list, greyed, without an add button.
- **Menu page (the home page):** canteen status line (*Open until 5:00 PM*; *Closed. Opens Monday at 7:00 AM*; *Online ordering is paused: {message}*); the customer's active order ticket pinned at the top; *Today's specials*; sticky category chips; search over names and descriptions; the list grouped by category with prices right-aligned in tabular figures and an optional thumbnail; tapping a dish opens a sheet with the photo, description, quantity stepper, note (≤ 100 characters) and **Add to order**.
- **Exceptions:** when the menu can't be loaded: "The menu didn't load. Check your connection, then try again." with **Try again**. An empty category says "Nothing in this category today."
- **Staff availability panel** (`/staff/menu`): every dish with a sold-out switch and a servings field, filtered by category. Changes reach open menus within seconds.
- **Admin:** dish create/edit/hide, photo upload, reorder; categories. Dishes that have been ordered can't be deleted, only hidden.
- **Price changes never touch placed orders**: each order line copies the name and price at the time of ordering.

### 5.3 Ordering (FR-02, US-02, NFR-03, BR-1)
- **Cart:** kept on the device (browser storage, wrapped in try/catch; it works in memory if storage is blocked). Limits from settings (DEMO: 15 lines, 10 of each dish). When availability changes, opening the cart re-checks it and marks sold-out lines.
- **Checkout** (sign-in required; after signing in the customer returns to checkout):
  - lines with steppers and notes; an order note (≤ 200 characters);
  - **pickup time:** *As soon as possible* (default) or *Later today*, in 15-minute slots from now + the lead time (DEMO 15 min) until 15 minutes before closing;
  - **payment:** *Pay at the counter* (default) or *Charge to my account*, shown only when the customer has an active credit account, with the available credit; disabled if it isn't enough (§5.7);
  - total and **Place order** (disabled while sending; the same request ID is reused if the customer taps again or the network retries).
- **Server:** `place_order` (§8.1) checks everything and saves the order and its lines in one transaction, or nothing.
- **After placing:** the customer lands on the order page with the ticket.
- **Exceptions:** missing or invalid input → field messages; a dish sold out meanwhile → "Leche flan just sold out. We took it out of your order." and the cart is updated; canteen closed or ordering paused → the status message; too many active orders → "You already have 3 orders in progress. Pick one up first."

### 5.4 Order tracking (FR-03, US-03, BR-6)
- **Order page** `/orders/[code]`: the **ticket** (pickup number large, order code small, canteen name and pickup counter); status steps *Placed → Preparing → Ready for pickup → Picked up* with times (a cancelled order shows the reason instead); pickup time; dishes, notes and total; payment status (*Unpaid*, *Paid by GCash*, *Charged to your account*); **Cancel order** while *Placed*.
- **Live:** a Supabase Realtime subscription to the customer's own order, with polling as the fallback (§8.4).
- **Ready moment:** the ticket switches to the bright stub-yellow state with "Ready for pickup. Show #047 at the counter." A pop-up appears, the phone vibrates if it can, and a browser notification is shown if the customer has allowed them.
- **My orders** `/orders`: *In progress* (ticket cards) and *Past* (date, pickup number, status, total).

### 5.5 Order board and status updates (FR-04, US-04, BR-2, BR-3)
- **Board** at `/staff`: columns **New** (pending), **Preparing** (processing) and **Ready** (ready), plus a collapsible *Done today* (picked up and cancelled). Sorted by pickup time; *As soon as possible* counts as the time it was placed.
- **Card:** pickup number (large), customer's first name and last initial, dishes × quantity with notes, pickup time (*ASAP* or *12:30 PM*), age (*8 min*), total, payment (*Unpaid*, *Paid*, *Charge to account*, *Charged*), one primary button: **Start preparing**, **Mark ready**, or **Hand over** (which opens the payment step when the order isn't paid). An overflow menu has **Cancel order** and **Details**.
- **Live:** new orders appear without reloading (Realtime on `orders`, polling fallback). A new-order chime (a switch; browsers need one tap before they allow sound) and the tab title "(2) New orders".
- **Status changes** are checked by the database (§8.2). Each change sends the status the staff member saw; if another staff member already moved the order, the change is refused with "This order was updated. The board has been refreshed."
- **Cancel reasons:** *Customer asked*, *Sold out*, *Not picked up*, *Canteen closing*, *Other* (note required). Cancelling a *Placed* order puts counted servings back.
- **Other staff tools:** order search and history (`/staff/orders`: date, status, pickup number, code, customer); the order detail page; the **Pause online ordering** switch with a message; a quick sold-out panel.
- **Phones:** tabs instead of columns.

### 5.6 Notifications (FR-03, BR-6; SRS §3.2 "FR-05")
- **Written by the database** whenever an order's status changes (a trigger), so no code path can forget one:

| Event | Title | Body |
|---|---|---|
| Placed | Order #047 placed | We'll tell you when it's ready. |
| Preparing | Preparing #047 | The kitchen has started your order. |
| Ready | #047 is ready | Show #047 at the pickup counter. |
| Picked up | Picked up | Thanks for ordering with CAN2GO. |
| Cancelled | #047 was cancelled | Reason: Sold out. |
| Charged to account | ₱110.00 charged to your account | Balance: ₱410.00. |
| Credit payment recorded | Payment received: ₱200.00 | Balance: ₱210.00. |

- **Contents:** the order number, status and amounts only. Never another customer's details.
- **Delivery:** a bell with the unread count; `/notifications` with *Mark all as read*; a pop-up when one arrives while the app is open; a browser notification if allowed (the customer is asked only after placing their first order, never on the first visit).
- **Realtime with a fallback** (§8.4).

### 5.7 Payments and credit accounts (FR-05, US-05, BR-4)
- **Ledger entry** (`payments`): order (optional), customer, kind, method, reference number (required unless the method is cash), amount, cash received (cash only, for the change shown on the receipt), recorded by and when, note, and void fields.
- **Kinds:**
  - `order_payment`: money received for an order (cash, GCash, Maya, bank, other);
  - `credit_charge`: the order total is put on the customer's account (no money moves);
  - `credit_payment`: money received toward the customer's balance;
  - `credit_adjustment`: admin only, plus or minus, with a required note (e.g. a write-off).
- **Settling an order:** exactly **one** non-voided `order_payment` or `credit_charge`, **equal to the order total**. The database enforces one per order. Payment status: *Unpaid*, *Paid ({method})* or *Charged to account*. A cancelled order can't be settled, and a settled order can't be cancelled until its entry is voided. **Hand over requires a settled order.**
- **Cash helper:** staff type the cash received; the change is shown; the amount recorded is the total.
- **Credit accounts** (admin): limit (DEMO default ₱0, meaning no credit), status (*active* or *suspended*). Balance, reserved and available are computed (§8.3). Credit payments can't exceed the balance. A suspended account can't be charged.
- **Customer:** *My account* shows the limit, balance, available credit and history, and every order shows its payment status.
- **Voids:** staff can void their own entries on the same day; admins can void any entry. A reason is required. Voided entries stay visible, struck through, and are left out of every total.
- **Receipt:** printable for an order, in a narrow layout (58/80 mm thermal printers) and A4: canteen, pickup number, code, dishes, total, payment, staff member and time.

### 5.8 Dashboard and reports (FR-06, US-06, SN-04)
- **Dashboard** (top of `/staff`, for staff and admin): orders today; in queue (new + preparing); ready and waiting; picked up; cancelled; **sales today** (picked-up orders); **collected today** by method; charged to accounts today; credit outstanding (all customers); sold out now (count and names); average wait today (placed → ready).
- **Reports** at `/staff/reports/[type]`, each with a date range (default: this week, Asia/Manila days), totals, a print layout (A4 portrait) and **CSV**:
  1. **Sales by day:** orders picked up, gross sales, average order value, sales by settlement (cash, GCash, Maya, bank, other, credit), and cancelled orders.
  2. **Top dishes:** quantity and sales per dish (picked-up orders); top 10 plus the full list.
  3. **Orders and wait times:** count by status; average and 90th percentile of *placed → ready* and *ready → picked up*; cancellations by reason; orders per hour.
  4. **Payments and collections:** entries by day, kind and method; cash expected in the drawer; voided entries listed separately.
  5. **Credit balances:** customers with a non-zero balance: limit, balance, available, last payment date, oldest unpaid charge.
- **Definitions:** *sales* are picked-up orders only. *Collections* are money received (order payments + credit payments). A credit order counts as a sale when it is picked up and as a collection when the customer pays the account.

### 5.9 Canteen settings (admin)

| Setting | DEMO value | Used by |
|---|---|---|
| Canteen name | BBC Cafeteria – CSU Main (D-108; was "CAN2GO Demo Canteen") | ticket, receipts, reports |
| Pickup counter / location | Pickup counter (D-108) | ticket, help page |
| Opening days and hours | Monday–Saturday, 7:00 AM–5:00 PM | ordering-open check, pickup slots |
| Online ordering paused + message | off | board switch, menu status line |
| Max orders in progress per customer | 3 | `place_order` |
| Max lines per order / max quantity per dish | 15 / 10 | cart, `place_order` |
| Pickup slot length / minimum lead time | 15 min / 15 min | checkout |
| "Only N left" threshold | 5 | menu |
| Default credit limit for new accounts | ₱0 (no credit) | credit accounts |
| Privacy notice version and contact | v1 / (the canteen operator) | consent, `/privacy` |

The canteen confirms every value before going live.

## 6. Sitemap

**Public:** `/` (menu: status, your active order, specials, categories, search) · `/help` (how ordering works) · `/privacy` · `/login` · `/register` · `/forgot-password` · `/reset-password`

**Customer (signed in):** `/cart` → `/checkout` → `/orders/[code]` (ticket, status, cancel) · `/orders` · `/notifications` · `/account` (profile, credit account)

**Staff `/staff`** (staff and admin; everyone else gets **403**): `/staff` (dashboard + order board) · `/staff/orders` · `/staff/orders/[code]` (details, status, cancel, payment) · `/staff/orders/[code]/receipt` · `/staff/menu` (availability) · `/staff/payments` (today's ledger, record a credit payment, void) · `/staff/customers` · `/staff/customers/[id]` · `/staff/reports/[type]`

**Admin only** (staff get 403): `/staff/menu/new` · `/staff/menu/[id]` (edit) · `/staff/menu/categories` · `/staff/settings` · `/staff/users` · `/staff/activity` · `/staff/data` (clear demo data)

**Dev only:** `/dev/ui` (fixture gallery; 404 in production)

**Server:** Server Actions that call Postgres functions (RPC): `menu_list`, `canteen_status`, `place_order`, `cancel_my_order`, `staff_set_order_status`, `staff_cancel_order`, `record_order_payment`, `charge_order_to_credit`, `record_credit_payment`, `admin_credit_adjustment`, `void_payment`, `set_dish_availability`, `admin_save_dish`, `admin_set_role`, `admin_set_credit_account`, `staff_dashboard`, `report_*`. Route handlers: the auth callback (use the path the current Supabase SSR docs give), `/api/reports/[type].csv` (staff and admin), `/api/health`.

## 7. Key flows

1. **A student orders ahead** (US-01, US-02, US-03). Phone → menu (*Open until 5:00 PM*) → *Rice meals* → Chicken adobo with rice → add *Extra rice* and *Iced tea* → cart ₱110.00 → checkout (signs in) → *Later today, 12:15 PM* → *Pay at the counter* → **Place order** → ticket **#047 Placed**.
2. **The kitchen works the board** (US-04). Tablet: #047 appears under *New* with a chime → **Start preparing** → the student's ticket shows *Preparing* and a notification → **Mark ready** → the student gets "#047 is ready" → at the counter, **Hand over** → cash, ₱200 received → change ₱90.00 → *Picked up*.
3. **The last serving.** Two students order the last serving of Leche flan in the same second. One order succeeds; the other student sees "Leche flan just sold out" and the cart is updated.
4. **A double tap on weak signal.** The student taps **Place order** twice and the browser retries. One order, one ticket.
5. **Credit** (US-05). The admin gives a faculty member a ₱500 limit. They order with *Charge to my account* (available credit shown) → staff hand over → *Charged* → balance ₱410.00 → on Friday, staff record a ₱200 cash credit payment → balance ₱210.00.
6. **Cancellations.** A student cancels while *Placed* (the servings go back). At closing, staff cancel a *Ready* order that wasn't collected (*Not picked up*).
7. **The owner's review** (US-06). Dashboard → *Sales by day* for this week → *Top dishes* → *Credit balances* → print or CSV.
8. **Security.** A customer opens `/staff` and gets **403**.

## 8. Special subsystem: the order engine and live updates

### 8.1 Placing an order (FR-02, NFR-03, BR-1)
`place_order(lines, pickup_at, payment_preference, note, client_request_id)` is one SQL function and one transaction:
1. The caller is an active customer with a customer record (`auth.uid()`; the client never sends a customer ID).
2. **Idempotency:** take a transaction-level advisory lock on the `(customer_id, client_request_id)` pair, so repeats of the same request run one after another. If an order with that pair exists, return it unchanged. The unique constraint is the final guard.
3. Ordering is open: inside today's hours (Asia/Manila) and not paused. A chosen pickup time must be today, on a slot, at least the lead time ahead and before closing.
4. Limits: orders in progress < max (DEMO 3); 1–15 lines; quantity 1–10.
5. **Lock the dishes in id order** (`SELECT … FOR UPDATE`), then check each is active and available and has enough servings when counted. Otherwise raise `DISH_UNAVAILABLE:<dish id>` and save nothing.
6. **Copy names and prices from the database**; the client's prices are ignored. The total is computed in SQL.
7. **Credit** (when *Charge to my account*): lock the customer's credit account row; require active status and available ≥ total (§8.3).
8. Decrement counted servings (`servings_left - qty`, with `CHECK (servings_left >= 0)` as the final guard).
9. Take the next **pickup number** for today: `insert into daily_counters(day, last_pickup_no) values (today, 1) on conflict (day) do update set last_pickup_no = daily_counters.last_pickup_no + 1 returning last_pickup_no`. Shown as three digits (#047); it restarts every canteen day.
10. Generate the **code** `C2G-` + 6 characters from an alphabet without look-alikes (no 0/O, 1/I/L); retry on collision.
11. Insert the order and lines; the trigger writes the *Placed* notification and the activity log.

```sql
create unique index orders_request_uq on orders (customer_id, client_request_id);
create unique index orders_pickup_no_uq on orders (order_day, pickup_no);
alter table menu_items add constraint servings_not_negative check (servings_left is null or servings_left >= 0);
create unique index one_settlement_per_order on payments (order_id)
  where kind in ('order_payment', 'credit_charge') and voided_at is null;
```

Errors are raised with stable keys (`DISH_UNAVAILABLE`, `ORDERING_CLOSED`, `TOO_MANY_ACTIVE_ORDERS`, `NOT_ENOUGH_CREDIT`, `INVALID_PICKUP_TIME`, …). The Server Action maps each key to a friendly message.

### 8.2 Status machine (BR-2, BR-3)

| From | To | Who | Rule |
|---|---|---|---|
| pending | processing | staff | |
| pending | cancelled | the customer (own order) or staff (with a reason) | counted servings go back |
| processing | ready | staff | |
| processing | cancelled | staff (with a reason) | |
| ready | completed | staff | the order must be settled (§5.7) |
| ready | cancelled | staff (with a reason, e.g. *Not picked up*) | |
| completed, cancelled | (none) | | final |

- **Any cancellation is refused while the order has a non-voided settlement entry** (an order paid in advance at the counter, for example). Void the entry first.

- `staff_set_order_status(order_id, expected_status, new_status)` refuses the change when the current status isn't `expected_status`. Two staff members tapping at once can't skip a step.
- Every step stores who and when (`accepted_at/by`, `ready_at`, `completed_at/by`, `cancelled_at/by`). These feed the wait-time report.
- One trigger writes the customer's notification and the activity-log row for every change.

### 8.3 Money (FR-05, BR-4)
- Amounts are `numeric(10,2)` in PHP. **All money math runs in SQL.** The browser only formats, as ₱1,234.00.
- **Formulas:**
  - line total = unit price × quantity; order total = Σ line totals
  - payment status = *Paid ({method})* if a non-voided `order_payment` exists, *Charged to account* if a non-voided `credit_charge` exists, otherwise *Unpaid*
  - balance = Σ credit charges − Σ credit payments + Σ adjustments (non-voided)
  - reserved = Σ totals of the customer's orders in progress with *Charge to my account*
  - available = max(0, limit − balance − reserved)
- **Worked examples** (DEMO prices: Chicken adobo with rice ₱75, Extra rice ₱15, Iced tea ₱20, Turon ₱15, Bottled water ₱20):

| # | Case | Result |
|---|---|---|
| 1 | Adobo + Extra rice + Iced tea | total **₱110.00** |
| 2 | 2 × Turon + Bottled water | total **₱50.00** |
| 3 | #1 paid in cash, ₱200 received | recorded ₱110.00, change **₱90.00**, *Paid (cash)* |
| 4 | #1 paid by GCash with no reference number | **rejected** |
| 5 | #1 paid ₱100 | **rejected** (must equal the total) |
| 6 | GCash ₱110 voided (wrong reference), then cash ₱110 | *Paid (cash)*; the voided entry stays visible and is left out of totals |
| 7 | Limit ₱500, balance ₱300, one order in progress charging ₱80 | available **₱120.00** |
| 8 | …then a new ₱110 credit order | **accepted**; available ₱10.00 |
| 9 | …or instead a ₱130 credit order | **rejected**: "Only ₱120.00 available on your account" |
| 10 | The ₱110 credit order is handed over | charge ₱110; balance **₱410.00**; available ₱10.00 |
| 11 | Credit payment ₱200 (cash) | balance **₱210.00**; available ₱210.00 |
| 12 | Credit payment ₱500 while the balance is ₱210 | **rejected** |
| 13 | Admin adjustment −₱10 ("rounding") | balance **₱200.00** |
| 14 | The account is suspended | *Charge to my account* is hidden and staff can't charge it |
| 15 | A *Placed* credit order is cancelled | reserved drops; available goes back up |

### 8.4 Live updates and their fallback (FR-03, FR-04, NFR-01)
- **Supabase Realtime, Postgres Changes** on `orders` (the staff board; each customer's own orders) and `notifications` (own rows only). RLS decides which rows each subscriber receives. A migration adds both tables to the `supabase_realtime` publication (guarded so it also runs on the local test database).
- **Fallback:** if the channel isn't joined within 5 s, or drops, poll instead (order page every 15 s, bell every 30 s, board every 10 s) and refresh when the window regains focus. The UI shows *Live* or *Updating every 15 s* quietly.
- One small reducer merges events and poll results, so both paths render the same state. It is unit tested; Realtime itself is **not verifiable on the build machine** (no Supabase) and is reported as such.

### 8.5 Tests that guard the engine
- **Race tests** (run on every DB test run):
  1. 20 parallel `place_order` calls with the same request ID → exactly 1 order.
  2. A dish with 5 servings and 20 parallel one-serving orders → exactly 5 orders; servings end at 0.
  3. ₱100 available and 5 parallel ₱60 credit orders → exactly 1 accepted.
  4. 20 parallel orders from different customers → 20 distinct pickup numbers.
- **All-or-nothing:** an order with one sold-out line saves nothing and leaves every servings count unchanged.
- **Status machine:** every from/to pair, for every role, in a table-driven test (§8.2).
- **Money:** every row of §8.3 in a table-driven test.
- **RLS per role:** anonymous, customer A, customer B, staff and admin against every table and RPC.

## 9. Data model

All tables have `created_at` (and `updated_at` where rows change). Demo rows carry `is_demo = true`. **RLS is enabled in the same migration that creates the table.**

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | `id` (= auth user), `role` (`customer`/`staff`/`admin`), `full_name`, `is_active` | SRS "User". `role` and `is_active` change only through the admin RPC; a trigger blocks other changes; the last admin is protected |
| `customers` | `id`, `user_id` (nullable, unique), `full_name`, `email`, `mobile`, `customer_type` (`student`/`employee`/`visitor`), `student_no`, `privacy_consent_at`, `privacy_notice_version`, `anonymized_at`, `is_demo` | SRS "Student/Customer". `user_id` is null for demo customers (and later for counter customers) |
| `customer_notes` | `customer_id` (PK), `note`, `updated_by` | staff and admin only |
| `categories` | `id`, `name`, `slug`, `icon`, `sort_order`, `is_active` | |
| `menu_items` | `id`, `category_id`, `name`, `description`, `price`, `photo_path`, `thumb_path`, `is_available`, `servings_left`, `is_featured`, `is_active`, `sort_order`, `is_demo` | SRS "Food/Menu". Search index on name + description |
| `settings` | one row: everything in §5.9 | public read through `canteen_status()`; admin write |
| `orders` | `id`, `code` (unique), `order_day`, `pickup_no`, `customer_id`, `status`, `pickup_at` (null = ASAP), `payment_preference` (`counter`/`credit`), `note`, `total`, `client_request_id`, `placed_at`, `accepted_at`, `accepted_by`, `ready_at`, `completed_at`, `completed_by`, `cancelled_at`, `cancelled_by`, `cancel_reason`, `cancel_note`, `is_demo` | SRS "Order". Status and money change only through RPCs |
| `order_items` | `id`, `order_id`, `menu_item_id`, `item_name`, `unit_price`, `quantity`, `line_total` (generated), `note` | name and price copied at order time |
| `daily_counters` | `day` (PK), `last_pickup_no` | pickup numbers |
| `payments` | `id`, `order_id` (nullable), `customer_id`, `kind`, `method`, `reference_no`, `amount`, `cash_received`, `recorded_by`, `recorded_at`, `note`, `voided_at`, `voided_by`, `void_reason`, `is_demo` | SRS "Payment". Append-only: a trigger refuses updates (except voiding through the RPC) and deletes |
| `credit_accounts` | `customer_id` (PK), `credit_limit`, `status` (`active`/`suspended`), `updated_by` | balance is computed (§8.3) |
| `notifications` | `id`, `user_id`, `order_id`, `kind`, `title`, `body`, `read_at`, `created_at` | SRS "Notification". Written by triggers only; the customer may only set `read_at` |
| `activity_log` | `id`, `actor_id`, `action`, `entity`, `entity_id`, `details` (jsonb), `created_at` | append-only; IDs, not personal data. Report runs are logged here (SRS "Report") |

**Functions:** `canteen_now()` and `canteen_today()` (Asia/Manila; DB tests pin them with a setting that API requests can't use), `menu_list()`, `canteen_status()`, `order_payment_status(order)`, `credit_summary(customer)`, the RPCs in §6, `staff_dashboard()`, `report_*`, `clear_demo_data()`.

**For the team's ERD (SRS Appendix B):** Customer 1–* Order 1–* OrderItem *–1 MenuItem *–1 Category. Order 1–0..1 settlement Payment; Customer 1–* Payment (credit payments, adjustments); Customer 1–0..1 CreditAccount; Order 1–* Notification; User (profile) 1–0..1 Customer. Reports are computed, not stored.

**Access rules that matter most:**
1. Customers read only their own customer row, orders, order lines, payments, credit account and notifications (through `customers.user_id = auth.uid()`). They write orders **only** through `place_order` and `cancel_my_order`; direct inserts and updates are denied.
2. Anonymous users and customers read the menu through `menu_list()` and `canteen_status()` (SECURITY DEFINER, active dishes only, no internal columns).
3. Staff and admin writes go through role-checked RPCs. Admin-only RPCs cover dishes and prices, categories, settings, users and roles, credit limits and adjustments, voiding other people's entries, and clearing demo data.
4. `profiles.role`, `profiles.is_active`, `customers.user_id`, order status and money columns, and every payment column can't be changed by a direct UPDATE.
5. Storage: `menu-photos` is public read with admin-only writes.
6. Realtime: `orders` and `notifications` are in the publication, and RLS filters what each subscriber receives.

**Seed data** (`is_demo`; removed by `npm run demo:clear`):
- Settings with the DEMO values; the 7 categories.
- **32 dishes** typical of a Philippine school canteen with DEMO prices (silog meals, rice meals such as adobo, sinigang, caldereta and fried chicken, pancit, turon, banana cue, kwek-kwek, siopao, iced tea, sago't gulaman, leche flan, extra rice…). No photos: the list uses category glyphs. Three dishes have servings counted, and one is sold out.
- 12 fictional customers (`@example.com`, `0917-000-00xx`); 3 have credit accounts, one with a balance.
- Today's orders in every status (2 new, 2 preparing, 1 ready, several picked up, 1 cancelled), plus 14 days of history for the reports: picked-up orders paid by each method, credit charges and payments, one voided entry and cancellations with reasons. Dates are relative to "today".
- **The seed creates no sign-in accounts.** Staff and admin demo accounts are made by registering and then running `npm run make-admin` (README).

## 10. Stack and environment variables

| Layer | Choice | Why |
|---|---|---|
| Web app | **Next.js** (App Router, TypeScript strict, Server Components + Server Actions). *Check the installed major version's conventions in its own docs (`node_modules/next/dist/docs/`), e.g. the request-interceptor file name.* | server-rendered menu for NFR-01; the owner's usual stack |
| UI | Tailwind CSS + small hand-written components; `lucide-react` for icons; Radix primitives only where a native element can't do the job | full control of the look; accessible behaviour |
| Database | **Supabase Postgres** | RLS (NFR-02), transactions and constraints (NFR-03) |
| Auth | Supabase Auth, email + password | §2.2 registration |
| Live updates | Supabase Realtime (Postgres Changes) + polling fallback | FR-03, FR-04 |
| Files | Supabase Storage (`menu-photos`, public read) | |
| Validation | zod on every Server Action; the SQL functions re-check | |
| Time | one `lib/time.ts` helper; Asia/Manila computed on the server | |
| Tests | Vitest (unit, components); SQL tests against local Postgres 16; Playwright (Chromium; 360 / 768 / 1280); a small load script for NFR-01 | |
| Hosting | Vercel (functions in Singapore) + Supabase (Singapore region) | latency for PH users |

| Env var | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server | newer Supabase naming (older projects: anon key). Check the current docs |
| `SUPABASE_SECRET_KEY` | **server-only scripts** (`make-admin`, seed with photos, anonymize) | older name: service_role. Never imported by app code that reaches the browser |
| `NEXT_PUBLIC_SITE_URL` | both | auth email links, receipts |

**The app must build and run with placeholder env values and fail soft** (empty states and a small "backend not configured" note in development; never a crash).

## 11. Brand and design

> **Amended 29 Nov 2026 (D-108): the BBC Cafe theme.** The business that will use CAN2GO is **BBC Cafeteria – CSU Main** ("BBC Cafe", Caraga State University, Butuan City, est. 2025; "Brew. Bite. Connect."). Customers see the cafe's brand; CAN2GO stays as the ordering system's name in small type. The palette, the assets and the look below were rewritten from the cafe's logo and its space; behaviour, type, layout and elevation rules are unchanged. The original CAN2GO palette (leaf actions on a cool canvas) is in D-02 and D-104.

**Assets**

| Asset | Status | Use |
|---|---|---|
| BBC Cafe logo: blobby black "BBC" overlapping a red "Cafe", with the "BREW. BITE. CONNECT. \| EST. 2025 CSU MAIN" box, on cream | **The cafe's own** (`brand/bbc/bbc-logo.jpg`, 960 × 960, kept as supplied). `scripts/brand/make-bbc-assets.py` separates its three inks (cream, black, red) per pixel and writes transparent and inverted (on-ink) versions; nothing is redrawn | the customer header, the footer, the staff header |
| Wordmark ("BBCafe" alone) | Crop of the logo without the box (its words are unreadable at header size) | headers (`bbc-wordmark*.webp`, 420 px wide = 3× the header) |
| Lockup (with the box) | Crop of the whole logo | large sizes only (documents, the gallery) |
| App icon / favicon | "BBC" alone, as on the cafe's wall, on the logo's cream | `app/favicon.ico` (16/32/48), `app/icon.png` 512, `app/apple-icon.png` 180, manifest 192/512 |
| CAN2GO mark and wordmark | The original system mark (D-02), kept in `brand/logo/` and `public/brand/` for documents | the app shows "CAN2GO" as text |
| Dish photos | **None supplied.** The design works without photos (category glyphs). Real photos come from the cafe later | menu, specials |

Purple appears only on the cafe's AI-made Facebook cover, not in its logo: it is not used.

**Colour** (contrast computed with the WCAG formula; normal text needs 4.5:1, non-text and large text 3:1; `lib/design/tokens.test.ts` checks every pair)

| Token | Hex | Role | Contrast |
|---|---|---|---|
| `ink` | `#1F1F1F` | the logo's black: text; the header, the menu board, selected chips | 16.09:1 on paper · 12.91:1 on canvas · white on it 16.48:1 |
| `muted` | `#5A5243` | secondary text (warm grey) | 7.53:1 on paper · 6.04:1 on canvas · 5.45:1 on well |
| `canvas` / `paper` / `well` | `#EEE3C7` / `#FFFCF5` / `#E5D8B6` | page (the logo's cream) / cards, sheets, tables (a warm white one step above it) / sunken areas (segmented tabs) | |
| `line` / `line-strong` | `#E8DEC6` / `#8A7F6C` | dividers / input borders | line-strong 3.84:1 on paper, 3.08:1 on canvas (non-text) |
| `red` | `#FD3333` | **the logo's red**: the logo, large lettering on ink ("menu" in the menu title), marks (the current staff nav item's underline, unread dots) | 4.47:1 on ink (large text and marks only) · 2.89:1 on canvas, 3.60:1 on paper: **never text on a light surface** |
| `red-deep` | `#BF1D24` | **actions**: filled buttons (white text), the order bar, links, the current item on light bars; report chart bars | white on it 6.15:1 · 4.81:1 on canvas · 6.00:1 on paper |
| `red-deeper` | `#9A171C` | pressed / hover | white on it 8.36:1 |
| `stub` | `#FFCA3A` | **the ticket** and the *Ready* moment (the lounge's yellow beanbag); never text on light | ink on it 10.80:1 · 10.80:1 on ink (prices on the board) · 1.20:1 on canvas (decoration only) |
| `slat` | `#C47A2C` | the wood slat wall, stained dark behind the board's titles (`public/brand/slat-wall.svg`); decoration on ink only | lightest stained tone `#463625`: white 11.57:1, white/75 7.32:1, stub 7.58:1, red 3.14:1 (large) |
| `leaf` on `leaf-tint` | `#2E6A1F` on `#E2EFD3` | banana leaf: *Ready* chip, success, switches that are on, done steps | 5.48:1 · white on leaf 6.57:1 · 5.14:1 on canvas |
| `amber` on `#FFF1CC` | `#7A4D00` | *Placed* chip; paused | 6.47:1 |
| `achuete` on `#FDEDE4` | `#A63A0A` | *Preparing* chip | 5.70:1 |
| `muted` on `#DDD5C4` | | *Picked up* chip; disabled | 5.28:1 |
| `chili` on `#FDE6E1` | `#A3231A` | *Cancelled* chip; errors; destructive buttons (white on chili 7.47:1) | 6.25:1 · 5.85:1 on canvas |
| `focus` | `#1F5FD6` | focus ring (2 px + offset); **stub yellow on the ink board** (blue is 2.88:1 on ink) | 5.59:1 on paper · 4.49:1 on canvas · 4.04:1 on well · stub on ink 10.80:1 |

**Food palette** (category identity only, never a status; from the cafe's lounge and stalls): `mango` #765000 / #FFE7A3 (Breakfast, the yellow beanbag), `wood` #8A4512 / #F7DDBF (Rice meals, the slat wall), `kiwi` #48661A / #E3F0C6 (Noodles, the kiwi cushion), `orange` #A33D00 / #FFDDC4 (Snacks, the orange beanbag), `coffee` #6B4430 / #EBDCCF (Drinks, Dear Coffee), `pink` #A8155E / #FFD9EA (Desserts, the pink beanbag and Bubbly Babe Cakes); Add-ons keep leaf, "general" muted. Each deep hue is ≥ 5.08:1 on its tint and ≥ 6.36:1 on paper; each tint ≥ 12.3:1 on ink.

**Who gets which colour.** Red is the one action colour (filled buttons, the order bar, links). A *choice* is a state, not an action: selected chips, segments and radio cards are **ink** (white text 16.48:1), and checkboxes/radios use `accent-color: ink`. The add (+) on each menu row is ink too, so the red order bar is the screen's one filled red. Errors and destructive buttons are `chili`, a darker brick red than `red-deep`; they always come with an icon or a verb ("Cancel order"). The ticket is stub yellow, so it never reads as a button or an error.

**Elevation (D-104).** Depth follows hierarchy, never decoration. Shadows are tinted with a warm espresso brown (rgb 58 42 20, D-108) so they belong to the cream page; filled buttons have a red contact shadow. Each level a tight contact shadow plus a softer ambient one; tokens in `app/globals.css`:

| Level | Token | Used for |
|---|---|---|
| sunken | `bg-well` + `inset-shadow-well` | segmented tabs (report tabs, the board's phone tabs) |
| resting | `shadow-1` | lists, tables, forms, info panels (the board's figures are one panel), secondary buttons |
| raised | `shadow-2` | what you act on: specials tiles, board cards (open lanes on the canvas; a new order sits at `shadow-3` with a stub ring), the headline report figure, the pinned category bar |
| lifted | `shadow-3` | hover on raised cards (`lift`, 1 px up unless reduced motion), the header once scrolled, menus, toasts |
| modal | `shadow-4` | dialogs and sheets |
| bars / buttons | `shadow-up` / `shadow-press` | the sticky bottom bars / filled buttons (light top edge; pressed sinks 1 px) |

The ticket keeps its own warm paper shadow that follows the notches. Fields sit slightly below the surface. Print is flat. No card inside a card and no side bars on rounded boxes (Impeccable); one filled action per screen (Taste; per-card actions on the board excepted). No gradients or glass; a sideways-scrolling row (category chips, specials on phones) hides its scrollbar and fades the edge with more content; from 768 px it wraps.

**Type**
- **Big Shoulders** (variable, `@fontsource-variable/big-shoulders`; check its axes, fall back to `big-shoulders-display`): a condensed signage face that matches menu boards and claim stubs. Used for **pickup numbers**, the wordmark, page titles and dashboard figures. Never for running text.
- **Figtree** (`@fontsource-variable/figtree`): UI and body. Prices and money columns use tabular figures (`font-variant-numeric: tabular-nums`).
- Scale (rem, 16 px base): 0.875 / 1 / 1.125 / 1.375 / 1.75 / 2.5, with the pickup number on the ticket at 4.5–6 rem. Body line height 1.5; headings 1.1. Lines under 72 characters.
- Self-hosted through `@fontsource` (no runtime Google Fonts call).

**Look and feel: the claim stub at BBC Cafe.** In Philippine canteens you pay, get a numbered stub and wait for your number to be called. CAN2GO keeps that ritual and moves it to the phone. **The ticket is the one bold element**: a stub-yellow card with notched sides, a perforation and the number in Big Shoulders (yellow, not red, so it never competes with the red actions or reads as an error; the lounge's beanbags are this yellow). Everything around it comes from the cafe: the **logo's cream** as the page, **ink** for text and the header (the black steel frame), **red** for what you do. **The menu board (D-106, D-108):** the customer header, the status line and the titles of the menu and the sign-in pages sit on the board; behind the titles and the footer runs the cafe's **slat wall**, its amber wood slats stained dark (a hand-made SVG tile, not a gradient); "menu" is lettered in the logo's red; today's specials are ink tiles with stub-yellow prices; the menu list reads like a printed menu (dotted leaders to the price, the category glyph once per section). Working pages (cart, checkout, order, account) stay on the quiet cream. **Food palette (D-107, D-108):** each category has its own colour from the lounge and the stalls (never used for a status) on its chip icon, heading badge, specials well and dish glyph. The banderitas of D-107 are gone: they came from a generic carinderia, not from this cafe. **Footer:** the wordmark, "Brew. Bite. Connect.", the cafe's name and place, and "Order ahead with CAN2GO".

```
Menu (phone, 360 px)                  Order page                         Board (tablet / laptop)
┌──────────────────────────────┐      ┌────────────────────────────┐     New (2)        Preparing (3)   Ready (1)
│ BBCafe│Order ahead     🔔  ☰ │      │ BBCafe│Order ahead      🔔 │     ┌───────────┐  ┌───────────┐   ┌───────────┐
│ Open until 5:00 PM           │      │╭──────────────────────┬───╮│     │ 048  ASAP │  │ 045 12:15 │   │ 044       │
│╭─────────────────────╮       │      ││ Pickup number        ┆ ● ││     │ Ana R.    │  │ Ben T.    │   │ Paid cash │
││ 047  Preparing       │ ←your│      ││ 047                  ┆   ││     │ 2 Adobo   │  │ 1 Pancit  │   │ 1 Silog   │
│╰─────────────────────╯ order │      ││ Show it at the       ┆   ││     │ 1 X.rice  │  │ "no egg"  │   │           │
│ Today's specials  ▢ ▢ ▢      │      ││ pickup counter       ┆   ││     │ 4 min     │  │ 11 min    │   │ 2 min     │
│ (Breakfast)(Rice meals)(…)   │      │╰──────────────────────┴───╯│     │[Start    ]│  │[Mark ready]   │[Hand over]│
│ ⌕ Search the menu            │      │ ✓ Placed 11:52              │     └───────────┘  └───────────┘   └───────────┘
│ Rice meals                   │      │ ✓ Preparing 11:58           │
│ Chicken adobo          75.00 │      │ ○ Ready for pickup          │     Phones: tabs (New · Preparing · Ready)
│ with rice               [+]  │      │ ○ Picked up                 │
│ Pork sinigang          85.00 │      │ 1 Chicken adobo      75.00  │
│ Only 3 left             [+]  │      │ Total               110.00  │
│ Beef caldereta         95.00 │      │ Pay at the counter          │
│ Sold out                     │      │ [ Cancel order ]            │
├──────────────────────────────┤      └────────────────────────────┘
│ [ View order (3)    ₱110.00 ]│
└──────────────────────────────┘
```

**Principles**
- **The pickup number is the hero** everywhere a customer looks: the menu (pinned ticket), the order page, notifications. Staff cards lead with it too.
- **A menu board, not a photo grid.** A canteen rarely has good food photos, so the menu is a list with prices right-aligned in tabular figures; thumbnails appear when photos exist. *Today's specials* is the only image-led strip.
- **Phone-first, one thumb.** The main action sits in a sticky bottom bar. Tap targets ≥ 44 px. The menu at 360 px has one column and no horizontal scroll.
- **Status = icon + word**, never colour alone (Placed: clock; Preparing: flame; Ready: bell; Picked up: check; Cancelled: x).
- **Motion only when something changes:** the ticket flips to stub yellow on *Ready*; a new order slides into the board. `prefers-reduced-motion` turns both into instant changes.
- **No template chrome:** no gradients, glass, stock illustrations, all-caps eyebrow labels, "A · B · C" meta strings or arrows appended to button text. Radii follow hierarchy (the ticket is the only notched shape).
- **Copy:** plain English, sentence case, active voice. Buttons say what happens (*Place order*, *Mark ready*, *Hand over*) and the result echoes the verb ("Order placed"). Dates like "Thu, 26 Nov"; times like "12:15 PM"; money like "₱1,100.00". Errors say what happened and how to fix it.
- **Staff screens** are table-first on desktop and cards on phones, keyboard friendly, with print styles for receipts and reports.

## 12. Security, privacy and trust

**Access control (NFR-02, BR-5), in three layers:**
1. **Request guard:** every `/staff` route answers **HTTP 403** (a page with a sign-in link) unless the user is active staff or admin. Admin-only pages answer 403 to staff. One pure function decides; the request interceptor, the staff layout, each page and each Server Action call it.
2. **Server Actions** re-check the role and validate input with zod.
3. **Database:** RLS on every table; status and money change only through role-checked SQL functions.

An automated sweep requests every `/staff` route as anonymous, customer and staff, and asserts the status code.

**Orders and money:**
- Prices, totals, availability, limits and the customer's identity are decided in SQL, never taken from the browser.
- The request ID makes resubmits harmless; the ledger is append-only; every status and money change is in the activity log.
- **Spam guard:** the in-progress order limit, line and quantity limits, Supabase's auth rate limits, and generic sign-in errors.

**Other controls:**
- **The secret key is used only by server-side scripts.** A post-build check fails if it appears in the browser bundles. `.env*` is gitignored; `.env.example` has blank values.
- Uploads: images only, ≤ 5 MB, resized in the browser (Supabase's server-side image transforms need a paid plan).
- **Security headers:** a CSP (self + the Supabase URL over https and wss for Realtime), `frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, a minimal `Permissions-Policy`.
- CSV exports guard against formula injection; `npm audit` runs in Phase 7; no unused packages.

**Privacy (Data Privacy Act of 2012, RA 10173).** This is not legal advice. The canteen operator is the personal information controller; if the canteen is run by the university, CSU's Data Protection Officer should review the notice.
- A privacy notice page and a **required consent checkbox** at registration (timestamp and notice version stored).
- **Data minimization:** name, email, optional mobile, optional student number, orders, payments and credit records. **No course, year level, grades or ID photos**: the Act lists information about a person's education among sensitive personal information, so we keep school data to the optional student number and the DPO should confirm it's needed.
- Customers can view and edit their profile. Deletion requests are handled by anonymizing (§5.1).
- **Breach response:** the NPC and affected people must be notified within **72 hours** of knowing about a breach that requires notification (NPC Circular 16-03). `docs/DEPLOY.md` will carry a one-page incident checklist.
- **Registration with the NPC** is mandatory for organizations with 250+ employees, those processing sensitive personal information of 1,000+ people, or processing likely to pose a risk to people's rights (NPC Circular 2022-04). The canteen operator or the DPO should confirm whether it applies.
- **Minors:** if the canteen also serves students under 18, the DPO should decide whether parental consent is needed.

**Hosting terms that matter beyond the class demo:**
- **Vercel Hobby** is for personal, non-commercial use. A canteen running its business on it should move to Pro or another host.
- **Supabase Free** pauses a project after a week of low activity, allows **2 active free projects** (across the organizations you own or administer), and has **no automatic backups**. Real use needs Pro (daily backups) or scheduled exports (`docs/DEPLOY.md`). The class demo is fine on free tiers.
- **Supabase's built-in email** only reaches the project's team members and has a very low hourly limit. Sign-up confirmation and password reset for real customers need **custom SMTP**. For the demo only, email confirmation can be switched off.

## 13. Build phases

Each phase is one increment, closed by acceptance checks that the lead re-runs itself: a builder's "done" is a claim until then. Sizes are relative (S, M, L).

| Phase | Increment | Requirements (stakeholder need) | Course evidence it produces |
|---|---|---|---|
| 0 | Environment and design system | none | repo, design tokens, first screenshots |
| 1 | Accounts, roles, customer records | §2.2 registration, NFR-02 (SN-04) | 403 sweep and RLS results |
| 2 | Menu and availability | FR-01, NFR-01 partial, NFR-04 (SN-01) | menu screenshots, query tests |
| 3 | Ordering and order tracking | FR-02, FR-03, NFR-03 (SN-01, SN-02) | race-test output |
| 4 | Order board, notifications, order payments | FR-04, FR-03 + BR-6, FR-05 partial (SN-03) | status-machine tests, board screenshots |
| 5 | Credit accounts, voids, receipts | FR-05 (SN-03) | money-table tests, receipts |
| 6 | Dashboard and reports | FR-06, NFR-02 (SN-04) | sample reports |
| 7 | Testing, hardening, handover | all NFRs | TEST_CASES, USER_GUIDE, DEPLOY |

### Phase 0 · Foundations (S)
**Deliverables:**
- Next.js app (TypeScript strict) with the §11 tokens in Tailwind and self-hosted Big Shoulders and Figtree.
- Customer shell (header with mark + wordmark, status-line slot, bell slot, account menu; sticky bottom-bar slot) and staff shell (top navigation on tablet and desktop, bottom navigation on phones).
- Supabase server and browser clients that fail soft on placeholder env; one env module.
- `supabase/migrations/…_extensions_and_enums.sql` (extensions, enums for roles, order status, payment kind and method, cancel reason, customer type).
- Local Postgres test harness (shim with `auth`, `storage` and the `supabase_realtime` publication; reset; DB smoke test).
- Scripts: `check` (lint + typecheck + unit), `test:db`, `test:e2e`, `build`; Playwright (Chromium) with screenshots at 360 and 1280 px.
- `/dev/ui` gallery: colour and type tokens, buttons, inputs, the 5 status chips, the **ticket** (Placed / Preparing / Ready / Picked up / Cancelled), menu rows (available / only 3 left / sold out), the cart bar.
- Brand files in `public/brand/` (favicon, app icons, mark, lockup); `.env.example`; `CLAUDE.md` commands; `docs/PROGRESS.md`, `docs/DECISIONS.md`, `docs/BACKLOG.md`.

**Accept:**
- `npm run check`, `npm run test:db` (smoke) and `npm run build` pass with placeholder env.
- `/` renders at 360 and 1280 px with no horizontal scroll, showing the friendly "menu didn't load" state when no backend is configured (screenshots reviewed).
- `/dev/ui` shows every status chip with an icon and a word, and the ticket in all five states; the colour pairs used are the ones in the §11 table.
- No secrets in the repo.

### Phase 1 · Accounts, roles, customer records (M) (§2.2 registration, NFR-02, BR-5)
**Deliverables:**
- `profiles`, `customers`, `customer_notes` and `activity_log` with RLS; role helper functions; a sign-up trigger that creates the profile and customer from the sign-up metadata (consent required); protected-column triggers.
- Register (consent, customer type, optional mobile and student number), sign in/out, forgot/reset password, `/account` profile.
- The `/staff` guard (one pure access function, used everywhere), the 403 page, admin-only pages returning 403 to staff.
- `/staff/users` (admin): list, change role, deactivate, last-admin guard. `/staff/customers`: list, search, detail (orders appear from Phase 3).
- `/privacy` (template marked "for review by the canteen operator and DPO") and `/help`.
- `npm run make-admin -- <email>` to promote the first admin.

**Accept:**
- Anonymous and customer requests to `/staff` and every `/staff/*` route get **HTTP 403**; staff get 200 on staff pages and 403 on admin-only pages (automated sweep).
- RLS tests: customer A can't read B; a customer can't change their own role; staff read all customers but can't change roles; anonymous users read none.
- The sign-up trigger stores the consent time and notice version; a sign-up without consent is rejected by the database.
- The last admin can't be demoted or deactivated (test).
- E2E register → sign in → edit profile runs when `E2E_SUPABASE=1`; otherwise it is reported "not verified (needs a Supabase project)".

### Phase 2 · Menu and availability (M) (FR-01, US-01, BR-1, NFR-01 partial, NFR-04)
**Deliverables:**
- `categories`, `menu_items` and `settings` with RLS; `menu_list()`, `canteen_status()`, `canteen_now()`; the `menu-photos` bucket and policies.
- The menu home page (status line, specials, category chips, search, list, dish sheet, empty and error states); the device cart with the bottom bar and `/cart` (its checkout button leads to sign-in, then a placeholder until Phase 3).
- `/staff/menu` availability panel; admin dish create/edit with photo resize and thumbnail; categories; `/staff/settings` (hours, pause, limits).
- Seed: categories, 32 DEMO dishes and settings (`npm run db:seed -- --local`).

**Accept:**
- The menu lists only active dishes, grouped by category; sold-out dishes show but can't be added; *Only N left* appears at or below the threshold (DB and component tests).
- Search matches names and descriptions case-insensitively, and the category filter returns exactly the matching seed rows (DB test).
- Staff can switch availability and set servings but can't create or edit dishes or prices (RLS + 403); admins can.
- `canteen_status()` returns open, closed and paused correctly at pinned times, including before opening, after closing and on Sunday (tests).
- `menu_list()` exposes no internal columns (test). No horizontal scroll at 360 px.

### Phase 3 · Ordering and order tracking (L) (FR-02, FR-03, US-02, US-03, NFR-03, BR-1, BR-6)
**Deliverables:**
- `orders`, `order_items`, `daily_counters` and `notifications` (with the *Placed* notification), with RLS.
- `place_order` (all of §8.1 except the credit check, which arrives in Phase 5) and `cancel_my_order`.
- Checkout (pickup time: ASAP or slots later today; notes; *Pay at the counter*), the order page (ticket, steps, live updates with the polling fallback), *My orders*, cancel while *Placed*.
- Unit tests for slot generation and the live-update reducer.

**Accept:**
- **Race: 20 parallel `place_order` calls with the same request ID create exactly 1 order.**
- **Race: a dish with 5 servings and 20 parallel one-serving orders → exactly 5 succeed; servings end at 0 and never go negative.**
- An order with one sold-out or hidden dish is rejected entirely: nothing saved, servings unchanged.
- Prices come from the database; a tampered client price has no effect (test).
- Ordering is refused when the canteen is closed or paused, over the in-progress limit, or above the line and quantity limits (tests).
- Pickup numbers are unique per day and restart on a new day (pinned "today").
- A customer reads only their own orders, lines and notifications; can cancel only their own *Placed* order; can't insert orders directly (RLS tests).
- The order page in each status renders from fixtures in `/dev/ui` (screenshots at 360 and 1280 px reviewed).

### Phase 4 · Order board, notifications and order payments (L) (FR-04, US-04, FR-03 + BR-6, FR-05 partial, BR-2, BR-3)
**Deliverables:**
- `staff_set_order_status` (expected-status check) and `staff_cancel_order` (reasons; servings back from *Placed*); the status trigger writing notifications and the activity log.
- `payments` (all kinds defined; append-only trigger; one-settlement index) and `record_order_payment` (cash with change, GCash/Maya/bank/other with a reference). Hand over requires a settled order.
- The board at `/staff` (New / Preparing / Ready / Done today), live updates with the polling fallback, the new-order chime switch and tab count, the pause switch, the quick sold-out panel; `/staff/orders` (search, history); `/staff/orders/[code]` (details).
- Customer notifications: bell, `/notifications`, pop-ups, the optional browser notification on *Ready* (permission asked after the first order).
- A migration adding `orders` and `notifications` to the Realtime publication (guarded).

**Accept:**
- Every allowed transition succeeds and every other one is refused, for every role (table-driven DB test of §8.2). A stale expected status is refused.
- Each status change creates exactly one notification for the order's customer, with the §5.6 text, and none for anyone else (DB test).
- Hand over is refused until the order is settled; a non-cash payment without a reference is refused; a payment that isn't equal to the total is refused; a second settlement is refused (DB tests).
- Payments can't be updated or deleted directly by anyone (trigger + RLS test); customers can't insert payments.
- The board renders at 1280 and 768 px (columns) and 360 px (tabs) from fixtures (screenshots reviewed).
- Realtime: "not verified (needs a Supabase project)"; the polling fallback and the reducer pass their unit tests.

### Phase 5 · Credit accounts, voids and receipts (M) (FR-05, US-05, BR-4)
**Deliverables:**
- `credit_accounts`; `credit_summary()`; RPCs `charge_order_to_credit`, `record_credit_payment`, `admin_set_credit_account`, `admin_credit_adjustment`, `void_payment`; the credit check in `place_order` (lock the account row; reserved).
- *Charge to my account* at checkout (with available credit); *Charge to account* in the hand-over step; `/staff/payments` (today's ledger by method, record a credit payment, void with a reason); the credit panel on the customer page (admin sets limit and status); the credit section of `/account`; the printable receipt.

**Accept:**
- **Every row of the §8.3 table passes** as a table-driven DB test.
- **Race: ₱100 available and 5 parallel ₱60 credit orders → exactly 1 accepted.**
- Voided entries are left out of totals but stay visible with the reason; staff can void only their own entries on the same day; admins can void any.
- A credit payment larger than the balance is refused; a suspended account can't be charged.
- The staff and customer pages show the same payment status and balance for the same order and account (fixtures).
- The receipt prints on a narrow (80 mm) and an A4 layout without cut-off text (screenshots).

### Phase 6 · Dashboard and reports (M) (FR-06, US-06, SN-04, NFR-02)
**Deliverables:**
- `staff_dashboard()` and `report_sales`, `report_top_dishes`, `report_orders`, `report_payments`, `report_credit` (date ranges in Asia/Manila days).
- Dashboard tiles on `/staff`; `/staff/reports/[type]` with totals, print layout and CSV (`/api/reports/[type].csv`, with a BOM and the formula-injection guard); each run logged.
- Report fixtures for `/dev/ui`.

**Accept:**
- Each report's totals equal a direct SQL sum over the seed (test).
- Sales count only picked-up orders; collections count money received and never credit charges (test).
- Wait-time averages and the 90th percentile match hand-computed values on fixture orders (test).
- Customers and anonymous users get 403 on `/staff/reports/*` and the CSV route; staff and admin get 200.
- The print preview fits A4 portrait without cut-off columns (screenshot).

### Phase 7 · Hardening, NFR checks and handover (M)
**Deliverables:**
- Security pass: an RLS audit script and a test that fails on any table without RLS or with an unexpected anonymous grant; security headers and CSP; the secret-in-bundle check after `build`; `npm audit`.
- Accessibility pass: keyboard use, labels, focus, contrast, reduced motion.
- NFR checks: `menu_list()` and `place_order` p95 with 50 concurrent clients and ~300 dishes on local Postgres; the production build of `/` timed locally; Chromium at 360, 768 and 1280 px.
- `/staff/activity` (admin) and `/staff/data` (clear demo data).
- `docs/TEST_CASES.md` (ID → FR/NFR/US/BR → steps → expected → result from the automated runs), `docs/USER_GUIDE.md` (customer, staff, admin), `docs/DEPLOY.md` (Supabase and Vercel step by step, env vars, migrations, seed, first admin, SMTP, checking the Realtime publication, backups and exports, incident checklist).
- README with setup and a demo smoke test.

**Accept:**
- All tests pass and the build is clean; `npm audit` shows no high or critical issues in production dependencies (or each is explained).
- NFR-01: p95 ≤ 2.0 s for the menu and order queries under load locally; end-to-end on a deployed app is "not verified" until it's deployed.
- NFR-02: the 403 sweep and the RLS audit are clean.
- NFR-03: the race tests pass 10 runs in a row.
- NFR-04: no horizontal scroll or overlap at the 3 widths in Chromium (Firefox and WebKit "not verified: engine unavailable").
- A fresh clone that follows the README runs the DB tests and builds.

## 14. Demo script (about 8 minutes)

1. **Phone view** (360 px). Menu: *Open until 5:00 PM*, *Today's specials*, *Rice meals*, search "adobo", a sold-out dish greyed out (FR-01).
2. Add Chicken adobo, Extra rice and Iced tea → checkout → *12:15 PM*, *Pay at the counter* → **#0xx Placed** (FR-02).
3. **Tablet, staff board.** The order arrives with the chime → **Start preparing** → the phone shows *Preparing* and a notification (FR-03, FR-04) → **Mark ready** → the phone's ticket turns yellow: "Ready for pickup".
4. **Hand over:** cash, ₱200 received → change ₱90.00 → *Picked up*; the receipt (FR-05).
5. **Credit:** the faculty demo account orders with *Charge to my account* → hand over → balance shown; staff record a credit payment (FR-05).
6. Staff mark *Leche flan* sold out → it greys out on the phone (BR-1). Show the race-test output: 20 tries for 5 servings → 5 orders (NFR-03).
7. **Owner:** dashboard → *Sales by day* → *Top dishes* → *Credit balances* → print / CSV (FR-06).
8. A customer opens `/staff` → **403** (NFR-02). Narrow the window to 360 px (NFR-04).
9. `docs/TEST_CASES.md`: results mapped to the FR, NFR and US IDs.

## 15. Assumptions and open decisions

Defaults are in **bold**. Change any of them by number.

1. **Stack: Next.js + Supabase + Vercel.** The SRS leaves tools open (§5.3). Confirm the instructor doesn't require a specific stack; the team will need to explain the code at their defense.
2. **One canteen** (the SRS excludes other businesses). Its name, counter and hours are settings.
3. **Staff vs admin:** staff run orders, payments and availability and see reports; **prices, dishes, settings, users and credit limits are admin-only**. (The SRS gives "full" access to Owner/Admin/Staff together.)
4. **Statuses:** pending → processing → ready → completed, **plus `cancelled`** (not in the SRS). Customers cancel only while *Placed*; staff cancel any time before pickup, with a reason.
5. **The menu is public;** ordering needs an account.
6. **Pickup:** as soon as possible, or a 15-minute slot later today, within opening hours. No ordering for other days, no delivery.
7. **Payment is recorded by staff** at the counter: cash, GCash, Maya, bank or other with a reference number. **No gateway.** The amount recorded must equal the order total (no partial payments).
8. **Credit accounts are off by default:** the admin gives a limit to specific customers. Orders can be charged at checkout or at the counter; staff record credit payments; no interest or fees.
9. **Hand over requires payment** or a charge to the customer's account.
10. **Servings counts are optional per dish;** the sold-out switch always works.
11. **Limits (DEMO):** 3 orders in progress per customer, 15 lines per order, 10 of each dish.
12. **Hours (DEMO):** Monday–Saturday, 7:00 AM–5:00 PM; staff can pause online ordering.
13. **Notifications are in-app** (plus a browser notification while the site is open). No SMS, email or push.
14. **Reports are visible to staff and admin** (US-06).
15. **Student number is optional;** no other school data.
16. **English UI, Asia/Manila time, PHP currency.**
17. **Free tiers for the class demo;** a real canteen needs paid tiers (§12).
18. **Course documents** (test cases, user guide, deployment guide) are built in Phase 7. ERD, DFD and use-case diagrams drawn from the real schema are **optional**.
19. **Repo:** `KurtIsrael12/can2go`; commits by `kurtisrael12` with **no co-author lines**; **pushed after every phase** (confirmed by the owner).
20. **Execution:** built here phase by phase with builder subagents (Opus, high effort), continuing without waiting between phases. **No Supabase project is created yet** (the owner will set it up).

## 16. What needs a person

- **Supabase:** create the project (Singapore). Free accounts allow 2 active projects, so you may need to pause one. Put the URL and keys in env vars (never in chat or the repo), run the migrations, and check that `orders` and `notifications` are in the Realtime publication.
- **Vercel:** create the project and env vars (and the plan tier, if a real canteen will use it).
- **Email:** custom SMTP for sign-up confirmation and password reset, or turn off email confirmation for the demo.
- **The canteen:** the real menu and prices, hours, pickup counter, limits, credit policy and who gets credit, photos of the dishes, and review of the privacy notice (with CSU's DPO if the university runs the canteen).
- **The team or instructor:** stack approval (#1), the staff/admin split (#3), the added `cancelled` status (#4), and which course diagrams they need.
- **Accounts:** register the first admin and run `npm run make-admin -- <email>`; promote staff in `/staff/users`.

## 17. Cut order if time runs short

Cut from the top. Each line costs less than the one below it.
1. Activity-log viewer (the log is still written)
2. CSV export (keep print)
3. Orders-and-wait-times report (keep the average wait on the dashboard)
4. Browser notifications and the new-order chime (keep the in-app bell and live board)
5. Pickup time slots (keep *As soon as possible*)
6. Dish photos (keep category glyphs)
7. *Today's specials* strip
8. Servings counts (keep the sold-out switch)
9. Credit adjustments (keep charges and payments)
10. Settings UI (seed fixed values; the pause switch stays)

**Never cut:** server-side prices and availability; the request-ID idempotency and the race tests; the status machine in the database; hand over only when settled; the append-only ledger; the 403 guard and RLS; privacy consent; keeping the secret key out of the browser.

---

## Appendix A: notes on the SRS for the team's next revision

These don't block the build; the plan settles each one as noted.

1. **Two numberings for the FRs.** The register (§3.1) and the detail tables (§3.2) disagree from FR-03 on:

| Register (§3.1) | Detail table (§3.2) |
|---|---|
| FR-03 students view and track order status (US-03) | FR-03 Order Management (staff) |
| FR-04 staff manage and update orders (US-04) | FR-04 Order Processing and Payment |
| FR-05 staff record and track payment or credit (US-05) | FR-05 Order Status and Notifications |

   Student order tracking has no detail table, and notifications have no register entry or user story. Suggestion: make the detail tables follow the register, and add a US/FR pair for notifications. This plan uses the register IDs and cites notifications as FR-03 + BR-6.
2. **Traceability (§9):** SN-01 (view menu) points to FR-02; it should be FR-01. SN-02 (order without lines) points to FR-03; it should be FR-02 (and FR-03 for tracking).
3. **"Student registration and records"** (§2.2) and **"food search"** (§5.1) have no FR. Suggestion: an FR for registration, and search folded into FR-01.
4. **No `cancelled` status** in §7; orders that can't be made or aren't collected need one.
5. **Two sections are numbered 2.3** (User Classes, and User Stories).
6. **§8, "Data" row** repeats the Canteen Staff text. Suggested: "Menu items, prices and availability are entered correctly and kept up to date by staff."
7. **§7, last bullet** ends "are not include" → "are not included."
8. **Names and versions:** the approval record says "Adrea Nicole F. Jabagat" (cover: Andrea); the cover says v1.0, 6 Oct 2026, while the revision history ends at 1.1 on 18 Nov 2026 (and 1.0 is dated 7 Oct).
9. **Hidden footers:** the file still holds a first-page and an even-page footer reading "CSC 106 – Software Engineering 1 | RENEntal | Laboratory 5" (left from a template). They don't show today, because "Different first page" and "Different odd & even pages" are off, but they would appear if either option is switched on. Retype or delete them in Word under Header & Footer.
10. **Empty heading** right after §1.2 Scope.
11. **§1.4 References** list Labs 1, 2 and 4, but revision 0.1 says the draft is based on Labs 1–4.
12. **User classes (§2.3)** give Owner/Admin/Staff the same "full" access, while US-06 and NFR-02 treat admin and staff separately. Say which functions are admin-only.
13. **NFR-01** would be easier to verify with a condition, e.g. "95% of menu and order page loads complete within 2 s on a typical mobile connection".
14. **Payment (§6):** define the statuses (unpaid, paid, charged to account) and what "balance" means (the customer's credit balance).

---

## Amendments

| Date | Decision | What changed |
|---|---|---|
| 29 Nov 2026 | D-108 to D-112 | **BBC Cafe theme.** The business is BBC Cafeteria – CSU Main. §11 rewritten (assets, colour, look and feel), §5.9 demo name and counter; migration `20261129090000_bbc_cafe_settings.sql` moves the settings defaults. Behaviour, data model and security are unchanged |
