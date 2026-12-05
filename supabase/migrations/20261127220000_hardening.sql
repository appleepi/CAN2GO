-- =============================================================================
-- Phase 7: hardening and the two admin tools (plan §6, §9, §12, §13 Phase 7).
--
--   admin_set_role / admin_set_active   re-check "is the caller still an admin?"
--                                       AFTER locking the active admins, so an
--                                       admin demoted a moment ago can't finish
--                                       one more admin action (race test).
--   payments_guard                      one more narrow exception: clear_demo_data
--                                       may delete demo ledger rows (D-89).
--   admin_activity_log(...)             /staff/activity: the log, newest first,
--                                       filtered by action and Manila day, paged,
--                                       with who did it and what it was about.
--   admin_demo_data_summary()           /staff/data: how many demo rows exist.
--   clear_demo_data()                   /staff/data and `npm run demo:clear`:
--                                       removes the demo rows in a safe order and
--                                       keeps anything real (D-88).
--
-- Error keys: ADMIN_ONLY (42501), INVALID_RANGE (22023).
-- =============================================================================

-- Admins demoting each other (backlog, Phase 7) -------------------------------------------
-- Both functions already lock the active admins in id order before the change,
-- and profiles_guard refuses to leave no active admin. The role check at the top
-- ran BEFORE that lock, though: with three admins, A demoting B while B demotes A
-- could let B's call finish after B had lost the role. Checking again after the
-- lock (a fresh snapshot: plpgsql takes one per statement) closes that gap.

create or replace function public.admin_set_role(p_user_id uuid, p_role public.app_role) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target public.profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  if p_user_id is null or p_role is null then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Lock the active admins first, so two admins can't demote each other at once.
  perform 1 from public.profiles where role = 'admin' and is_active order by id for update;
  -- Still an admin once we hold the lock? (Another admin may have just demoted us.)
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  select * into v_target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_target.role = p_role then
    return;
  end if;

  -- profiles_guard raises LAST_ADMIN when this would leave no active admin.
  update public.profiles set role = p_role where id = p_user_id;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'user.set_role', 'profile', p_user_id::text,
          jsonb_build_object('from', v_target.role, 'to', p_role));
end
$$;

create or replace function public.admin_set_active(p_user_id uuid, p_active boolean) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target public.profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  if p_user_id is null or p_active is null then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform 1 from public.profiles where role = 'admin' and is_active order by id for update;
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  select * into v_target from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_target.is_active = p_active then
    return;
  end if;

  -- profiles_guard raises LAST_ADMIN when this would leave no active admin.
  update public.profiles set is_active = p_active where id = p_user_id;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), case when p_active then 'user.reactivate' else 'user.deactivate' end,
          'profile', p_user_id::text, jsonb_build_object('role', v_target.role));
end
$$;

-- Planner estimates for two set-returning helpers (D-90) ------------------------------------
-- Postgres assumes a function returns 1,000 rows unless told otherwise. With a
-- year of orders that guess pushed report_credit()'s estimated cost over
-- jit_above_cost, and JIT compilation alone took ~0.6 s of a 15 ms query
-- (measured by scripts/perf/reports.mjs). The real sizes: credit_figures
-- returns exactly one row; credit_balances one row per customer with credit.
alter function public.credit_figures(uuid, uuid) rows 1;
alter function public.credit_balances() rows 100;

-- The ledger: one more narrow exception for demo rows (D-89) --------------------------------
-- Same rules as before (API roles refused; DELETE refused; UPDATE only through
-- the void hook), except: inside clear_demo_data() the transaction-local flag
-- can2go.clearing_demo = 'on' lets a DELETE through, and only for a demo row,
-- a row on a demo order, or a row for a demo customer. Real entries stay
-- undeletable for everyone.
create or replace function public.payments_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'PROTECTED_COLUMN' using errcode = '42501',
      hint = 'Payments are written only by the payment functions.';
  end if;
  if tg_op = 'INSERT' then
    return new;
  end if;
  if tg_op = 'DELETE' then
    if coalesce(current_setting('can2go.clearing_demo', true), '') = 'on'
       and (old.is_demo
            or exists (select 1 from public.orders o where o.id = old.order_id and o.is_demo)
            or exists (select 1 from public.customers c where c.id = old.customer_id and c.is_demo)) then
      return old;
    end if;
    raise exception 'PAYMENTS_APPEND_ONLY' using errcode = '42501',
      hint = 'Payments are never deleted. Void the entry with a reason instead.';
  end if;

  if coalesce(current_setting('can2go.voiding_payment', true), '') <> old.id::text
     or old.voided_at is not null
     or new.voided_at is null
     or new.void_reason is null
     or (new.id, new.order_id, new.customer_id, new.kind, new.method, new.reference_no, new.amount,
         new.cash_received, new.recorded_by, new.recorded_at, new.note, new.is_demo, new.created_at)
        is distinct from
        (old.id, old.order_id, old.customer_id, old.kind, old.method, old.reference_no, old.amount,
         old.cash_received, old.recorded_by, old.recorded_at, old.note, old.is_demo, old.created_at) then
    raise exception 'PAYMENTS_APPEND_ONLY' using errcode = '42501',
      hint = 'Payments are never changed. Void the entry with a reason instead.';
  end if;
  return new;
end
$$;

-- /staff/activity (admin only) -----------------------------------------------------------------
-- The log keeps IDs only (D-24). For the admin's screen this adds who did it
-- (the profile's name, or null for the seed / SQL editor) and a short "about"
-- (order code, dish, category, customer or account name, report type).
-- Days are Manila days; both ends included. total_count is the number of rows
-- matching the filter (for "Page 2 of 7").
create function public.admin_activity_log(
  p_action text default null,
  p_from date default null,
  p_to date default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id bigint,
  created_at timestamptz,
  actor_id uuid,
  actor_name text,
  action text,
  entity text,
  entity_id text,
  subject text,
  details jsonb,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;

  return query
  with filtered as (
    select l.*, count(*) over () as total_count
    from public.activity_log l
    where (p_action is null or p_action = '' or l.action = p_action)
      and (p_from is null or l.created_at >= (p_from::timestamp at time zone 'Asia/Manila'))
      and (p_to is null or l.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Manila'))
    order by l.created_at desc, l.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select f.id, f.created_at, f.actor_id, p.full_name, f.action, f.entity, f.entity_id,
         case f.entity
           when 'order' then f.details ->> 'code'
           when 'payment' then coalesce(
             f.details ->> 'code',
             (select o.code from public.orders o where o.id = (f.details ->> 'order_id')::uuid),
             (select c.full_name from public.customers c where c.id = (f.details ->> 'customer_id')::uuid))
           when 'menu_item' then (select m.name from public.menu_items m where m.id = f.entity_id::uuid)
           when 'category' then (select k.name from public.categories k where k.id = f.entity_id::uuid)
           when 'customer' then (select c.full_name from public.customers c where c.id = f.entity_id::uuid)
           when 'profile' then (select q.full_name from public.profiles q where q.id = f.entity_id::uuid)
           when 'report' then f.entity_id
         end,
         f.details, f.total_count
  from filtered f
  left join public.profiles p on p.id = f.actor_id
  order by f.created_at desc, f.id desc;
end
$$;

-- /staff/data (admin only) ---------------------------------------------------------------------

-- Who may clear demo data: an active admin (the app), the secret key
-- (`npm run demo:clear`), or a direct database session with no API claims (the
-- SQL editor, psql). PostgREST requests always log in as `authenticator`.
create function public.demo_data_caller_ok() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
      or coalesce(auth.role(), '') = 'service_role'
      or (auth.uid() is null and auth.role() is null and session_user <> 'authenticator')
$$;

-- How many demo rows there are now (the page shows it before the admin clears).
create function public.admin_demo_data_summary() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.demo_data_caller_ok() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'categories', (select count(*) from public.categories where is_demo),
    'dishes', (select count(*) from public.menu_items where is_demo),
    'customers', (select count(*) from public.customers where is_demo),
    'credit_accounts', (select count(*) from public.credit_accounts where is_demo),
    'orders', (select count(*) from public.orders where is_demo),
    'payments', (select count(*) from public.payments where is_demo)
  );
end
$$;

-- Removes the demo data (D-88). One transaction, in this order:
--   1. payments that are demo rows, or sit on a demo order, or belong to a demo
--      customer (a staff member practising on a demo order records a "real"
--      row there; it goes with the order);
--   2. demo orders (their lines and notifications go with them);
--   3. credit accounts and customers that are demo, unless a real order uses
--      the customer (then both are KEPT and counted as kept);
--   4. demo dishes, unless a real order line uses the dish (KEPT);
--   5. demo categories, unless a dish that stays is in it (KEPT);
--   6. pickup-number counters for days that have no orders left.
-- Nothing real is deleted; referenced demo rows are skipped, not an error.
-- Settings, real rows and the activity log stay (the log is append-only and
-- holds IDs only). The run itself is logged as demo.clear.
-- Returns the counts, what was kept, and the photo files of the deleted dishes
-- (the caller removes those from the menu-photos bucket).
create function public.clear_demo_data() returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payments integer;
  v_orders integer;
  v_accounts integer;
  v_customers integer;
  v_dishes integer;
  v_categories integer;
  v_kept_customers integer;
  v_kept_dishes integer;
  v_kept_categories integer;
  v_photos text[];
  v_keep_customers uuid[];
  v_keep_dishes uuid[];
  v_result jsonb;
begin
  if not public.demo_data_caller_ok() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  -- one clear at a time
  perform pg_advisory_xact_lock(hashtext('can2go.clear_demo_data'));

  -- Demo customers a real order uses, and demo dishes a real order line uses.
  select coalesce(array_agg(distinct c.id), '{}') into v_keep_customers
  from public.customers c
  join public.orders o on o.customer_id = c.id and not o.is_demo
  where c.is_demo;
  select coalesce(array_agg(distinct m.id), '{}') into v_keep_dishes
  from public.menu_items m
  join public.order_items i on i.menu_item_id = m.id
  join public.orders o on o.id = i.order_id and not o.is_demo
  where m.is_demo;

  -- 1. the ledger (payments_guard lets these through only with the flag)
  perform set_config('can2go.clearing_demo', 'on', true);
  delete from public.payments p
  where p.is_demo
     or exists (select 1 from public.orders o where o.id = p.order_id and o.is_demo)
     or (exists (select 1 from public.customers c where c.id = p.customer_id and c.is_demo)
         and not (p.customer_id = any (v_keep_customers)));
  get diagnostics v_payments = row_count;
  perform set_config('can2go.clearing_demo', '', true);

  -- 2. demo orders (order_items and notifications cascade)
  delete from public.orders where is_demo;
  get diagnostics v_orders = row_count;

  -- 3. credit accounts, then customers (customer_notes cascade)
  delete from public.credit_accounts a
  using public.customers c
  where c.id = a.customer_id and c.is_demo and not (c.id = any (v_keep_customers));
  get diagnostics v_accounts = row_count;
  delete from public.customers c
  where c.is_demo and not (c.id = any (v_keep_customers));
  get diagnostics v_customers = row_count;

  -- 4. dishes (keep their photo paths for the caller)
  select coalesce(array_agg(x.path order by x.path), '{}') into v_photos
  from (
    select m.photo_path as path from public.menu_items m
    where m.is_demo and not (m.id = any (v_keep_dishes)) and m.photo_path is not null
    union
    select m.thumb_path from public.menu_items m
    where m.is_demo and not (m.id = any (v_keep_dishes)) and m.thumb_path is not null
  ) x;
  delete from public.menu_items m
  where m.is_demo and not (m.id = any (v_keep_dishes));
  get diagnostics v_dishes = row_count;

  -- 5. categories that no remaining dish is in
  delete from public.categories k
  where k.is_demo and not exists (select 1 from public.menu_items m where m.category_id = k.id);
  get diagnostics v_categories = row_count;

  -- 6. counters for days without orders
  delete from public.daily_counters d
  where not exists (select 1 from public.orders o where o.order_day = d.day);

  v_kept_customers := cardinality(v_keep_customers);
  v_kept_dishes := cardinality(v_keep_dishes);
  select count(*) into v_kept_categories from public.categories where is_demo;

  v_result := jsonb_build_object(
    'deleted', jsonb_build_object(
      'payments', v_payments, 'orders', v_orders, 'credit_accounts', v_accounts,
      'customers', v_customers, 'dishes', v_dishes, 'categories', v_categories),
    'kept', jsonb_build_object(
      'customers', v_kept_customers, 'dishes', v_kept_dishes, 'categories', v_kept_categories),
    'photo_paths', to_jsonb(v_photos)
  );

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'demo.clear', 'demo_data', null, v_result - 'photo_paths');

  return v_result;
end
$$;

-- Function privileges ---------------------------------------------------------------------------

-- Signed-in users only; each checks the admin role inside.
revoke execute on function
  public.admin_activity_log(text, date, date, integer, integer),
  public.admin_demo_data_summary(),
  public.clear_demo_data()
  from public, anon;
grant execute on function
  public.admin_activity_log(text, date, date, integer, integer),
  public.admin_demo_data_summary(),
  public.clear_demo_data()
  to authenticated;
-- the secret key (npm run demo:clear on a real project)
grant execute on function public.admin_demo_data_summary(), public.clear_demo_data() to service_role;

-- Internal.
revoke execute on function public.demo_data_caller_ok() from public, anon, authenticated;
