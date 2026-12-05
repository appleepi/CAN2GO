-- =============================================================================
-- CAN2GO DEMO data (plan §5.2, §5.9, §9 "Seed data")
--
--   * the canteen settings with the DEMO values of §5.9
--   * the 7 categories, each with a glyph (no dish photos: the list shows glyphs)
--   * 32 dishes typical of a Philippine school canteen, with DEMO prices
--     (the §8.3 worked examples use Chicken adobo with rice ₱75, Extra rice ₱15,
--     Iced tea ₱20, Turon ₱15 and Bottled water ₱20). Three dishes have servings
--     counted: Pork sinigang with rice (3: "Only 3 left"), Beef caldereta with
--     rice (0: sold out) and Leche flan (8). Four are featured.
--   * (Phase 3) 12 fictional customers without sign-in accounts (@example.com,
--     0917-000-00xx) and today's orders: 3 Picked up (paid: cash with ₱200
--     received, GCash and Maya with DEMO references), 1 Cancelled, 1 Ready,
--     2 Preparing (one paid in advance in cash) and 2 Placed, with real pickup
--     numbers from daily_counters and totals from the DEMO prices (Phases 3-4).
--   * (Phase 6) 14 days of order history for the reports, after the marker
--     "DEMO HISTORY (Phase 6)" at the end of this file.
--
-- Every row is is_demo = true. Prices and dishes are DEMO values: the canteen
-- replaces them before going live. No sign-in accounts are created (§9).
--
-- Safe to run twice: existing rows are left alone (ON CONFLICT DO NOTHING on the
-- unique names and slugs; demo customers are matched by email), so it never
-- overwrites the owner's edits. Today's demo orders are added only when there
-- are none for today yet ("today" = canteen_today(), Asia/Manila).
--
-- How to run it:
--   local test database:  npm run db:seed -- --local
--   a Supabase project:   paste this file into Dashboard -> SQL Editor and run
--                         it once, after the migrations. (Or run it with psql
--                         against the project's connection string:
--                         psql "<connection string>" -1 -f supabase/seed.sql)
-- =============================================================================

-- Settings (§5.9). The migration already created the row with these defaults;
-- this keeps the seed complete on its own and changes nothing if it exists.
insert into public.settings (
  id, canteen_name, pickup_counter, open_days, open_time, close_time,
  ordering_paused, pause_message, max_active_orders, max_lines_per_order, max_qty_per_dish,
  pickup_slot_minutes, min_lead_minutes, low_stock_threshold, default_credit_limit, privacy_contact
) values (
  true, 'BBC Cafeteria – CSU Main', 'Pickup counter', '{1,2,3,4,5,6}', '07:00', '17:00',
  false, null, 3, 15, 10,
  15, 15, 5, 0.00, 'the canteen operator'
)
on conflict (id) do nothing;

-- Categories (§5.2) --------------------------------------------------------------
insert into public.categories (name, slug, icon, sort_order, is_demo)
values
  ('Breakfast',  'breakfast',  'breakfast', 10, true),
  ('Rice meals', 'rice-meals', 'rice',      20, true),
  ('Noodles',    'noodles',    'noodles',   30, true),
  ('Snacks',     'snacks',     'snacks',    40, true),
  ('Drinks',     'drinks',     'drinks',    50, true),
  ('Desserts',   'desserts',   'desserts',  60, true),
  ('Add-ons',    'add-ons',    'addons',    70, true)
on conflict do nothing;

-- Dishes (DEMO prices) -------------------------------------------------------------
-- category slug, name, description, price, servings left (null = not counted),
-- featured, sort order
insert into public.menu_items (category_id, name, description, price, servings_left, is_featured, sort_order, is_demo)
select c.id, d.name, d.description, d.price, d.servings_left, d.is_featured, d.sort_order, true
from (values
  ('breakfast',  'Tapsilog',                 'Beef tapa, garlic rice and a fried egg.',                          85.00, null::integer, true,  10),
  ('breakfast',  'Longsilog',                'Sweet pork longganisa, garlic rice and a fried egg.',              75.00, null, false, 20),
  ('breakfast',  'Tocilog',                  'Sweet cured pork, garlic rice and a fried egg.',                   75.00, null, false, 30),
  ('breakfast',  'Hotsilog',                 'Hotdog, garlic rice and a fried egg.',                             60.00, null, false, 40),
  ('breakfast',  'Champorado',               'Chocolate rice porridge with a swirl of milk.',                    35.00, null, false, 50),

  ('rice-meals', 'Chicken adobo with rice',  'Chicken braised in soy sauce, vinegar and garlic.',                75.00, null, true,  10),
  ('rice-meals', 'Pork sinigang with rice',  'Pork in sour tamarind soup with kangkong and radish.',             85.00, 3,    false, 20),
  ('rice-meals', 'Beef caldereta with rice', 'Beef stewed in tomato sauce with potatoes and carrots.',           95.00, 0,    false, 30),
  ('rice-meals', 'Fried chicken with rice',  'A crispy fried chicken leg with gravy.',                           80.00, null, false, 40),
  ('rice-meals', 'Pork menudo with rice',    'Pork and liver in tomato sauce with potatoes and raisins.',        75.00, null, false, 50),
  ('rice-meals', 'Chicken curry with rice',  'Chicken in mild coconut curry with potatoes.',                     75.00, null, false, 60),
  ('rice-meals', 'Bicol express with rice',  'Pork in spicy coconut milk with chilies.',                         80.00, null, false, 70),
  ('rice-meals', 'Pinakbet with rice',       'Squash, eggplant, okra and string beans with shrimp paste.',       65.00, null, false, 80),

  ('noodles',    'Pancit canton',            'Stir-fried egg noodles with pork and vegetables.',                 45.00, null, true,  10),
  ('noodles',    'Pancit bihon',             'Rice noodles with chicken, cabbage and carrots.',                  45.00, null, false, 20),
  ('noodles',    'Lomi',                     'Thick egg noodles in a hearty soup with egg.',                     55.00, null, false, 30),
  ('noodles',    'Spaghetti',                'Sweet-style spaghetti with hotdog and cheese.',                    50.00, null, false, 40),

  ('snacks',     'Turon',                    'Banana and jackfruit spring roll with caramel.',                   15.00, null, false, 10),
  ('snacks',     'Banana cue',               'Fried saba banana in caramelized sugar, on a stick.',              15.00, null, false, 20),
  ('snacks',     'Kwek-kwek',                'Five quail eggs in orange batter, with spiced vinegar.',           20.00, null, false, 30),
  ('snacks',     'Siopao',                   'Steamed bun with pork asado filling.',                             30.00, null, false, 40),
  ('snacks',     'Lumpiang shanghai',        'Five pork spring rolls with sweet chili sauce.',                   30.00, null, false, 50),

  ('drinks',     'Iced tea',                 'House-brewed, lightly sweet. 16 oz.',                              20.00, null, false, 10),
  ('drinks',     'Sago''t gulaman',          'Brown sugar syrup with tapioca pearls and gulaman jelly.',         20.00, null, false, 20),
  ('drinks',     'Calamansi juice',          'Fresh calamansi, served cold.',                                    20.00, null, false, 30),
  ('drinks',     'Hot coffee',               '3-in-1 coffee, made with hot water.',                              15.00, null, false, 40),
  ('drinks',     'Bottled water',            '500 ml.',                                                          20.00, null, false, 50),

  ('desserts',   'Leche flan',               'Caramel custard, one slice.',                                      30.00, 8,    false, 10),
  ('desserts',   'Halo-halo',                'Shaved ice, milk, sweet beans, fruit and leche flan.',             55.00, null, true,  20),
  ('desserts',   'Buko pandan',              'Young coconut and pandan jelly in sweet cream.',                   35.00, null, false, 30),

  ('add-ons',    'Extra rice',               'One cup of steamed rice.',                                         15.00, null, false, 10),
  ('add-ons',    'Fried egg',                'Sunny side up.',                                                   15.00, null, false, 20)
) as d(category_slug, name, description, price, servings_left, is_featured, sort_order)
join public.categories c on c.slug = d.category_slug
on conflict do nothing;

-- ==== DEMO CUSTOMERS AND ORDERS (Phase 3) ====
-- (tests/db/03_orders.test.ts loads only the part of this file above this line)

-- Customers (fictional; no sign-in accounts, so they get no notifications) ---------------
insert into public.customers (full_name, email, mobile, customer_type, student_no, is_demo)
select v.full_name, v.email, v.mobile, v.customer_type::public.customer_type, v.student_no, true
from (values
  ('Ana Reyes',         'ana.reyes@example.com',         '0917-000-0001', 'student',  '2024-00123'),
  ('Ben Tan',           'ben.tan@example.com',           '0917-000-0002', 'student',  '2023-01456'),
  ('Carla Santos',      'carla.santos@example.com',      '0917-000-0003', 'student',  null),
  ('Dino Mercado',      'dino.mercado@example.com',      '0917-000-0004', 'student',  '2025-00078'),
  ('Ella Bautista',     'ella.bautista@example.com',     '0917-000-0005', 'employee', null),
  ('Franco Villanueva', 'franco.villanueva@example.com', '0917-000-0006', 'employee', null),
  ('Gina Ramos',        'gina.ramos@example.com',        '0917-000-0007', 'student',  '2024-00911'),
  ('Hector Lim',        'hector.lim@example.com',        '0917-000-0008', 'visitor',  null),
  ('Iris Navarro',      'iris.navarro@example.com',      '0917-000-0009', 'student',  null),
  ('Jun Dela Cruz',     'jun.delacruz@example.com',      '0917-000-0010', 'employee', null),
  ('Kaye Aquino',       'kaye.aquino@example.com',       '0917-000-0011', 'student',  '2026-00042'),
  ('Leo Garcia',        'leo.garcia@example.com',        '0917-000-0012', 'visitor',  null)
) as v(full_name, email, mobile, customer_type, student_no)
where not exists (select 1 from public.customers c where c.is_demo and c.email = v.email);

-- Credit accounts (Phase 5) -----------------------------------------------------------
-- Three demo customers may buy on credit (DEMO limits): Franco (active, with a
-- balance), Jun (active, nothing owed) and Kaye (suspended, still owes ₱65.00).
-- ON CONFLICT DO NOTHING: a second run never changes an account the admin edited.
insert into public.credit_accounts (customer_id, credit_limit, status, is_demo)
select c.id, v.credit_limit, v.status, true
from (values
  ('franco.villanueva@example.com', 500.00, 'active'),
  ('jun.delacruz@example.com',      300.00, 'active'),
  ('kaye.aquino@example.com',       200.00, 'suspended')
) as v(email, credit_limit, status)
join public.customers c on c.is_demo and c.email = v.email
on conflict do nothing;

-- Today's orders and their payments ---------------------------------------------------
-- Written directly (as the database owner), the way place_order and the staff
-- functions would have left them: the next pickup number from daily_counters,
-- a fresh C2G- code, the dishes' names and prices copied, the total summed in
-- SQL, each step's time, and for settled orders ONE non-voided entry equal to
-- the total: an order payment (cash with the cash received, GCash / Maya with
-- a DEMO reference) or a charge to the customer's credit account.
-- Times are relative to canteen_now(). Phase 4 added the picked-up orders and
-- the payment in advance; Phase 5 added the credit orders (#002, #004, #008),
-- the voided GCash entry on #001 (§8.3 row 6: voided for a wrong reference,
-- then paid in cash) and Franco's ₱50.00 credit payment.
do $seed$
declare
  v_today date := public.canteen_today();
  v_now timestamptz := public.canteen_now();
  o record;
  v_no integer;
  v_code text;
  v_customer uuid;
  v_order uuid;
  v_total numeric(10, 2);
begin
  if exists (select 1 from public.orders where is_demo and order_day = v_today) then
    raise notice 'seed: today''s demo orders are already there';
    return;
  end if;

  -- In pickup-number order. minutes ago: placed / accepted / ready / completed /
  -- cancelled; pickup_in = "later today" in so many minutes; the payment
  -- preference; then the settlement: method ('credit' = charged to the
  -- account), cash received, reference, minutes ago.
  for o in
    select * from (values
      (1, 'hector.lim@example.com',        'completed',  95, 92, 80, 76, null::integer,
          null, null::integer, 'counter', array['Chicken adobo with rice:1', 'Extra rice:1', 'Iced tea:1'],
          'cash', 200.00, null, 76),
      (2, 'franco.villanueva@example.com', 'completed',  85, 82, 72, 68, null,
          null, null, 'credit', array['Fried chicken with rice:1', 'Iced tea:1'],
          'credit', null::numeric, null, 68),
      (3, 'iris.navarro@example.com',      'completed',  70, 66, 55, 50, null,
          null, null, 'counter', array['Tapsilog:1', 'Bottled water:1'],
          'gcash', null, 'DEMO-GC-1000000001', 50),
      (4, 'kaye.aquino@example.com',       'completed',  60, 57, 47, 44, null,
          null, null, 'credit', array['Pancit canton:1', 'Calamansi juice:1'],
          'credit', null, null, 44),
      (5, 'jun.delacruz@example.com',      'completed',  48, 45, 36, 33, null,
          null, null, 'counter', array['Pancit canton:1', 'Turon:2'],
          'maya', null, 'DEMO-MY-2000000002', 33),
      (6, 'carla.santos@example.com',      'cancelled',  34, null, null, null, 30,
          'sold_out', null, 'counter', array['Beef caldereta with rice:1', 'Iced tea:1'],
          null, null, null, null::integer),
      (7, 'ben.tan@example.com',           'ready',      22, 18, 3, null, null,
          null, null, 'counter', array['Tapsilog:1', 'Hot coffee:1'],
          null, null, null, null),
      (8, 'franco.villanueva@example.com', 'processing', 16, 12, null, null, null,
          null, null, 'credit', array['Pork menudo with rice:1', 'Bottled water:1'],
          null, null, null, null),
      (9, 'dino.mercado@example.com',      'processing', 14, 9, null, null, null,
          null, null, 'counter', array['Pancit canton:2', 'Lumpiang shanghai:1', 'Sago''t gulaman:2'],
          null, null, null, null),
      (10, 'ella.bautista@example.com',    'processing', 11, 6, null, null, null,
          null, 45, 'counter', array['Pork sinigang with rice:1', 'Extra rice:1'],
          'cash', 100.00, null, 10),
      (11, 'ana.reyes@example.com',        'pending',    4, null, null, null, null,
          null, null, 'counter', array['Chicken adobo with rice:1', 'Extra rice:1', 'Iced tea:1'],
          null, null, null, null),
      (12, 'gina.ramos@example.com',       'pending',    1, null, null, null, null,
          null, 60, 'counter', array['Turon:2', 'Bottled water:1'],
          null, null, null, null)
    ) as t(seq, email, status, placed_ago, accepted_ago, ready_ago, completed_ago, cancelled_ago,
           reason, pickup_in, preference, items, pay_method, cash_received, reference_no, paid_ago)
    order by seq
  loop
    select id into v_customer from public.customers where is_demo and email = o.email;

    insert into public.daily_counters as d (day, last_pickup_no) values (v_today, 1)
    on conflict (day) do update set last_pickup_no = d.last_pickup_no + 1, updated_at = now()
    returning d.last_pickup_no into v_no;

    loop
      v_code := public.new_order_code();
      exit when not exists (select 1 from public.orders where code = v_code);
    end loop;

    insert into public.orders (
      code, order_day, pickup_no, customer_id, status, pickup_at, payment_preference, total,
      client_request_id, placed_at, accepted_at, ready_at, completed_at, cancelled_at, cancel_reason, is_demo
    )
    select v_code, v_today, v_no, v_customer, o.status::public.order_status,
           -- "Later today": the next 15-minute slot after now + pickup_in minutes
           case when o.pickup_in is not null then
             to_timestamp(ceil(extract(epoch from v_now + make_interval(mins => o.pickup_in)) / 900) * 900)
           end,
           o.preference::public.payment_preference,
           sum(m.price * split_part(i.item, ':', 2)::integer),
           gen_random_uuid(),
           v_now - make_interval(mins => o.placed_ago),
           v_now - make_interval(mins => o.accepted_ago),
           v_now - make_interval(mins => o.ready_ago),
           v_now - make_interval(mins => o.completed_ago),
           v_now - make_interval(mins => o.cancelled_ago),
           o.reason::public.cancel_reason,
           true
    from unnest(o.items) as i(item)
    join public.menu_items m on m.name = split_part(i.item, ':', 1)
    returning id, total into v_order, v_total;

    insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity)
    select v_order, m.id, m.name, m.price, split_part(i.item, ':', 2)::integer
    from unnest(o.items) as i(item)
    join public.menu_items m on m.name = split_part(i.item, ':', 1);

    -- #001: first recorded as GCash with a wrong reference, voided with the
    -- reason, then paid in cash (§8.3 row 6). The voided entry stays visible.
    if o.seq = 1 then
      insert into public.payments (order_id, customer_id, kind, method, reference_no, amount, recorded_at,
                                   voided_at, void_reason, is_demo)
      values (v_order, v_customer, 'order_payment', 'gcash', 'DEMO-GC-1000000009', v_total,
              v_now - make_interval(mins => o.paid_ago + 2), v_now - make_interval(mins => o.paid_ago + 1),
              'Wrong reference number', true);
    end if;

    -- the order's one settlement: the amount is the order total (§5.7)
    if o.pay_method = 'credit' then
      insert into public.payments (order_id, customer_id, kind, method, amount, recorded_at, is_demo)
      values (v_order, v_customer, 'credit_charge', 'credit', v_total, v_now - make_interval(mins => o.paid_ago), true);
    elsif o.pay_method is not null then
      insert into public.payments (order_id, customer_id, kind, method, reference_no, amount, cash_received,
                                   recorded_at, is_demo)
      values (v_order, v_customer, 'order_payment', o.pay_method::public.payment_method, o.reference_no,
              v_total, o.cash_received, v_now - make_interval(mins => o.paid_ago), true);
    end if;
  end loop;

  -- Franco pays ₱50.00 toward his balance in cash (₱100 handed over, change ₱50.00).
  insert into public.payments (customer_id, kind, method, amount, cash_received, recorded_at, is_demo)
  select c.id, 'credit_payment', 'cash', 50.00, 100.00, v_now - interval '30 minutes', true
  from public.customers c where c.is_demo and c.email = 'franco.villanueva@example.com';
end
$seed$;

-- ==== DEMO HISTORY (Phase 6) ====
-- (tests/db/03-05 load only the part of this file above this line: they count
-- today's rows; tests/db/06_reports.test.ts loads all of it)
--
-- 14 days of history for the reports (§9 "Seed data"), on the canteen days
-- (Monday-Saturday) of the 14 days before today, relative to canteen_today().
-- Written like today's orders above (the next pickup number of that day, a
-- fresh code, names and prices copied, the total summed in SQL, each step's
-- time). The pattern is fixed (no random()), so a given "today" always gives
-- the same history:
--   * 5-7 counter orders a day between 7 AM and 3 PM; the 3rd of each day is
--     for "later today" (45 minutes ahead). Prep, acceptance and pickup waits
--     vary with the day and the order (prep 5-16 min, pickup 1-10 min).
--   * About one in ten is cancelled, with every reason in turn (Customer
--     asked, Sold out, Not picked up, Canteen closing, Other with a note).
--   * Picked-up orders are paid by cash (with the cash handed over rounded up
--     to ₱100), GCash, Maya, bank transfer or other, each with a DEMO
--     reference. On the 4th canteen day back, order 2 was first recorded as
--     Maya and voided ("Customer paid in cash instead"), then paid in cash.
--   * Credit (consistent with the ledger rules: within the limit, payments
--     never more than the balance at that moment): Franco is charged twice and
--     pays the whole balance in cash two days later, so his balance today is
--     unchanged; Jun is charged, pays it by GCash, and is charged again three
--     canteen days ago (still unpaid: the credit report's oldest unpaid charge).
-- Added only when there are no demo orders in those 14 days yet, so running
-- the file twice adds nothing.
do $history$
declare
  v_today date := public.canteen_today();
  v_days date[];
  v_day date;
  n integer;
  s record;
  v_no integer;
  v_code text;
  v_customer uuid;
  v_order uuid;
  v_total numeric(10, 2);
  v_pickup timestamptz;
  v_accepted timestamptz;
  v_ready timestamptz;
  v_completed timestamptz;
  v_cancelled timestamptz;
  v_method text;
  v_paid_at timestamptz;
  v_balance numeric(10, 2);
  -- customers who pay at the counter (Franco and Jun buy on credit below)
  v_counter text[] := array[
    'ana.reyes@example.com', 'ben.tan@example.com', 'carla.santos@example.com',
    'dino.mercado@example.com', 'ella.bautista@example.com', 'gina.ramos@example.com',
    'hector.lim@example.com', 'iris.navarro@example.com', 'leo.garcia@example.com'];
  v_baskets text[] := array[
    'Chicken adobo with rice:1,Extra rice:1,Iced tea:1',
    'Tapsilog:1,Hot coffee:1',
    'Pancit canton:2,Lumpiang shanghai:1',
    'Turon:2,Bottled water:1',
    'Fried chicken with rice:1,Iced tea:1',
    'Longsilog:1,Calamansi juice:1',
    'Pork menudo with rice:1,Extra rice:1',
    'Siopao:1,Sago''t gulaman:1',
    'Chicken curry with rice:1,Bottled water:1',
    'Halo-halo:1',
    'Spaghetti:1,Iced tea:1',
    'Bicol express with rice:1,Extra rice:2,Iced tea:1',
    'Banana cue:2,Hot coffee:1',
    'Lomi:1,Kwek-kwek:1'];
  v_methods text[] := array['cash', 'gcash', 'cash', 'maya', 'cash', 'bank', 'gcash', 'cash', 'other', 'maya'];
  v_reasons text[] := array['customer_request', 'sold_out', 'not_picked_up', 'canteen_closing', 'other'];
begin
  if exists (select 1 from public.orders where is_demo and order_day between v_today - 14 and v_today - 1) then
    raise notice 'seed: the demo history is already there';
    return;
  end if;

  -- the canteen days of the last 14 days, newest first: v_days[1] = the latest
  select array_agg(g.d::date order by g.d desc) into v_days
  from generate_series(v_today - 14, v_today - 1, interval '1 day') as g(d)
  where extract(isodow from g.d) <> 7;

  -- oldest day first, so the credit balances build up in time order
  for n in reverse coalesce(array_length(v_days, 1), 0) .. 1 loop
    v_day := v_days[n];

    for s in
      select * from (
        -- the counter orders of the day
        select k,
               v_counter[1 + (n * 5 + k) % 9] as email,
               v_baskets[1 + (n * 3 + k * 7) % array_length(v_baskets, 1)] as basket,
               ((v_day + time '07:10') + make_interval(mins => 68 * (k - 1) + (n * 13) % 25)) at time zone 'Asia/Manila' as placed_at,
               k = 3 as later,
               case when (n * 7 + k * 3) % 10 = 0 then v_reasons[1 + (n + k) % 5] end as reason,
               1 + (n + k) % 4 as accept_mins,
               5 + (n * 3 + k * 5) % 12 as prep_mins,
               1 + (n * 2 + k * 3) % 10 as wait_mins,
               case when n = 4 and k = 2 then 'cash' else v_methods[1 + (n + 2 * k) % 10] end as method,
               'counter' as preference
        from generate_series(1, 5 + n % 3) as k
        union all
        -- the credit orders: merienda at 4:05 PM, after the counter orders
        select 100, c.email, c.basket, (v_day + time '16:05') at time zone 'Asia/Manila', false, null, 2, 8, 3, 'credit', 'credit'
        from (values
          (11, 'franco.villanueva@example.com', 'Pork menudo with rice:1,Iced tea:1'),
          (10, 'jun.delacruz@example.com',      'Chicken adobo with rice:1,Extra rice:1,Iced tea:1'),
          (7,  'franco.villanueva@example.com', 'Fried chicken with rice:1,Bottled water:1'),
          (3,  'jun.delacruz@example.com',      'Pork sinigang with rice:1,Iced tea:1')
        ) as c(day_no, email, basket)
        where c.day_no = n
      ) x
      order by x.placed_at
    loop
      select id into v_customer from public.customers where is_demo and email = s.email;

      -- the steps' times
      v_pickup := case when s.later then
                    to_timestamp(ceil(extract(epoch from s.placed_at + interval '45 minutes') / 900) * 900)
                  end;
      v_accepted := case when s.later then v_pickup - interval '16 minutes'
                         else s.placed_at + make_interval(mins => s.accept_mins) end;
      v_ready := v_accepted + make_interval(mins => s.prep_mins);
      v_completed := v_ready + make_interval(mins => s.wait_mins);
      v_cancelled := null;
      case s.reason
        when 'customer_request' then v_accepted := null; v_ready := null; v_cancelled := s.placed_at + interval '2 minutes';
        when 'canteen_closing'  then v_accepted := null; v_ready := null; v_cancelled := s.placed_at + interval '6 minutes';
        when 'sold_out'         then v_ready := null; v_cancelled := v_accepted + interval '3 minutes';
        when 'other'            then v_ready := null; v_cancelled := v_accepted + interval '4 minutes';
        when 'not_picked_up'    then v_cancelled := (v_day + time '17:00') at time zone 'Asia/Manila';
        else null;
      end case;
      if s.reason is not null then
        v_completed := null;
      end if;

      insert into public.daily_counters as d (day, last_pickup_no) values (v_day, 1)
      on conflict (day) do update set last_pickup_no = d.last_pickup_no + 1, updated_at = now()
      returning d.last_pickup_no into v_no;

      loop
        v_code := public.new_order_code();
        exit when not exists (select 1 from public.orders where code = v_code);
      end loop;

      insert into public.orders (
        code, order_day, pickup_no, customer_id, status, pickup_at, payment_preference, total, client_request_id,
        placed_at, accepted_at, ready_at, completed_at, cancelled_at, cancel_reason, cancel_note, is_demo
      )
      select v_code, v_day, v_no, v_customer,
             (case when s.reason is null then 'completed' else 'cancelled' end)::public.order_status,
             v_pickup, s.preference::public.payment_preference,
             sum(m.price * split_part(i.item, ':', 2)::integer), gen_random_uuid(),
             s.placed_at, v_accepted, v_ready, v_completed, v_cancelled,
             s.reason::public.cancel_reason,
             case when s.reason = 'other' then 'Ordered the wrong dish; ordering again.' end,
             true
      from unnest(string_to_array(s.basket, ',')) as i(item)
      join public.menu_items m on m.name = split_part(i.item, ':', 1)
      returning id, total into v_order, v_total;

      insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity)
      select v_order, m.id, m.name, m.price, split_part(i.item, ':', 2)::integer
      from unnest(string_to_array(s.basket, ',')) as i(item)
      join public.menu_items m on m.name = split_part(i.item, ':', 1);

      if s.reason is null then
        v_method := s.method;
        -- the voided entry: recorded as Maya first, then paid in cash (it stays listed)
        if n = 4 and s.k = 2 then
          insert into public.payments (order_id, customer_id, kind, method, reference_no, amount, recorded_at,
                                       voided_at, void_reason, is_demo)
          values (v_order, v_customer, 'order_payment', 'maya', 'DEMO-MY-' || to_char(v_day, 'MMDD') || '902', v_total,
                  v_completed - interval '1 minute', v_completed, 'Customer paid in cash instead', true);
        end if;
        -- the order's one settlement, equal to the total (§5.7)
        if v_method = 'credit' then
          insert into public.payments (order_id, customer_id, kind, method, amount, recorded_at, is_demo)
          values (v_order, v_customer, 'credit_charge', 'credit', v_total, v_completed, true);
        else
          insert into public.payments (order_id, customer_id, kind, method, reference_no, amount, cash_received,
                                       recorded_at, is_demo)
          values (v_order, v_customer, 'order_payment', v_method::public.payment_method,
                  case when v_method <> 'cash' then
                    'DEMO-' || upper(v_method) || '-' || to_char(v_day, 'MMDD') || lpad(s.k::text, 3, '0')
                  end,
                  v_total,
                  case when v_method = 'cash' then ceil(v_total / 100) * 100 end,
                  v_completed, true);
        end if;
      end if;
    end loop;

    -- credit payments of the day (4:30 PM): the whole balance at that moment
    for s in
      select c.email, c.method
      from (values (5, 'franco.villanueva@example.com', 'cash'), (8, 'jun.delacruz@example.com', 'gcash')) as c(day_no, email, method)
      where c.day_no = n
    loop
      select id into v_customer from public.customers where is_demo and email = s.email;
      v_paid_at := (v_day + time '16:30') at time zone 'Asia/Manila';
      select coalesce(sum(case p.kind when 'credit_payment' then -p.amount else p.amount end), 0) into v_balance
      from public.payments p
      where p.customer_id = v_customer and p.voided_at is null and p.recorded_at < v_paid_at
        and p.kind in ('credit_charge', 'credit_payment', 'credit_adjustment');
      if v_balance > 0 then
        insert into public.payments (customer_id, kind, method, reference_no, amount, cash_received, recorded_at, is_demo)
        values (v_customer, 'credit_payment', s.method::public.payment_method,
                case when s.method <> 'cash' then 'DEMO-' || upper(s.method) || '-' || to_char(v_day, 'MMDD') || '800' end,
                v_balance, case when s.method = 'cash' then ceil(v_balance / 100) * 100 end, v_paid_at, true);
      end if;
    end loop;
  end loop;
end
$history$;
