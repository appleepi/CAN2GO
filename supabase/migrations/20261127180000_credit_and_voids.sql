-- =============================================================================
-- Phase 5: credit accounts, voids and receipts (FR-05, US-05, BR-4; plan §5.1
-- deletion request, §5.3 payment choice, §5.6 credit texts, §5.7, §8.1 step 7,
-- §8.3, §8.5 race #3, §9, §12)
--
--   credit_accounts   one row per customer who may buy on credit: the limit
--                     and the status (active | suspended). The balance is
--                     never stored: it is computed from the payments ledger.
--
-- The money rules (§8.3), all in SQL:
--   balance   = Σ credit charges − Σ credit payments + Σ adjustments  (non-voided)
--   reserved  = Σ totals of the customer's orders in progress with
--               payment_preference 'credit' that aren't settled yet
--               (once charged, the order is in the balance instead)
--   available = max(0, limit − balance − reserved) for an ACTIVE account;
--               0 for a suspended account or none
-- credit_figures() computes balance and reserved; credit_summary() is the one
-- read that feeds the staff and the customer pages.
--
-- Writes (each role-checked, each writes activity_log):
--   place_order (replaced)           §8.1 step 7: locks the account row after
--                                    the customer row (D-43 order kept) and
--                                    refuses NOT_ENOUGH_CREDIT:<available>
--   charge_order_to_credit(order)    staff: settle an order on the account
--   staff_hand_over (replaced)       p_method 'credit' charges the account and
--                                    completes the order in ONE transaction
--   record_order_payment (replaced)  may now also collect a picked-up order
--                                    whose settlement was voided
--   record_credit_payment(...)       staff: money toward the balance
--   admin_set_credit_account(...)    admin: limit and status
--   admin_credit_adjustment(...)     admin: ± amount with a note
--   void_payment(payment, reason)    staff: own entries, same Manila day;
--                                    admin: any. Uses the Phase 4 hook (D-55).
--   admin_anonymize_customer(c)      admin: the §5.1 deletion request
--
-- Notifications (§5.6) are written by a trigger on payments, never by the
-- RPCs: credit charge, credit payment and adjustment. Voids notify no one.
--
-- Lock order everywhere (no deadlocks): customer row -> credit account (place
-- order); order row -> credit account (charge, void) -> payment row (void).
--
-- Errors (stable keys as the message; lib/orders/errors.ts and
-- lib/credit/errors.ts map them):
--   STAFF_ONLY, ADMIN_ONLY, NOT_SIGNED_IN, NOT_YOUR_ACCOUNT,
--   VOID_NOT_YOURS                                                     (42501)
--   NOT_ENOUGH_CREDIT:<available>, ACCOUNT_SUSPENDED,
--   CREDIT_PAYMENT_TOO_LARGE:<balance>, ADJUSTMENT_TOO_LARGE:<balance>,
--   VOID_TOO_LATE, ALREADY_VOIDED, CUSTOMER_ANONYMIZED,
--   ALREADY_ANONYMIZED, CUSTOMER_HAS_ORDERS,
--   CREDIT_BALANCE_NOT_ZERO:<balance>, CUSTOMER_IS_STAFF               (P0001)
--   CREDIT_NOT_AVAILABLE, INVALID_AMOUNT, INVALID_CREDIT_LIMIT,
--   INVALID_CREDIT_STATUS, NO_CREDIT_ACCOUNT, ADJUSTMENT_NOTE_REQUIRED,
--   VOID_REASON_REQUIRED, VOID_REASON_TOO_LONG                         (22023)
--   PAYMENT_NOT_FOUND, CUSTOMER_NOT_FOUND                              (P0002)
--
-- Runs unchanged on Supabase and on the local test cluster (with the shim).
-- =============================================================================

-- credit_accounts ----------------------------------------------------------------------------

create table public.credit_accounts (
  customer_id uuid primary key references public.customers (id) on delete restrict,
  -- ₱0 means "no credit" (the DEMO default in settings, §5.9)
  credit_limit numeric(10, 2) not null default 0 check (credit_limit between 0 and 99999.99),
  status text not null default 'active' check (status in ('active', 'suspended')),
  -- a profile id; no foreign key, as activity_log (D-24)
  updated_by uuid,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.credit_accounts is
  'A customer''s credit account (§5.7, §9): limit and status. The balance is computed from payments (§8.3). Written only by admin_set_credit_account().';

alter table public.credit_accounts enable row level security;

-- Customers read their own account; active staff and admins read all of them.
create policy credit_accounts_select_own_or_staff on public.credit_accounts
  for select to authenticated
  using (customer_id = (select public.current_customer_id()) or (select public.is_staff()));

-- No direct insert, update or delete for the API roles.
revoke all on table public.credit_accounts from anon, authenticated;
grant select on table public.credit_accounts to authenticated;

-- Backstop for the grants: API roles never write credit accounts directly.
create function public.credit_accounts_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'PROTECTED_COLUMN' using errcode = '42501',
      hint = 'Credit accounts change only through admin_set_credit_account().';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end
$$;

create trigger credit_accounts_guard
  before insert or update or delete on public.credit_accounts
  for each row execute function public.credit_accounts_guard();

-- Money in words, for notifications: 410 -> '₱410.00', -10 -> '-₱10.00' -------------------

create function public.peso_text(p_amount numeric) returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_amount < 0 then '-' else '' end || '₱' || to_char(abs(p_amount), 'FM999,999,990.00')
$$;

-- The §8.3 figures ---------------------------------------------------------------------------

-- Balance and reserved for one customer (internal). p_exclude_order leaves one
-- order out of "reserved": the order being charged must not count against
-- itself (its own total is already reserved while it is in progress).
create function public.credit_figures(p_customer_id uuid, p_exclude_order uuid default null)
returns table (balance numeric, reserved numeric)
language sql
stable
set search_path = ''
as $$
  select
    coalesce((
      select sum(case p.kind when 'credit_payment' then -p.amount else p.amount end)
      from public.payments p
      where p.customer_id = p_customer_id
        and p.kind in ('credit_charge', 'credit_payment', 'credit_adjustment')
        and p.voided_at is null
    ), 0)::numeric(10, 2),
    coalesce((
      select sum(o.total)
      from public.orders o
      where o.customer_id = p_customer_id
        and o.status in ('pending', 'processing', 'ready')
        and o.payment_preference = 'credit'
        and o.id is distinct from p_exclude_order
        and not public.order_is_settled(o.id)
    ), 0)::numeric(10, 2)
$$;

-- available = max(0, limit − balance − reserved), only for an active account.
create function public.credit_available(p_limit numeric, p_status text, p_balance numeric, p_reserved numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when p_status = 'active' then round(greatest(0, p_limit - p_balance - p_reserved), 2) else 0.00 end
$$;

-- One customer's credit account as both pages show it (§5.7): staff may ask
-- about anyone; a customer only about themselves (p_customer_id null = me).
-- No row when there is no such customer (or the caller has no customer record).
-- has_account false = no credit account yet (limit 0, status null).
create function public.credit_summary(p_customer_id uuid default null, p_exclude_order uuid default null)
returns table (
  customer_id uuid,
  has_account boolean,
  credit_limit numeric,
  status text,
  balance numeric,
  reserved numeric,
  available numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_customer_id();
  v_customer uuid := coalesce(p_customer_id, v_me);
begin
  if auth.uid() is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
  if v_customer is null then
    return;
  end if;
  if not public.is_staff() and v_customer is distinct from v_me then
    raise exception 'NOT_YOUR_ACCOUNT' using errcode = '42501';
  end if;

  return query
    select c.id, a.customer_id is not null, coalesce(a.credit_limit, 0.00), a.status, f.balance, f.reserved,
           public.credit_available(coalesce(a.credit_limit, 0), a.status, f.balance, f.reserved)
    from public.customers c
    cross join lateral public.credit_figures(c.id, p_exclude_order) f
    left join public.credit_accounts a on a.customer_id = c.id
    where c.id = v_customer;
end
$$;

-- The account's history (§5.7 "history"): charges, credit payments and
-- adjustments, voided ones too (with the reason), newest first. Same access
-- as credit_summary. The staff member's name is shown to staff only.
create function public.credit_history(p_customer_id uuid default null, p_limit integer default 100)
returns table (
  id uuid,
  kind public.payment_kind,
  method public.payment_method,
  reference_no text,
  amount numeric,
  cash_received numeric,
  change_due numeric,
  recorded_at timestamptz,
  recorded_by_name text,
  note text,
  voided_at timestamptz,
  void_reason text,
  order_code text,
  pickup_no integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_customer_id();
  v_customer uuid := coalesce(p_customer_id, v_me);
  v_staff boolean := public.is_staff();
begin
  if auth.uid() is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
  if v_customer is null then
    return;
  end if;
  if not v_staff and v_customer is distinct from v_me then
    raise exception 'NOT_YOUR_ACCOUNT' using errcode = '42501';
  end if;

  return query
    select p.id, p.kind, p.method, p.reference_no, p.amount, p.cash_received, p.change_due, p.recorded_at,
           case when v_staff then pr.full_name end, p.note, p.voided_at, p.void_reason, o.code, o.pickup_no
    from public.payments p
    left join public.orders o on o.id = p.order_id
    left join public.profiles pr on pr.id = p.recorded_by
    where p.customer_id = v_customer
      and p.kind in ('credit_charge', 'credit_payment', 'credit_adjustment')
    order by p.recorded_at desc, p.id
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end
$$;

-- Credit notifications (§5.6), written by a trigger like the order ones ------------------------

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'order_placed', 'order_preparing', 'order_ready', 'order_picked_up', 'order_cancelled',
  'credit_charged', 'credit_payment', 'credit_adjustment'
));

-- After a credit charge, credit payment or adjustment: the customer gets the
-- amount and the new balance (§5.6). Customers without a sign-in get nothing.
-- Voids notify no one (D-70): the customer sees the struck-through entry and
-- its reason in their account history.
create function public.payments_notify() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_balance numeric;
  v_kind text;
  v_title text;
begin
  if new.kind not in ('credit_charge', 'credit_payment', 'credit_adjustment') then
    return new;
  end if;
  select c.user_id into v_user from public.customers c where c.id = new.customer_id;
  if v_user is null then
    return new;
  end if;
  select f.balance into v_balance from public.credit_figures(new.customer_id) f;

  case new.kind
    when 'credit_charge' then
      v_kind := 'credit_charged';
      v_title := format('%s charged to your account', public.peso_text(new.amount));
    when 'credit_payment' then
      v_kind := 'credit_payment';
      v_title := format('Payment received: %s', public.peso_text(new.amount));
    else
      v_kind := 'credit_adjustment';
      v_title := format('Account adjusted: %s', public.peso_text(new.amount));
  end case;

  insert into public.notifications (user_id, order_id, kind, title, body)
  values (v_user, new.order_id, v_kind, v_title, format('Balance: %s.', public.peso_text(v_balance)));
  return new;
end
$$;

create trigger payments_notify
  after insert on public.payments
  for each row execute function public.payments_notify();

-- Placing an order, now with the credit check (§8.1 step 7) ---------------------------------------

-- As in Phase 3, plus: with payment_preference 'credit' the customer's credit
-- account row is locked right after the customer row (D-43: customer ->
-- account -> dishes -> day counter), the account must be active
-- (CREDIT_NOT_AVAILABLE otherwise), and after the total is computed the
-- available credit must cover it (NOT_ENOUGH_CREDIT:<available>). The order is
-- then "reserved" against the account until it is charged at hand-over.
create or replace function public.place_order(
  p_lines jsonb,
  p_pickup_at timestamptz,
  p_payment_preference public.payment_preference,
  p_note text,
  p_client_request_id uuid
) returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_customer uuid;
  v_order public.orders%rowtype;
  s public.settings%rowtype;
  v_state text;
  v_now timestamptz := public.canteen_now();
  v_today date := public.canteen_today();
  v_local timestamp;
  v_close timestamptz;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_line jsonb;
  v_dish_id uuid;
  v_qty integer;
  v_line_note text;
  v_wanted jsonb := '{}'::jsonb;   -- dish id -> {"quantity": n, "note": "..."}
  v_count integer;
  v_active integer;
  v_dish record;
  v_total numeric(10, 2) := 0;
  v_pickup_no integer;
  v_code text;
  v_credit boolean := p_payment_preference = 'credit';
  v_account public.credit_accounts%rowtype;
  v_balance numeric;
  v_reserved numeric;
  v_available numeric;
begin
  -- 1. The caller: an active account with a customer record. Never a parameter.
  if v_uid is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
  v_customer := public.current_customer_id();
  if v_customer is null then
    raise exception 'NOT_A_CUSTOMER' using errcode = '42501';
  end if;
  if p_client_request_id is null then
    raise exception 'INVALID_REQUEST' using errcode = '22023';
  end if;

  -- 2. Idempotency: repeats of the same request run one after another, and a
  --    repeat returns the order the first one made, unchanged.
  perform pg_advisory_xact_lock(hashtextextended(v_customer::text || '/' || p_client_request_id::text, 0));
  select * into v_order from public.orders
   where customer_id = v_customer and client_request_id = p_client_request_id;
  if found then
    return v_order;
  end if;

  -- One order at a time per customer, so two different requests can't both
  -- slip under the in-progress limit. (NO KEY UPDATE doesn't block the
  -- foreign-key checks of other transactions.)
  perform 1 from public.customers where id = v_customer for no key update;

  -- 7a. Charging to the account: lock the account row now, right after the
  --     customer row (D-43), so the available credit can't change under us.
  if v_credit then
    select * into v_account from public.credit_accounts where customer_id = v_customer for update;
  end if;

  -- 3. Ordering is open: paused wins over the hours (canteen_status, D-30).
  select * into s from public.settings where id;
  select cs.state into v_state from public.canteen_status() cs;
  if v_state = 'paused' then
    raise exception 'ORDERING_PAUSED';
  elsif v_state is distinct from 'open' then
    raise exception 'ORDERING_CLOSED';
  end if;

  -- A chosen pickup time: today, on a slot, at least the lead time ahead and
  -- no later than 15 minutes before closing. lib/orders/slots.ts makes the
  -- same list for the checkout page.
  if p_pickup_at is not null then
    v_local := p_pickup_at at time zone 'Asia/Manila';
    v_close := (v_today + s.close_time) at time zone 'Asia/Manila';
    if v_local::date <> v_today
       or extract(epoch from v_local::time) % (s.pickup_slot_minutes * 60) <> 0
       or p_pickup_at < v_now + make_interval(mins => s.min_lead_minutes)
       or p_pickup_at > v_close - interval '15 minutes' then
      raise exception 'INVALID_PICKUP_TIME' using errcode = '22023';
    end if;
  end if;

  -- 7b. Only an active credit account can be charged (none, or suspended: no).
  if v_credit and (v_account.customer_id is null or v_account.status <> 'active') then
    raise exception 'CREDIT_NOT_AVAILABLE' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'ORDER_NOTE_TOO_LONG' using errcode = '22023';
  end if;

  -- 4. Limits: orders in progress, lines, quantities.
  select count(*) into v_active from public.orders
   where customer_id = v_customer and status in ('pending', 'processing', 'ready');
  if v_active >= s.max_active_orders then
    raise exception 'TOO_MANY_ACTIVE_ORDERS:%', s.max_active_orders;
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'INVALID_LINE' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_lines);
  if v_count = 0 then
    raise exception 'EMPTY_ORDER' using errcode = '22023';
  end if;
  if v_count > s.max_lines_per_order then
    raise exception 'TOO_MANY_LINES:%', s.max_lines_per_order using errcode = '22023';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(v_line) <> 'object'
       or jsonb_typeof(v_line -> 'dish_id') is distinct from 'string'
       or (v_line ->> 'dish_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or jsonb_typeof(v_line -> 'quantity') is distinct from 'number'
       or coalesce(jsonb_typeof(v_line -> 'note'), 'null') not in ('string', 'null') then
      raise exception 'INVALID_LINE' using errcode = '22023';
    end if;
    v_dish_id := (v_line ->> 'dish_id')::uuid;
    if (v_line -> 'quantity')::numeric <> trunc((v_line -> 'quantity')::numeric)
       or (v_line -> 'quantity')::numeric < 1
       or (v_line -> 'quantity')::numeric > s.max_qty_per_dish then
      raise exception 'INVALID_QUANTITY:%', s.max_qty_per_dish using errcode = '22023';
    end if;
    v_qty := (v_line -> 'quantity')::integer;
    v_line_note := nullif(btrim(coalesce(v_line ->> 'note', '')), '');
    if char_length(v_line_note) > 100 then
      raise exception 'LINE_NOTE_TOO_LONG' using errcode = '22023';
    end if;
    -- One line per dish: the cart never sends two, so a repeat is refused (D-41).
    if v_wanted ? v_dish_id::text then
      raise exception 'DUPLICATE_DISH:%', v_dish_id using errcode = '22023';
    end if;
    v_wanted := v_wanted || jsonb_build_object(v_dish_id::text, jsonb_build_object('quantity', v_qty, 'note', v_line_note));
  end loop;

  -- 5. Lock the dishes in id order (no deadlocks between two orders), then
  --    check each one. The first problem stops everything: nothing is saved.
  for v_dish in
    select m.id, m.name, m.price, m.is_active, m.is_available, m.servings_left, c.is_active as category_active
    from public.menu_items m
    join public.categories c on c.id = m.category_id
    where m.id in (select k::uuid from jsonb_object_keys(v_wanted) k)
    order by m.id
    for update of m
  loop
    v_qty := (v_wanted -> v_dish.id::text ->> 'quantity')::integer;
    if not v_dish.is_active or not v_dish.category_active or not v_dish.is_available
       or v_dish.servings_left = 0 then
      raise exception 'DISH_UNAVAILABLE:%', v_dish.id;
    end if;
    if v_dish.servings_left is not null and v_dish.servings_left < v_qty then
      raise exception 'NOT_ENOUGH_SERVINGS:%:%', v_dish.id, v_dish.servings_left;
    end if;
    -- 6. The price comes from the database; the total is computed here.
    v_total := v_total + v_dish.price * v_qty;
    v_wanted := jsonb_set(v_wanted, array[v_dish.id::text, 'name'], to_jsonb(v_dish.name));
    v_wanted := jsonb_set(v_wanted, array[v_dish.id::text, 'price'], to_jsonb(v_dish.price));
  end loop;

  -- a dish id that matched no dish at all (removed, or made up)
  select k into v_dish_id from jsonb_object_keys(v_wanted) k
   where not (v_wanted -> k ? 'price') order by k limit 1;
  if v_dish_id is not null then
    raise exception 'DISH_UNAVAILABLE:%', v_dish_id;
  end if;

  -- 7c. The available credit (§8.3) must cover the total. The account row is
  --     locked, so a parallel credit order waits and then sees this one.
  if v_credit then
    select f.balance, f.reserved into v_balance, v_reserved from public.credit_figures(v_customer) f;
    v_available := public.credit_available(v_account.credit_limit, v_account.status, v_balance, v_reserved);
    if v_available < v_total then
      raise exception 'NOT_ENOUGH_CREDIT:%', to_char(v_available, 'FM9999990.00');
    end if;
  end if;

  -- 8. Use up the counted servings. CHECK (servings_left >= 0) is the final guard.
  update public.menu_items m
     set servings_left = m.servings_left - (v_wanted -> m.id::text ->> 'quantity')::integer
   where m.id in (select k::uuid from jsonb_object_keys(v_wanted) k)
     and m.servings_left is not null;

  -- 9. The next pickup number for today (restarts every canteen day).
  insert into public.daily_counters as d (day, last_pickup_no)
  values (v_today, 1)
  on conflict (day) do update
    set last_pickup_no = d.last_pickup_no + 1, updated_at = now()
  returning d.last_pickup_no into v_pickup_no;

  -- 10. A code no other order has (the unique index is the final guard).
  for i in 1..10 loop
    v_code := public.new_order_code();
    exit when not exists (select 1 from public.orders o where o.code = v_code);
    v_code := null;
  end loop;
  if v_code is null then
    raise exception 'ORDER_CODE_EXHAUSTED';
  end if;

  -- 11. The order and its lines. The orders_notify trigger writes the
  --     "Order #047 placed" notification and the activity log.
  insert into public.orders (code, order_day, pickup_no, customer_id, status, pickup_at,
                             payment_preference, note, total, client_request_id, placed_at)
  values (v_code, v_today, v_pickup_no, v_customer, 'pending', p_pickup_at,
          coalesce(p_payment_preference, 'counter'), v_note, v_total, p_client_request_id, v_now)
  returning * into v_order;

  insert into public.order_items (order_id, menu_item_id, item_name, unit_price, quantity, note)
  select v_order.id, w.key::uuid, w.value ->> 'name', (w.value ->> 'price')::numeric,
         (w.value ->> 'quantity')::integer, w.value ->> 'note'
  from jsonb_each(v_wanted) w
  order by w.key;

  return v_order;
end
$$;

-- Staff: record an order payment (replaced) ---------------------------------------------------------

-- As in Phase 4, except that a picked-up order may be paid too when it isn't
-- settled: that happens when its settlement was voided ("Payment voided.
-- Collect it again."). ORDER_NOT_PAYABLE is gone.
create or replace function public.record_order_payment(
  p_order_id uuid,
  p_method public.payment_method,
  p_amount numeric,
  p_reference_no text default null,
  p_cash_received numeric default null,
  p_note text default null
) returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_ref text := nullif(btrim(coalesce(p_reference_no, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_cash numeric := p_cash_received;
  v_payment public.payments%rowtype;
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;

  -- One payment at a time per order (the unique index is the final guard).
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'ORDER_CANCELLED';
  end if;
  if public.order_is_settled(v_order.id) then
    raise exception 'ALREADY_SETTLED';
  end if;

  if p_method is null or p_method not in ('cash', 'gcash', 'maya', 'bank', 'other') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023',
      hint = 'Order payments are cash, gcash, maya, bank or other. Use charge_order_to_credit for the account.';
  end if;
  if p_amount is null or p_amount <> v_order.total then
    raise exception 'AMOUNT_NOT_TOTAL:%', v_order.total using errcode = '22023';
  end if;

  if p_method = 'cash' then
    v_ref := null;
    if v_cash is null then
      raise exception 'CASH_RECEIVED_REQUIRED' using errcode = '22023';
    end if;
    if v_cash <> round(v_cash, 2) or v_cash >= 100000 then
      raise exception 'INVALID_CASH_RECEIVED' using errcode = '22023';
    end if;
    if v_cash < v_order.total then
      raise exception 'CASH_RECEIVED_TOO_LOW' using errcode = '22023';
    end if;
  else
    v_cash := null;
    if v_ref is null then
      raise exception 'REFERENCE_REQUIRED' using errcode = '22023';
    end if;
  end if;
  if char_length(v_ref) > 60 then
    raise exception 'REFERENCE_TOO_LONG' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'PAYMENT_NOTE_TOO_LONG' using errcode = '22023';
  end if;

  insert into public.payments (order_id, customer_id, kind, method, reference_no, amount, cash_received,
                               recorded_by, recorded_at, note)
  values (v_order.id, v_order.customer_id, 'order_payment', p_method, v_ref, v_order.total, v_cash,
          auth.uid(), public.canteen_now(), v_note)
  returning * into v_payment;

  -- Touch the order so boards and the customer's page hear about it (D-57).
  update public.orders set updated_at = now() where id = v_order.id;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'payment.record', 'payment', v_payment.id::text,
          jsonb_build_object('order_id', v_order.id, 'code', v_order.code, 'kind', v_payment.kind,
                             'method', v_payment.method, 'amount', v_payment.amount));
  return v_payment;
end
$$;

-- Staff: charge an order to the customer's account (§5.7) ------------------------------------------

-- Settles the order with a credit_charge equal to its total (no money moves).
-- Works for any order that isn't cancelled or settled, whatever its payment
-- preference: staff may also charge a "pay at the counter" order when the
-- customer has room. The account must be active, and the available credit,
-- counted WITHOUT this order's own reservation, must cover the total.
-- Locks: the order row, then the account row.
create function public.charge_order_to_credit(p_order_id uuid, p_note text default null) returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_account public.credit_accounts%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_balance numeric;
  v_reserved numeric;
  v_available numeric;
  v_payment public.payments%rowtype;
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'ORDER_CANCELLED';
  end if;
  if public.order_is_settled(v_order.id) then
    raise exception 'ALREADY_SETTLED';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'PAYMENT_NOTE_TOO_LONG' using errcode = '22023';
  end if;

  select * into v_account from public.credit_accounts where customer_id = v_order.customer_id for update;
  if not found then
    raise exception 'CREDIT_NOT_AVAILABLE' using errcode = '22023';
  end if;
  if v_account.status <> 'active' then
    raise exception 'ACCOUNT_SUSPENDED';
  end if;

  select f.balance, f.reserved into v_balance, v_reserved from public.credit_figures(v_order.customer_id, v_order.id) f;
  v_available := public.credit_available(v_account.credit_limit, v_account.status, v_balance, v_reserved);
  if v_available < v_order.total then
    raise exception 'NOT_ENOUGH_CREDIT:%', to_char(v_available, 'FM9999990.00');
  end if;

  -- The payments_notify trigger tells the customer ("₱110.00 charged to your account").
  insert into public.payments (order_id, customer_id, kind, method, amount, recorded_by, recorded_at, note)
  values (v_order.id, v_order.customer_id, 'credit_charge', 'credit', v_order.total,
          auth.uid(), public.canteen_now(), v_note)
  returning * into v_payment;

  update public.orders set updated_at = now() where id = v_order.id;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'payment.record', 'payment', v_payment.id::text,
          jsonb_build_object('order_id', v_order.id, 'code', v_order.code, 'kind', v_payment.kind,
                             'method', v_payment.method, 'amount', v_payment.amount));
  return v_payment;
end
$$;

-- Staff: Hand over, now also "Charge to account" (replaced) -------------------------------------------

-- p_method 'credit' charges the account (charge_order_to_credit), any money
-- method records the payment (record_order_payment), null = already settled.
-- Then the order is completed. All in one transaction: if completing fails,
-- the charge or payment is rolled back too (D-58).
create or replace function public.staff_hand_over(
  p_order_id uuid,
  p_expected public.order_status,
  p_method public.payment_method default null,
  p_amount numeric default null,
  p_reference_no text default null,
  p_cash_received numeric default null,
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if p_method = 'credit' then
    select * into v_payment from public.charge_order_to_credit(p_order_id, p_note);
  elsif p_method is not null then
    select * into v_payment
    from public.record_order_payment(p_order_id, p_method, p_amount, p_reference_no, p_cash_received, p_note);
  end if;
  select * into v_order from public.staff_set_order_status(p_order_id, p_expected, 'completed');
  return jsonb_build_object('order_id', v_order.id, 'code', v_order.code, 'status', v_order.status,
                            'change_due', v_payment.change_due);
end
$$;

-- Staff: a credit payment toward the balance (§5.7) -------------------------------------------------

-- Money received for the account: cash (the cash received is optional, for
-- the change), or GCash / Maya / bank / other with the reference number.
-- 0 < amount <= the current balance (CREDIT_PAYMENT_TOO_LARGE:<balance>).
-- A suspended account can still be paid. The account row is locked first, so
-- two payments at once can't both fit under the balance.
create function public.record_credit_payment(
  p_customer_id uuid,
  p_amount numeric,
  p_method public.payment_method,
  p_reference_no text default null,
  p_cash_received numeric default null,
  p_note text default null
) returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref text := nullif(btrim(coalesce(p_reference_no, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_cash numeric := p_cash_received;
  v_balance numeric;
  v_payment public.payments%rowtype;
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if p_method is null or p_method not in ('cash', 'gcash', 'maya', 'bank', 'other') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) or p_amount >= 100000 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;

  perform 1 from public.credit_accounts where customer_id = p_customer_id for update;
  select f.balance into v_balance from public.credit_figures(p_customer_id) f;
  if p_amount > v_balance then
    raise exception 'CREDIT_PAYMENT_TOO_LARGE:%', to_char(v_balance, 'FM9999990.00');
  end if;

  if p_method = 'cash' then
    v_ref := null;
    if v_cash is not null then
      if v_cash <> round(v_cash, 2) or v_cash >= 100000 then
        raise exception 'INVALID_CASH_RECEIVED' using errcode = '22023';
      end if;
      if v_cash < p_amount then
        raise exception 'CASH_RECEIVED_TOO_LOW' using errcode = '22023';
      end if;
    end if;
  else
    v_cash := null;
    if v_ref is null then
      raise exception 'REFERENCE_REQUIRED' using errcode = '22023';
    end if;
  end if;
  if char_length(v_ref) > 60 then
    raise exception 'REFERENCE_TOO_LONG' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'PAYMENT_NOTE_TOO_LONG' using errcode = '22023';
  end if;

  -- The payments_notify trigger tells the customer ("Payment received: ₱200.00").
  insert into public.payments (customer_id, kind, method, reference_no, amount, cash_received,
                               recorded_by, recorded_at, note)
  values (p_customer_id, 'credit_payment', p_method, v_ref, p_amount, v_cash,
          auth.uid(), public.canteen_now(), v_note)
  returning * into v_payment;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'payment.record', 'payment', v_payment.id::text,
          jsonb_build_object('customer_id', p_customer_id, 'kind', v_payment.kind,
                             'method', v_payment.method, 'amount', v_payment.amount));
  return v_payment;
end
$$;

-- Admin: the account's limit and status (§5.7) ----------------------------------------------------

-- Creates the account the first time (p_limit null = the default limit from
-- settings, DEMO ₱0) or changes it. Lowering the limit below the balance is
-- allowed: the available credit is then ₱0.00 until it is paid down.
create function public.admin_set_credit_account(
  p_customer_id uuid,
  p_limit numeric,
  p_status text
) returns public.credit_accounts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.credit_accounts%rowtype;
  v_new public.credit_accounts%rowtype;
  v_limit numeric := p_limit;
  v_anonymized timestamptz;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  select c.anonymized_at into v_anonymized from public.customers c where c.id = p_customer_id;
  if not found then
    raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_anonymized is not null then
    raise exception 'CUSTOMER_ANONYMIZED';
  end if;
  if p_status is null or p_status not in ('active', 'suspended') then
    raise exception 'INVALID_CREDIT_STATUS' using errcode = '22023';
  end if;

  select * into v_old from public.credit_accounts where customer_id = p_customer_id for update;
  if v_limit is null then
    v_limit := coalesce(v_old.credit_limit, (select s.default_credit_limit from public.settings s where s.id));
  end if;
  if v_limit < 0 or v_limit > 99999.99 or v_limit <> round(v_limit, 2) then
    raise exception 'INVALID_CREDIT_LIMIT' using errcode = '22023';
  end if;

  insert into public.credit_accounts as a (customer_id, credit_limit, status, updated_by)
  values (p_customer_id, v_limit, p_status, auth.uid())
  on conflict (customer_id) do update
    set credit_limit = excluded.credit_limit, status = excluded.status, updated_by = excluded.updated_by
  returning * into v_new;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'credit.account', 'customer', p_customer_id::text,
          jsonb_build_object('from', case when v_old.customer_id is null then null
                                          else jsonb_build_object('limit', v_old.credit_limit, 'status', v_old.status) end,
                             'to', jsonb_build_object('limit', v_new.credit_limit, 'status', v_new.status)));
  return v_new;
end
$$;

-- Admin: an adjustment, plus or minus, with a note (§5.7) ---------------------------------------------

-- E.g. −₱10.00 "rounding" or a write-off. Needs an account. The balance may
-- not go below zero (ADJUSTMENT_TOO_LARGE:<balance>).
create function public.admin_credit_adjustment(p_customer_id uuid, p_amount numeric, p_note text)
returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_balance numeric;
  v_payment public.payments%rowtype;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  if p_amount is null or p_amount = 0 or p_amount <> round(p_amount, 2) or abs(p_amount) >= 100000 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;
  if v_note is null then
    raise exception 'ADJUSTMENT_NOTE_REQUIRED' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'PAYMENT_NOTE_TOO_LONG' using errcode = '22023';
  end if;

  perform 1 from public.credit_accounts where customer_id = p_customer_id for update;
  if not found then
    raise exception 'NO_CREDIT_ACCOUNT' using errcode = '22023';
  end if;
  select f.balance into v_balance from public.credit_figures(p_customer_id) f;
  if v_balance + p_amount < 0 then
    raise exception 'ADJUSTMENT_TOO_LARGE:%', to_char(v_balance, 'FM9999990.00');
  end if;

  insert into public.payments (customer_id, kind, method, amount, recorded_by, recorded_at, note)
  values (p_customer_id, 'credit_adjustment', 'adjustment', p_amount, auth.uid(), public.canteen_now(), v_note)
  returning * into v_payment;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'payment.record', 'payment', v_payment.id::text,
          jsonb_build_object('customer_id', p_customer_id, 'kind', v_payment.kind, 'amount', v_payment.amount));
  return v_payment;
end
$$;

-- Voids (§5.7) ---------------------------------------------------------------------------------------

-- May the caller void this entry? Admins: any entry. Staff: only entries they
-- recorded, on the same Manila day. Never one that is already voided. Used
-- for the Void buttons; void_payment() checks the same rule with its own
-- error keys.
create function public.can_void_payment(p_recorded_by uuid, p_recorded_at timestamptz, p_voided_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_voided_at is null and (
    public.is_admin()
    or (public.is_staff()
        and p_recorded_by = auth.uid()
        and (p_recorded_at at time zone 'Asia/Manila')::date = public.canteen_today())
  )
$$;

-- Voids one ledger entry with a reason. The entry stays, struck through, and
-- is left out of every total (§5.7). Voiding an order's settlement makes the
-- order Unpaid again; its status doesn't change. Uses the Phase 4 hook in
-- payments_guard (D-55): the flag names this one row for this transaction.
-- Locks: the order (if any), the customer's credit account, then the entry.
create function public.void_payment(p_payment_id uuid, p_reason text) returns public.payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_entry public.payments%rowtype;
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if v_reason is null then
    raise exception 'VOID_REASON_REQUIRED' using errcode = '22023';
  end if;
  if char_length(v_reason) > 200 then
    raise exception 'VOID_REASON_TOO_LONG' using errcode = '22023';
  end if;

  select * into v_entry from public.payments where id = p_payment_id;
  if not found then
    raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_entry.order_id is not null then
    perform 1 from public.orders where id = v_entry.order_id for update;
  end if;
  perform 1 from public.credit_accounts where customer_id = v_entry.customer_id for update;
  select * into v_entry from public.payments where id = p_payment_id for update;

  if v_entry.voided_at is not null then
    raise exception 'ALREADY_VOIDED';
  end if;
  if not public.is_admin() then
    if v_entry.recorded_by is distinct from auth.uid() then
      raise exception 'VOID_NOT_YOURS' using errcode = '42501',
        hint = 'Staff void only entries they recorded. Ask the owner (admin).';
    end if;
    if (v_entry.recorded_at at time zone 'Asia/Manila')::date <> public.canteen_today() then
      raise exception 'VOID_TOO_LATE' using hint = 'Staff void their own entries on the same day only. Ask the owner (admin).';
    end if;
  end if;

  perform set_config('can2go.voiding_payment', v_entry.id::text, true);
  update public.payments
     set voided_at = public.canteen_now(), voided_by = auth.uid(), void_reason = v_reason
   where id = v_entry.id
  returning * into v_entry;
  perform set_config('can2go.voiding_payment', '', true);

  if v_entry.order_id is not null then
    update public.orders set updated_at = now() where id = v_entry.order_id;
  end if;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'payment.void', 'payment', v_entry.id::text,
          jsonb_strip_nulls(jsonb_build_object('order_id', v_entry.order_id, 'kind', v_entry.kind,
                                               'method', v_entry.method, 'amount', v_entry.amount)));
  return v_entry;
end
$$;

-- /staff/payments: one Manila day of the ledger -------------------------------------------------------

-- Every entry recorded that day (voided ones too), oldest first, with the
-- customer, the order and who recorded and voided it, and whether the caller
-- may void it. Active staff and admins only (runs as the caller; RLS too).
create function public.staff_payment_entries(p_day date default null)
returns table (
  id uuid,
  kind public.payment_kind,
  method public.payment_method,
  reference_no text,
  amount numeric,
  cash_received numeric,
  change_due numeric,
  recorded_at timestamptz,
  recorded_by_name text,
  note text,
  voided_at timestamptz,
  voided_by_name text,
  void_reason text,
  customer_id uuid,
  customer_name text,
  order_code text,
  pickup_no integer,
  can_void boolean
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_day date := coalesce(p_day, public.canteen_today());
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  return query
    select p.id, p.kind, p.method, p.reference_no, p.amount, p.cash_received, p.change_due, p.recorded_at,
           pr.full_name, p.note, p.voided_at, pv.full_name, p.void_reason, c.id, c.full_name, o.code, o.pickup_no,
           public.can_void_payment(p.recorded_by, p.recorded_at, p.voided_at)
    from public.payments p
    join public.customers c on c.id = p.customer_id
    left join public.orders o on o.id = p.order_id
    left join public.profiles pr on pr.id = p.recorded_by
    left join public.profiles pv on pv.id = p.voided_by
    where p.recorded_at >= (v_day::timestamp at time zone 'Asia/Manila')
      and p.recorded_at < ((v_day + 1)::timestamp at time zone 'Asia/Manila')
    order by p.recorded_at, p.id;
end
$$;

-- The day's totals by kind and method, voided entries left out (§5.7).
create function public.staff_payment_totals(p_day date default null)
returns table (kind public.payment_kind, method public.payment_method, entries integer, total numeric)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_day date := coalesce(p_day, public.canteen_today());
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  return query
    select p.kind, p.method, count(*)::integer, sum(p.amount)::numeric(10, 2)
    from public.payments p
    where p.voided_at is null
      and p.recorded_at >= (v_day::timestamp at time zone 'Asia/Manila')
      and p.recorded_at < ((v_day + 1)::timestamp at time zone 'Asia/Manila')
    group by p.kind, p.method
    order by p.kind, p.method;
end
$$;

-- The staff order page: entries now say whether the caller may void them ------------------------------

create or replace function public.staff_order_detail(p_code text)
returns table (
  id uuid,
  code text,
  order_day date,
  pickup_no integer,
  status public.order_status,
  pickup_at timestamptz,
  payment_preference public.payment_preference,
  note text,
  total numeric,
  placed_at timestamptz,
  accepted_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason public.cancel_reason,
  cancel_note text,
  updated_at timestamptz,
  customer_id uuid,
  customer_name text,
  payment_status text,
  payment_method public.payment_method,
  lines jsonb,
  accepted_by_name text,
  completed_by_name text,
  cancelled_by_name text,
  cancelled_by_customer boolean,
  payments jsonb
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;

  return query
    select o.id, o.code, o.order_day, o.pickup_no, o.status, o.pickup_at, o.payment_preference, o.note,
           o.total, o.placed_at, o.accepted_at, o.ready_at, o.completed_at, o.cancelled_at,
           o.cancel_reason, o.cancel_note, o.updated_at, c.id, c.full_name, ps.status, ps.method,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', i.id, 'dish_id', i.menu_item_id, 'name', i.item_name, 'unit_price', i.unit_price,
                      'quantity', i.quantity, 'line_total', i.line_total, 'note', i.note)
                    order by i.item_name, i.id)
             from public.order_items i
             where i.order_id = o.id
           ), '[]'::jsonb),
           pa.full_name, pc.full_name, px.full_name,
           o.cancelled_by is not null and o.cancelled_by = c.user_id,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', p.id, 'kind', p.kind, 'method', p.method, 'reference_no', p.reference_no,
                      'amount', p.amount, 'cash_received', p.cash_received, 'change_due', p.change_due,
                      'recorded_by_name', pr.full_name, 'recorded_at', p.recorded_at, 'note', p.note,
                      'voided_at', p.voided_at, 'void_reason', p.void_reason,
                      'can_void', public.can_void_payment(p.recorded_by, p.recorded_at, p.voided_at))
                    order by p.recorded_at, p.id)
             from public.payments p
             left join public.profiles pr on pr.id = p.recorded_by
             where p.order_id = o.id
           ), '[]'::jsonb)
    from public.orders o
    join public.customers c on c.id = o.customer_id
    left join lateral public.order_payment_status(o.id) ps on true
    left join public.profiles pa on pa.id = o.accepted_by
    left join public.profiles pc on pc.id = o.completed_by
    left join public.profiles px on px.id = o.cancelled_by
    where o.code = upper(btrim(coalesce(p_code, '')));
end
$$;

-- The staff customer page now says when a record was anonymized -------------------------------------

drop function public.staff_customer_detail(uuid);

create function public.staff_customer_detail(p_customer_id uuid)
returns table (
  id uuid,
  full_name text,
  email text,
  mobile text,
  customer_type public.customer_type,
  student_no text,
  has_account boolean,
  account_role public.app_role,
  account_active boolean,
  privacy_consent_at timestamptz,
  privacy_notice_version text,
  is_demo boolean,
  created_at timestamptz,
  note text,
  note_updated_at timestamptz,
  anonymized_at timestamptz
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  return query
    select c.id, c.full_name, c.email, c.mobile, c.customer_type, c.student_no,
           c.user_id is not null, p.role, p.is_active,
           c.privacy_consent_at, c.privacy_notice_version, c.is_demo, c.created_at,
           n.note, n.updated_at, c.anonymized_at
    from public.customers c
    left join public.profiles p on p.id = c.user_id
    left join public.customer_notes n on n.customer_id = c.id
    where c.id = p_customer_id;
end
$$;

-- Admin: a deletion request (§5.1, §12) --------------------------------------------------------------

-- Anonymizes the customer: the name becomes "Deleted customer", the email,
-- mobile and student number are cleared, anonymized_at is stamped, the staff
-- note is removed, the linked sign-in profile is deactivated (and renamed),
-- and a credit account is suspended. Orders, payments, amounts and dates stay
-- for the canteen's records. Refused while an order is in progress or the
-- credit balance isn't zero, and for staff and admin accounts (change the role
-- first). Removing the sign-in itself (auth.users) needs the secret key: the
-- admin deletes the user in the Supabase dashboard afterwards (D-15).
create function public.admin_anonymize_customer(p_customer_id uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers%rowtype;
  v_role public.app_role;
  v_balance numeric;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  select * into v_customer from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_customer.anonymized_at is not null then
    raise exception 'ALREADY_ANONYMIZED';
  end if;
  select p.role into v_role from public.profiles p where p.id = v_customer.user_id;
  if v_role in ('staff', 'admin') then
    raise exception 'CUSTOMER_IS_STAFF' using hint = 'Make the account a customer first (Users).';
  end if;
  if exists (select 1 from public.orders o
             where o.customer_id = p_customer_id and o.status in ('pending', 'processing', 'ready')) then
    raise exception 'CUSTOMER_HAS_ORDERS';
  end if;
  perform 1 from public.credit_accounts where customer_id = p_customer_id for update;
  select f.balance into v_balance from public.credit_figures(p_customer_id) f;
  if v_balance <> 0 then
    raise exception 'CREDIT_BALANCE_NOT_ZERO:%', to_char(v_balance, 'FM9999990.00');
  end if;

  update public.customers
     set full_name = 'Deleted customer', email = null, mobile = null, student_no = null,
         anonymized_at = now()
   where id = p_customer_id;
  delete from public.customer_notes where customer_id = p_customer_id;
  update public.credit_accounts set status = 'suspended', updated_by = auth.uid()
   where customer_id = p_customer_id;
  if v_customer.user_id is not null then
    update public.profiles set is_active = false, full_name = 'Deleted customer' where id = v_customer.user_id;
  end if;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'customer.anonymize', 'customer', p_customer_id::text,
          jsonb_build_object('had_sign_in', v_customer.user_id is not null));
end
$$;

-- Function privileges ---------------------------------------------------------------------------------
-- Postgres lets PUBLIC execute new functions and Supabase's default privileges
-- grant them to the API roles, so state each one explicitly.

-- Signed-in users only; each checks the caller inside.
revoke execute on function
  public.credit_summary(uuid, uuid),
  public.credit_history(uuid, integer),
  public.charge_order_to_credit(uuid, text),
  public.record_credit_payment(uuid, numeric, public.payment_method, text, numeric, text),
  public.admin_set_credit_account(uuid, numeric, text),
  public.admin_credit_adjustment(uuid, numeric, text),
  public.void_payment(uuid, text),
  public.can_void_payment(uuid, timestamptz, timestamptz),
  public.staff_payment_entries(date),
  public.staff_payment_totals(date),
  public.staff_customer_detail(uuid),
  public.admin_anonymize_customer(uuid)
  from public, anon;
grant execute on function
  public.credit_summary(uuid, uuid),
  public.credit_history(uuid, integer),
  public.charge_order_to_credit(uuid, text),
  public.record_credit_payment(uuid, numeric, public.payment_method, text, numeric, text),
  public.admin_set_credit_account(uuid, numeric, text),
  public.admin_credit_adjustment(uuid, numeric, text),
  public.void_payment(uuid, text),
  public.can_void_payment(uuid, timestamptz, timestamptz),
  public.staff_payment_entries(date),
  public.staff_payment_totals(date),
  public.staff_customer_detail(uuid),
  public.admin_anonymize_customer(uuid)
  to authenticated;

-- Internal: helpers and trigger functions are never called through the API.
revoke execute on function
  public.credit_figures(uuid, uuid),
  public.credit_available(numeric, text, numeric, numeric),
  public.peso_text(numeric),
  public.payments_notify(),
  public.credit_accounts_guard()
  from public, anon, authenticated;
