-- =============================================================================
-- Phase 6: dashboard and reports (FR-06, US-06, SN-04, NFR-02; plan §5.8, §9)
--
-- Reports are computed on demand from the stored records; there is no report
-- table. Each RUN of a report is written to activity_log (action
-- 'report.run', entity 'report', the type and the date range, who): that is
-- the SRS "Report" entity (plan §2, §9).
--
-- Staff AND admin may read every report and the dashboard (US-06). Each
-- function checks is_staff() first, then reads everything (SECURITY DEFINER,
-- empty search_path), so the numbers are the same for every staff member.
--
-- Date ranges are canteen days (Asia/Manila), both ends included, at most 366
-- days. Orders belong to their canteen day (orders.order_day); ledger entries
-- to the Manila day they were recorded (payments.recorded_at).
--
-- The definitions (§5.8):
--   SALES        picked-up orders only (status 'completed'), at the order
--                total. A credit order is a sale when it is picked up.
--   COLLECTIONS  money received: order payments + credit payments. Credit
--                charges move no money and are NEVER collections; a credit
--                order becomes a collection when the customer pays the account.
--   VOIDED       entries are left out of every total (and listed separately in
--                the payments report).
--   WAIT TIMES   placed -> ready: orders "as soon as possible" that reached
--                Ready (an order for later today waits on purpose, so it would
--                distort the figure); ready -> picked up: every picked-up
--                order. Average, and the 90th percentile as the nearest-rank
--                value (percentile_disc(0.9): 90% of the orders took this long
--                or less), in minutes with one decimal.
--
--   staff_dashboard()            the tiles at the top of /staff (today)
--   report_sales(from, to)       sales by day and by settlement; cancelled
--   report_top_dishes(from, to)  quantity and sales per dish (picked up)
--   report_orders(from, to)      count by status, wait times, cancellations
--                                by reason, orders per hour
--   report_payments(from, to)    entries by day, kind and method; collections
--                                by method; cash expected in the drawer;
--                                voided entries listed separately
--   report_credit()              customers with a balance (now): limit,
--                                balance, available, last payment, oldest
--                                unpaid charge
--
-- Errors (stable keys as the message; lib/reports/errors.ts maps them):
--   STAFF_ONLY                                                         (42501)
--   INVALID_RANGE (a missing date, or from after to), RANGE_TOO_LONG   (22023)
--
-- Runs unchanged on Supabase and on the local test cluster (with the shim).
-- The report functions write a log row, so they are VOLATILE: supabase-js
-- calls them with POST (the default for rpc()).
-- =============================================================================

-- Shared helpers (internal) -------------------------------------------------------------------

-- Active staff or admin, and a valid range. Internal.
create function public.report_check(p_from date, p_to date) returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;
  -- both ends count: 2026-01-01 .. 2026-12-31 is 365 days, a leap year 366
  if p_to - p_from >= 366 then
    raise exception 'RANGE_TOO_LONG' using errcode = '22023';
  end if;
end
$$;

-- One activity_log row per report run (IDs and the range, never names). Internal.
create function public.log_report_run(p_type text, p_from date, p_to date) returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'report.run', 'report', p_type, jsonb_build_object('from', p_from, 'to', p_to))
$$;

-- Every customer's credit balance (§8.3: charges − payments + adjustments,
-- non-voided), for everyone with a credit entry. Internal.
create function public.credit_balances()
returns table (customer_id uuid, balance numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select p.customer_id,
         sum(case p.kind when 'credit_payment' then -p.amount else p.amount end)::numeric(10, 2)
  from public.payments p
  where p.kind in ('credit_charge', 'credit_payment', 'credit_adjustment')
    and p.voided_at is null
  group by p.customer_id
$$;

-- Minutes with one decimal, from seconds.
create function public.minutes_1(p_seconds numeric) returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(p_seconds / 60, 1)
$$;

-- The dashboard (§5.8): today so far ----------------------------------------------------------

create function public.staff_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.canteen_today();
  v_start timestamptz := v_today::timestamp at time zone 'Asia/Manila';
  v_end timestamptz := (v_today + 1)::timestamp at time zone 'Asia/Manila';
  v_orders jsonb;
  v_money jsonb;
  v_by_method jsonb;
  v_sold_out jsonb;
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;

  select jsonb_build_object(
           'orders_today', count(*),
           'new', count(*) filter (where o.status = 'pending'),
           'preparing', count(*) filter (where o.status = 'processing'),
           'in_queue', count(*) filter (where o.status in ('pending', 'processing')),
           'ready', count(*) filter (where o.status = 'ready'),
           'picked_up', count(*) filter (where o.status = 'completed'),
           'cancelled', count(*) filter (where o.status = 'cancelled'),
           'sales_today', coalesce(sum(o.total) filter (where o.status = 'completed'), 0)::numeric(10, 2),
           'avg_wait_minutes', public.minutes_1(avg(extract(epoch from o.ready_at - o.placed_at))
                                 filter (where o.ready_at is not null and o.pickup_at is null)))
    into v_orders
  from public.orders o
  where o.order_day = v_today;

  select jsonb_build_object(
           'collected_today', coalesce(sum(p.amount) filter (where p.kind in ('order_payment', 'credit_payment')), 0)::numeric(10, 2),
           'charged_today', coalesce(sum(p.amount) filter (where p.kind = 'credit_charge'), 0)::numeric(10, 2))
    into v_money
  from public.payments p
  where p.voided_at is null and p.recorded_at >= v_start and p.recorded_at < v_end;

  select coalesce(jsonb_agg(jsonb_build_object('method', m.method, 'amount', m.amount) order by m.method), '[]'::jsonb)
    into v_by_method
  from (
    select p.method, sum(p.amount)::numeric(10, 2) as amount
    from public.payments p
    where p.voided_at is null and p.kind in ('order_payment', 'credit_payment')
      and p.recorded_at >= v_start and p.recorded_at < v_end
    group by p.method
  ) m;

  -- on the menu but not orderable now: switched off, or no servings left
  select jsonb_build_object('count', count(*), 'names', coalesce(jsonb_agg(d.name order by d.name), '[]'::jsonb))
    into v_sold_out
  from public.menu_items d
  join public.categories c on c.id = d.category_id
  where d.is_active and c.is_active and (not d.is_available or d.servings_left = 0);

  return v_orders || v_money || jsonb_build_object(
    'day', v_today,
    'now', public.canteen_now(),
    'collected_by_method', v_by_method,
    -- what every customer owes now (negative balances, e.g. after a void, don't count)
    'credit_outstanding', (select coalesce(sum(greatest(b.balance, 0)), 0)::numeric(10, 2) from public.credit_balances() b),
    'sold_out', v_sold_out);
end
$$;

-- 1. Sales by day (§5.8) ----------------------------------------------------------------------
-- Per canteen day with picked-up or cancelled orders, and the total row
-- (GROUPING SETS: the same query adds up the whole range): orders picked up,
-- gross sales, average order value, sales by settlement (the order's one
-- non-voided entry: cash, GCash, Maya, bank, other, or credit = charged to an
-- account; "unpaid" = picked up but its settlement was voided and not
-- collected again), and orders cancelled.

create function public.report_sales(p_from date, p_to date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform public.report_check(p_from, p_to);
  perform public.log_report_run('sales', p_from, p_to);

  with o as (
    select o.order_day, o.status, o.total, s.method
    from public.orders o
    -- at most one non-voided settlement per order (one_settlement_per_order)
    left join public.payments s
      on s.order_id = o.id and s.kind in ('order_payment', 'credit_charge') and s.voided_at is null
    where o.order_day between p_from and p_to
      and o.status in ('completed', 'cancelled')
  ),
  f as (
    select o.order_day as day,
           grouping(o.order_day) = 1 as is_total,
           count(*) filter (where o.status = 'completed') as picked_up,
           coalesce(sum(o.total) filter (where o.status = 'completed'), 0)::numeric(10, 2) as gross,
           coalesce(sum(o.total) filter (where o.status = 'completed' and o.method = 'cash'), 0)::numeric(10, 2) as cash,
           coalesce(sum(o.total) filter (where o.status = 'completed' and o.method = 'gcash'), 0)::numeric(10, 2) as gcash,
           coalesce(sum(o.total) filter (where o.status = 'completed' and o.method = 'maya'), 0)::numeric(10, 2) as maya,
           coalesce(sum(o.total) filter (where o.status = 'completed' and o.method = 'bank'), 0)::numeric(10, 2) as bank,
           coalesce(sum(o.total) filter (where o.status = 'completed' and o.method = 'other'), 0)::numeric(10, 2) as other,
           coalesce(sum(o.total) filter (where o.status = 'completed' and o.method = 'credit'), 0)::numeric(10, 2) as credit,
           coalesce(sum(o.total) filter (where o.status = 'completed' and o.method is null), 0)::numeric(10, 2) as unpaid,
           count(*) filter (where o.status = 'cancelled') as cancelled
    from o
    group by grouping sets ((o.order_day), ())
  ),
  j as (
    select f.day, f.is_total,
           jsonb_build_object(
             'day', f.day, 'picked_up', f.picked_up, 'gross', f.gross,
             'average', coalesce(round(f.gross / nullif(f.picked_up, 0), 2), 0)::numeric(10, 2),
             'cash', f.cash, 'gcash', f.gcash, 'maya', f.maya, 'bank', f.bank, 'other', f.other,
             'credit', f.credit, 'unpaid', f.unpaid, 'cancelled', f.cancelled) as row
    from f
  )
  select jsonb_build_object(
           'from', p_from,
           'to', p_to,
           'days', coalesce((select jsonb_agg(j.row order by j.day) from j where not j.is_total), '[]'::jsonb),
           'totals', (select j.row - 'day' from j where j.is_total))
    into v_result;

  return v_result;
end
$$;

-- 2. Top dishes (§5.8) ------------------------------------------------------------------------
-- Every dish sold on picked-up orders in the range: quantity, sales (the
-- lines' totals, at the prices copied when the orders were placed) and the
-- number of orders it was on. Ranked by quantity, then sales, then name; the
-- page shows the top 10 and the full list. The current dish name is shown
-- (lines keep the name at ordering time; a renamed dish stays one row).

create function public.report_top_dishes(p_from date, p_to date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform public.report_check(p_from, p_to);
  perform public.log_report_run('top-dishes', p_from, p_to);

  with lines as (
    select i.order_id, i.menu_item_id, i.quantity, i.line_total
    from public.order_items i
    join public.orders o on o.id = i.order_id
    where o.status = 'completed' and o.order_day between p_from and p_to
  ),
  dishes as (
    select m.id, m.name, c.name as category,
           sum(l.quantity)::integer as quantity,
           sum(l.line_total)::numeric(10, 2) as sales,
           count(distinct l.order_id)::integer as orders
    from lines l
    join public.menu_items m on m.id = l.menu_item_id
    join public.categories c on c.id = m.category_id
    group by m.id, m.name, c.name
  ),
  ranked as (
    select d.*, row_number() over (order by d.quantity desc, d.sales desc, d.name) as rank
    from dishes d
  )
  select jsonb_build_object(
           'from', p_from,
           'to', p_to,
           'dishes', coalesce((select jsonb_agg(jsonb_build_object(
                         'rank', r.rank, 'dish_id', r.id, 'name', r.name, 'category', r.category,
                         'quantity', r.quantity, 'sales', r.sales, 'orders', r.orders) order by r.rank) from ranked r), '[]'::jsonb),
           'totals', (select jsonb_build_object(
                        'dishes', (select count(*) from dishes),
                        'quantity', coalesce(sum(l.quantity), 0),
                        'sales', coalesce(sum(l.line_total), 0)::numeric(10, 2),
                        'orders', count(distinct l.order_id))
                      from lines l))
    into v_result;

  return v_result;
end
$$;

-- 3. Orders and wait times (§5.8) -------------------------------------------------------------
-- Orders placed in the range (by canteen day): how many are in each status
-- now, the wait times (see the header for the rules), cancellations by
-- reason (every reason, zeros too) and orders per hour of placing (Manila;
-- only hours with orders).

create function public.report_orders(p_from date, p_to date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform public.report_check(p_from, p_to);
  perform public.log_report_run('orders', p_from, p_to);

  with o as (
    select o.*
    from public.orders o
    where o.order_day between p_from and p_to
  ),
  prep as (
    -- placed -> ready, for orders "as soon as possible" that reached Ready
    select extract(epoch from o.ready_at - o.placed_at) as secs
    from o where o.ready_at is not null and o.pickup_at is null
  ),
  pickup as (
    -- ready -> picked up
    select extract(epoch from o.completed_at - o.ready_at) as secs
    from o where o.status = 'completed'
  )
  select jsonb_build_object(
           'from', p_from,
           'to', p_to,
           'by_status', (select jsonb_build_object(
                           'total', count(*),
                           'pending', count(*) filter (where o.status = 'pending'),
                           'processing', count(*) filter (where o.status = 'processing'),
                           'ready', count(*) filter (where o.status = 'ready'),
                           'completed', count(*) filter (where o.status = 'completed'),
                           'cancelled', count(*) filter (where o.status = 'cancelled'))
                         from o),
           'placed_to_ready', (select jsonb_build_object(
                                 'orders', count(*),
                                 'average', public.minutes_1(avg(p.secs)),
                                 'p90', public.minutes_1(percentile_disc(0.9) within group (order by p.secs)))
                               from prep p),
           'ready_to_picked_up', (select jsonb_build_object(
                                    'orders', count(*),
                                    'average', public.minutes_1(avg(p.secs)),
                                    'p90', public.minutes_1(percentile_disc(0.9) within group (order by p.secs)))
                                  from pickup p),
           'cancellations', (select jsonb_agg(jsonb_build_object(
                                      'reason', r.reason,
                                      'orders', (select count(*) from o where o.cancel_reason = r.reason))
                                    order by r.n)
                             from unnest(enum_range(null::public.cancel_reason)) with ordinality as r(reason, n)),
           'by_hour', coalesce((select jsonb_agg(jsonb_build_object('hour', h.hour, 'orders', h.orders) order by h.hour)
                                from (select extract(hour from o.placed_at at time zone 'Asia/Manila')::integer as hour,
                                             count(*) as orders
                                      from o group by 1) h), '[]'::jsonb))
    into v_result;

  return v_result;
end
$$;

-- 4. Payments and collections (§5.8) ----------------------------------------------------------
-- Ledger entries recorded in the range, voided ones left out of every figure:
--   rows                 per Manila day, kind and method (entries, amount)
--   by_kind              per kind and method over the whole range
--   collected_by_method  order payments + credit payments per money method
--   cash_by_day          cash expected in the drawer per day: cash order
--                        payments + cash credit payments (the amount kept,
--                        not the cash handed over: the change went back)
--   totals               collected (order + credit payments), charged to
--                        accounts, adjustments, cash expected, entries
--   voided               the voided entries recorded in the range, listed

create function public.report_payments(p_from date, p_to date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform public.report_check(p_from, p_to);
  perform public.log_report_run('payments', p_from, p_to);

  with e as (
    select p.*, (p.recorded_at at time zone 'Asia/Manila')::date as day
    from public.payments p
    where p.recorded_at >= (p_from::timestamp at time zone 'Asia/Manila')
      and p.recorded_at < ((p_to + 1)::timestamp at time zone 'Asia/Manila')
  ),
  live as (
    select * from e where e.voided_at is null
  )
  select jsonb_build_object(
           'from', p_from,
           'to', p_to,
           'rows', coalesce((select jsonb_agg(jsonb_build_object(
                                 'day', g.day, 'kind', g.kind, 'method', g.method, 'entries', g.entries, 'amount', g.amount)
                               order by g.day, g.kind, g.method)
                             from (select l.day, l.kind, l.method, count(*) as entries, sum(l.amount)::numeric(10, 2) as amount
                                   from live l group by l.day, l.kind, l.method) g), '[]'::jsonb),
           'by_kind', coalesce((select jsonb_agg(jsonb_build_object(
                                    'kind', g.kind, 'method', g.method, 'entries', g.entries, 'amount', g.amount)
                                  order by g.kind, g.method)
                                from (select l.kind, l.method, count(*) as entries, sum(l.amount)::numeric(10, 2) as amount
                                      from live l group by l.kind, l.method) g), '[]'::jsonb),
           'collected_by_method', coalesce((select jsonb_agg(jsonb_build_object(
                                                'method', g.method, 'entries', g.entries, 'amount', g.amount) order by g.method)
                                            from (select l.method, count(*) as entries, sum(l.amount)::numeric(10, 2) as amount
                                                  from live l where l.kind in ('order_payment', 'credit_payment')
                                                  group by l.method) g), '[]'::jsonb),
           'cash_by_day', coalesce((select jsonb_agg(jsonb_build_object('day', g.day, 'entries', g.entries, 'cash', g.cash) order by g.day)
                                    from (select l.day, count(*) as entries, sum(l.amount)::numeric(10, 2) as cash
                                          from live l
                                          where l.method = 'cash' and l.kind in ('order_payment', 'credit_payment')
                                          group by l.day) g), '[]'::jsonb),
           'totals', (select jsonb_build_object(
                        'entries', count(*),
                        'order_payments', coalesce(sum(l.amount) filter (where l.kind = 'order_payment'), 0)::numeric(10, 2),
                        'credit_payments', coalesce(sum(l.amount) filter (where l.kind = 'credit_payment'), 0)::numeric(10, 2),
                        'collected', coalesce(sum(l.amount) filter (where l.kind in ('order_payment', 'credit_payment')), 0)::numeric(10, 2),
                        'charged', coalesce(sum(l.amount) filter (where l.kind = 'credit_charge'), 0)::numeric(10, 2),
                        'adjustments', coalesce(sum(l.amount) filter (where l.kind = 'credit_adjustment'), 0)::numeric(10, 2),
                        'cash_expected', coalesce(sum(l.amount) filter (
                                           where l.method = 'cash' and l.kind in ('order_payment', 'credit_payment')), 0)::numeric(10, 2),
                        'voided', (select count(*) from e where e.voided_at is not null))
                      from live l),
           'voided', coalesce((select jsonb_agg(jsonb_build_object(
                                   'id', v.id, 'recorded_at', v.recorded_at, 'kind', v.kind, 'method', v.method,
                                   'reference_no', v.reference_no, 'amount', v.amount,
                                   'customer_name', c.full_name, 'order_code', o.code, 'pickup_no', o.pickup_no,
                                   'recorded_by_name', pr.full_name,
                                   'voided_at', v.voided_at, 'voided_by_name', pv.full_name, 'void_reason', v.void_reason)
                                 order by v.recorded_at, v.id)
                               from e v
                               join public.customers c on c.id = v.customer_id
                               left join public.orders o on o.id = v.order_id
                               left join public.profiles pr on pr.id = v.recorded_by
                               left join public.profiles pv on pv.id = v.voided_by
                               where v.voided_at is not null), '[]'::jsonb))
    into v_result;

  return v_result;
end
$$;

-- 5. Credit balances (§5.8): now --------------------------------------------------------------
-- Customers whose balance isn't zero: the account's limit and status,
-- balance, reserved and available (§8.3, the same rules as credit_summary),
-- the last credit payment, and the OLDEST UNPAID CHARGE: payments pay off the
-- oldest charges first, so it is the first charge (or plus adjustment), in
-- time order, that the payments so far (plus minus adjustments) don't cover.
-- No date range: balances are as of now.

create function public.report_credit()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_today date := public.canteen_today();
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  perform public.log_report_run('credit', null, null);

  with b as (
    select * from public.credit_balances() b where b.balance <> 0
  ),
  debits as (
    -- what adds to the balance, in time order, with the running total
    select p.customer_id, p.recorded_at,
           sum(p.amount) over (partition by p.customer_id order by p.recorded_at, p.id) as running
    from public.payments p
    where p.voided_at is null
      and (p.kind = 'credit_charge' or (p.kind = 'credit_adjustment' and p.amount > 0))
  ),
  credits as (
    -- what pays it off
    select p.customer_id, sum(abs(p.amount)) as paid,
           max(p.recorded_at) filter (where p.kind = 'credit_payment') as last_payment_at
    from public.payments p
    where p.voided_at is null
      and (p.kind = 'credit_payment' or (p.kind = 'credit_adjustment' and p.amount < 0))
    group by p.customer_id
  ),
  oldest as (
    select d.customer_id, min(d.recorded_at) as oldest_unpaid_at
    from debits d
    left join credits c on c.customer_id = d.customer_id
    where d.running > coalesce(c.paid, 0)
    group by d.customer_id
  ),
  r as (
    select c.id as customer_id, c.full_name, a.status, coalesce(a.credit_limit, 0.00) as credit_limit,
           b.balance, f.reserved,
           public.credit_available(coalesce(a.credit_limit, 0), a.status, b.balance, f.reserved) as available,
           cr.last_payment_at, od.oldest_unpaid_at,
           v_today - (od.oldest_unpaid_at at time zone 'Asia/Manila')::date as oldest_unpaid_days
    from b
    join public.customers c on c.id = b.customer_id
    left join public.credit_accounts a on a.customer_id = b.customer_id
    cross join lateral public.credit_figures(b.customer_id) f
    left join credits cr on cr.customer_id = b.customer_id
    left join oldest od on od.customer_id = b.customer_id
  )
  select jsonb_build_object(
           'as_of', public.canteen_now(),
           'rows', coalesce((select jsonb_agg(jsonb_build_object(
                                 'customer_id', r.customer_id, 'customer_name', r.full_name, 'status', r.status,
                                 'credit_limit', r.credit_limit, 'balance', r.balance, 'reserved', r.reserved,
                                 'available', r.available, 'last_payment_at', r.last_payment_at,
                                 'oldest_unpaid_at', r.oldest_unpaid_at, 'oldest_unpaid_days', r.oldest_unpaid_days)
                               order by r.balance desc, r.full_name)
                             from r), '[]'::jsonb),
           'totals', (select jsonb_build_object(
                        'customers', count(*),
                        'outstanding', coalesce(sum(greatest(r.balance, 0)), 0)::numeric(10, 2),
                        'credit_limit', coalesce(sum(r.credit_limit), 0)::numeric(10, 2),
                        'available', coalesce(sum(r.available), 0)::numeric(10, 2))
                      from r))
    into v_result;

  return v_result;
end
$$;

-- Function privileges -------------------------------------------------------------------------
-- Postgres lets PUBLIC execute new functions and Supabase's default privileges
-- grant them to the API roles, so state each one explicitly.

-- Signed-in users only; each checks is_staff() inside.
revoke execute on function
  public.staff_dashboard(),
  public.report_sales(date, date),
  public.report_top_dishes(date, date),
  public.report_orders(date, date),
  public.report_payments(date, date),
  public.report_credit()
  from public, anon;
grant execute on function
  public.staff_dashboard(),
  public.report_sales(date, date),
  public.report_top_dishes(date, date),
  public.report_orders(date, date),
  public.report_payments(date, date),
  public.report_credit()
  to authenticated;

-- Internal: never called through the API.
revoke execute on function
  public.report_check(date, date),
  public.log_report_run(text, date, date),
  public.credit_balances(),
  public.minutes_1(numeric)
  from public, anon, authenticated;
