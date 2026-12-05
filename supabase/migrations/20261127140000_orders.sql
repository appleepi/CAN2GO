-- =============================================================================
-- Phase 3: ordering and order tracking (FR-02, FR-03, US-02, US-03, NFR-03,
-- BR-1, BR-6; plan §5.3, §5.4, §5.6, §8.1, §8.2, §9, §12)
--
--   daily_counters  one row per canteen day: the last pickup number given out
--   orders          one row per order: code, pickup number, status, total, ...
--   order_items     the dishes of an order, with the name and price COPIED
--                   from the menu when the order was placed
--   notifications   the customer's messages ("Order #047 placed", ...), written
--                   by the trigger on orders only
--
-- The order engine (§8.1): orders are written ONLY by
--   place_order(lines, pickup_at, payment_preference, note, client_request_id)
--   cancel_my_order(code)
-- (and, from Phase 4, the staff status RPCs). Both are SECURITY DEFINER with an
-- empty search_path. The customer, the prices, the total, availability and the
-- limits are decided here, never by the browser.
--
-- Access rules (§9 rules 1, 4, 6):
--   * Anonymous visitors read none of these tables.
--   * A customer reads only their own orders, order lines and notifications.
--     They can't insert, update or delete orders or lines directly (no
--     privileges, and a guard trigger refuses API roles anyway). They may only
--     set notifications.read_at on their own notifications.
--   * Active staff and admins read every order, line and daily counter (for the
--     board in Phase 4). They read no one's notifications.
--   * Order status and money columns can't be changed by a direct UPDATE, and
--     the status may only move along the §8.2 machine, whoever does it.
--
-- Errors are raised with stable keys as the message (lib/orders/errors.ts maps
-- them; some carry a detail after a colon):
--   NOT_SIGNED_IN, NOT_A_CUSTOMER, PROTECTED_COLUMN                  (42501)
--   ORDERING_CLOSED, ORDERING_PAUSED, TOO_MANY_ACTIVE_ORDERS:<max>,
--   DISH_UNAVAILABLE:<dish id>, NOT_ENOUGH_SERVINGS:<dish id>:<left>,
--   ORDER_NOT_CANCELLABLE, INVALID_STATUS_CHANGE                     (P0001)
--   EMPTY_ORDER, TOO_MANY_LINES:<max>, INVALID_QUANTITY:<max>,
--   INVALID_LINE, DUPLICATE_DISH:<dish id>, LINE_NOTE_TOO_LONG,
--   ORDER_NOTE_TOO_LONG, INVALID_PICKUP_TIME, INVALID_REQUEST,
--   CREDIT_NOT_AVAILABLE                                             (22023)
--   ORDER_NOT_FOUND                                                  (P0002)
--
-- Runs unchanged on Supabase and on the local test cluster (with the shim).
-- The Realtime publication is changed in the next migration.
-- =============================================================================

-- Who is ordering --------------------------------------------------------------------

-- The signed-in user's customer record, or null (signed out, no record,
-- deactivated account, anonymized record). SECURITY DEFINER so the RLS policies
-- below can call it without tripping the customers policies.
create function public.current_customer_id() returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.customers c
  join public.profiles p on p.id = c.user_id
  where c.user_id = auth.uid()
    and p.is_active
    and c.anonymized_at is null
$$;

-- Shared guard: API roles never write the order tables directly ------------------------

create function public.order_tables_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'PROTECTED_COLUMN' using errcode = '42501',
      hint = 'Orders change only through place_order, cancel_my_order and the staff status functions.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

-- daily_counters ------------------------------------------------------------------------

create table public.daily_counters (
  day date primary key,
  last_pickup_no integer not null check (last_pickup_no >= 1),
  updated_at timestamptz not null default now()
);

comment on table public.daily_counters is
  'The last pickup number given out on each canteen day (§8.1 step 9). Numbers restart every day.';

alter table public.daily_counters enable row level security;

create policy daily_counters_staff_select on public.daily_counters
  for select to authenticated
  using ((select public.is_staff()));

revoke all on table public.daily_counters from anon, authenticated;
grant select on table public.daily_counters to authenticated;

create trigger daily_counters_guard
  before insert or update or delete on public.daily_counters
  for each row execute function public.order_tables_guard();

-- orders --------------------------------------------------------------------------------

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  -- C2G- + 6 characters without look-alikes (no 0/O, 1/I/L), e.g. C2G-7KQ2MD
  code text not null unique check (code ~ '^C2G-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$'),
  -- the canteen day (Asia/Manila) and the pickup number on that day (#047)
  order_day date not null,
  pickup_no integer not null check (pickup_no >= 1),
  customer_id uuid not null references public.customers (id) on delete restrict,
  status public.order_status not null default 'pending',
  -- null = as soon as possible
  pickup_at timestamptz,
  payment_preference public.payment_preference not null default 'counter',
  note text check (char_length(note) between 1 and 200),
  -- Σ order_items.line_total, computed in place_order
  total numeric(10, 2) not null check (total > 0),
  -- made once per checkout attempt by the browser; a retry with the same ID
  -- returns the same order (§8.1 step 2)
  client_request_id uuid not null,
  placed_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  ready_at timestamptz,
  completed_at timestamptz,
  completed_by uuid references public.profiles (id) on delete set null,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancel_reason public.cancel_reason,
  cancel_note text check (char_length(cancel_note) between 1 and 200),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- every step has its time (§8.2: they feed the wait-time report)
  constraint orders_accepted_time check (status in ('pending', 'cancelled') or accepted_at is not null),
  constraint orders_ready_time check (status not in ('ready', 'completed') or ready_at is not null),
  constraint orders_completed_time check ((status = 'completed') = (completed_at is not null)),
  constraint orders_cancelled_time check ((status = 'cancelled') = (cancelled_at is not null)),
  constraint orders_cancel_reason check ((status = 'cancelled') = (cancel_reason is not null)),
  constraint orders_other_needs_note check (cancel_reason is distinct from 'other' or cancel_note is not null)
);

comment on table public.orders is
  'SRS "Order" (§9). Written only by place_order, cancel_my_order and the staff status functions. Status and money columns never change by a direct UPDATE.';

-- §8.1: the final guards for idempotency and pickup numbers
create unique index orders_request_uq on public.orders (customer_id, client_request_id);
create unique index orders_pickup_no_uq on public.orders (order_day, pickup_no);
-- "orders in progress" per customer, and the board / day lists
create index orders_customer_status_idx on public.orders (customer_id, status);
create index orders_day_status_idx on public.orders (order_day, status);
create index orders_customer_placed_idx on public.orders (customer_id, placed_at desc);

alter table public.orders enable row level security;

create policy orders_select_own_or_staff on public.orders
  for select to authenticated
  using (customer_id = (select public.current_customer_id()) or (select public.is_staff()));

revoke all on table public.orders from anon, authenticated;
grant select on table public.orders to authenticated;

-- The status machine (§8.2) and the columns that never change, for EVERY path
-- (RPCs, the secret key, the SQL editor). API roles are refused outright.
create function public.orders_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'PROTECTED_COLUMN' using errcode = '42501',
      hint = 'Orders change only through place_order, cancel_my_order and the staff status functions.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if tg_op = 'INSERT' then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.code is distinct from old.code
     or new.order_day is distinct from old.order_day
     or new.pickup_no is distinct from old.pickup_no
     or new.customer_id is distinct from old.customer_id
     or new.total is distinct from old.total
     or new.client_request_id is distinct from old.client_request_id
     or new.placed_at is distinct from old.placed_at
     or new.payment_preference is distinct from old.payment_preference
     or new.is_demo is distinct from old.is_demo
     or new.created_at is distinct from old.created_at then
    raise exception 'PROTECTED_COLUMN' using errcode = '42501',
      hint = 'An order''s code, number, customer, total and request ID never change.';
  end if;

  if new.status is distinct from old.status and not (
       (old.status = 'pending' and new.status in ('processing', 'cancelled'))
    or (old.status = 'processing' and new.status in ('ready', 'cancelled'))
    or (old.status = 'ready' and new.status in ('completed', 'cancelled'))
  ) then
    raise exception 'INVALID_STATUS_CHANGE' using
      detail = format('%s -> %s', old.status, new.status),
      hint = 'pending -> processing -> ready -> completed; cancelled from any of the first three. completed and cancelled are final.';
  end if;

  new.updated_at := now();
  return new;
end
$$;

create trigger orders_guard
  before insert or update or delete on public.orders
  for each row execute function public.orders_guard();

-- order_items ---------------------------------------------------------------------------

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  menu_item_id uuid not null references public.menu_items (id) on delete restrict,
  -- copied from the menu when the order was placed: later price or name
  -- changes never touch placed orders (§5.2)
  item_name text not null check (char_length(item_name) between 1 and 60),
  unit_price numeric(10, 2) not null check (unit_price > 0),
  quantity integer not null check (quantity between 1 and 50),
  line_total numeric(10, 2) generated always as (unit_price * quantity) stored,
  note text check (char_length(note) between 1 and 100),
  created_at timestamptz not null default now()
);

comment on table public.order_items is
  'SRS order lines (§9). Name and price copied at order time. Written only by place_order.';

-- one line per dish (place_order refuses duplicates: DUPLICATE_DISH)
create unique index order_items_dish_uq on public.order_items (order_id, menu_item_id);
create index order_items_menu_item_idx on public.order_items (menu_item_id);

alter table public.order_items enable row level security;

create policy order_items_select_own_or_staff on public.order_items
  for select to authenticated
  using (
    (select public.is_staff())
    or exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and o.customer_id = (select public.current_customer_id())
    )
  );

revoke all on table public.order_items from anon, authenticated;
grant select on table public.order_items to authenticated;

create trigger order_items_guard
  before insert or update or delete on public.order_items
  for each row execute function public.order_tables_guard();

-- notifications ---------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  -- the customer's sign-in account (customers without one get no notifications)
  user_id uuid not null references auth.users (id) on delete cascade,
  order_id uuid references public.orders (id) on delete cascade,
  kind text not null check (kind in (
    'order_placed', 'order_preparing', 'order_ready', 'order_picked_up', 'order_cancelled',
    'credit_charged', 'credit_payment'
  )),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 300),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.notifications is
  'SRS "Notification" (§5.6, §9). Written by triggers only. The customer reads their own and may only set read_at.';

create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_order_idx on public.notifications (order_id);

alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Column privileges: the customer may only mark their notifications read.
revoke all on table public.notifications from anon, authenticated;
grant select on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;

-- Backstop for the column grant: API roles change read_at and nothing else,
-- and can't insert or delete. Triggers (as the function owner) and the secret
-- key pass.
create function public.notifications_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op <> 'UPDATE'
       or new.id is distinct from old.id
       or new.user_id is distinct from old.user_id
       or new.order_id is distinct from old.order_id
       or new.kind is distinct from old.kind
       or new.title is distinct from old.title
       or new.body is distinct from old.body
       or new.created_at is distinct from old.created_at then
      raise exception 'PROTECTED_COLUMN' using errcode = '42501',
        hint = 'Notifications are written by the database; customers may only mark them read.';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

create trigger notifications_guard
  before insert or update or delete on public.notifications
  for each row execute function public.notifications_guard();

-- The words of an order event (§5.6) -------------------------------------------------------

-- The cancel reason as the customer reads it ("Reason: Sold out."). Mirrors
-- CANCEL_REASON_LABEL in lib/orders/status.ts. "Other" shows the staff note.
create function public.cancel_reason_text(p_reason public.cancel_reason, p_note text) returns text
language sql
immutable
set search_path = ''
as $$
  select case p_reason
    when 'customer_request' then 'Customer asked'
    when 'sold_out' then 'Sold out'
    when 'not_picked_up' then 'Not picked up'
    when 'canteen_closing' then 'Canteen closing'
    when 'other' then coalesce(nullif(btrim(p_note), ''), 'Other')
  end
$$;

-- ONE trigger writes the customer's notification and the activity log for the
-- insert and for every status change (§5.6, §8.2), so no code path can forget
-- one. Phase 4's staff functions only change the status. Customers without a
-- sign-in account (user_id null, e.g. demo customers) get no notification.
-- The texts hold the pickup number, the status and the reason only, never
-- another customer's details. The log keeps IDs, not personal data.
create function public.orders_notify() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_no text := lpad(new.pickup_no::text, 3, '0');
  v_kind text;
  v_title text;
  v_body text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_kind := 'order_placed';
    v_title := format('Order #%s placed', v_no);
    v_body := 'We''ll tell you when it''s ready.';
  else
    case new.status
      when 'processing' then
        v_kind := 'order_preparing';
        v_title := format('Preparing #%s', v_no);
        v_body := 'The kitchen has started your order.';
      when 'ready' then
        v_kind := 'order_ready';
        v_title := format('#%s is ready', v_no);
        v_body := format('Show #%s at the pickup counter.', v_no);
      when 'completed' then
        v_kind := 'order_picked_up';
        v_title := 'Picked up';
        v_body := 'Thanks for ordering with CAN2GO.';
      when 'cancelled' then
        v_kind := 'order_cancelled';
        v_title := format('#%s was cancelled', v_no);
        v_body := format('Reason: %s.', public.cancel_reason_text(new.cancel_reason, new.cancel_note));
      else
        v_kind := null;
    end case;
  end if;

  select c.user_id into v_user from public.customers c where c.id = new.customer_id;
  if v_kind is not null and v_user is not null then
    insert into public.notifications (user_id, order_id, kind, title, body)
    values (v_user, new.id, v_kind, v_title, left(v_body, 300));
  end if;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (
    auth.uid(),
    case when tg_op = 'INSERT' then 'order.place' else 'order.status' end,
    'order',
    new.id::text,
    case when tg_op = 'INSERT'
      then jsonb_build_object('code', new.code, 'pickup_no', new.pickup_no, 'status', new.status, 'total', new.total)
      else jsonb_strip_nulls(jsonb_build_object('code', new.code, 'from', old.status, 'to', new.status,
                                                'reason', new.cancel_reason))
    end
  );
  return new;
end
$$;

create trigger orders_notify
  after insert or update of status on public.orders
  for each row execute function public.orders_notify();

-- Order codes ---------------------------------------------------------------------------------

-- 'C2G-' + 6 random characters from 31 that can't be mistaken for each other
-- (no 0/O, no 1/I/L). Uniqueness is checked by the caller (and the unique index).
create function public.new_order_code() returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_bytes bytea := extensions.gen_random_bytes(6);
  v_code text := 'C2G-';
begin
  for i in 0..5 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 31) + 1, 1);
  end loop;
  return v_code;
end
$$;

-- Placing an order (§8.1) -------------------------------------------------------------------------

-- p_lines: a JSON array of {"dish_id": "<uuid>", "quantity": 2, "note": "no onions"}.
-- Only those three keys are read: anything else (a price, a name, a total) is
-- ignored. p_pickup_at null = as soon as possible. Returns the order. Calling
-- it again with the same p_client_request_id returns the same order unchanged.
create function public.place_order(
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

  if p_payment_preference = 'credit' then
    -- Charging to a credit account arrives in Phase 5 (§8.1 step 7).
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

  -- 7. (Phase 5) the credit check goes here.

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

-- Cancelling one's own order (§5.4, §8.2) -----------------------------------------------------------

-- The customer cancels their own order while it is Placed (pending). Counted
-- servings go back to the menu. Reason: customer_request. The trigger writes
-- the notification and the activity log. Someone else's code answers
-- ORDER_NOT_FOUND, so codes can't be probed. (Phase 4 adds: refused while the
-- order has a settlement entry.)
create function public.cancel_my_order(p_code text) returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer uuid;
  v_order public.orders%rowtype;
begin
  if auth.uid() is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
  v_customer := public.current_customer_id();
  if v_customer is null then
    raise exception 'NOT_A_CUSTOMER' using errcode = '42501';
  end if;

  select * into v_order from public.orders
   where code = upper(btrim(coalesce(p_code, ''))) and customer_id = v_customer
   for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status <> 'pending' then
    raise exception 'ORDER_NOT_CANCELLABLE';
  end if;

  -- Servings back, dishes locked in id order (as place_order does).
  perform 1 from public.menu_items m
   where m.id in (select i.menu_item_id from public.order_items i where i.order_id = v_order.id)
   order by m.id
   for update;
  update public.menu_items m
     set servings_left = least(9999, m.servings_left + i.quantity)
    from public.order_items i
   where i.order_id = v_order.id and i.menu_item_id = m.id and m.servings_left is not null;

  update public.orders
     set status = 'cancelled', cancelled_at = public.canteen_now(), cancelled_by = auth.uid(),
         cancel_reason = 'customer_request'
   where id = v_order.id
  returning * into v_order;

  return v_order;
end
$$;

-- The customer's own orders, for /orders, /orders/[code] and the pinned ticket --------------------------

-- Runs as the caller (RLS applies too) and returns ONLY the caller's orders,
-- even for staff (the order page is the customer's). p_code picks one order;
-- p_active_only = the ones in progress. Lines come along as JSON.
create function public.my_orders(p_code text default null, p_active_only boolean default false)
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
  lines jsonb
)
language sql
stable
set search_path = ''
as $$
  select o.id, o.code, o.order_day, o.pickup_no, o.status, o.pickup_at, o.payment_preference, o.note,
         o.total, o.placed_at, o.accepted_at, o.ready_at, o.completed_at, o.cancelled_at,
         o.cancel_reason, o.cancel_note, o.updated_at,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', i.id, 'dish_id', i.menu_item_id, 'name', i.item_name, 'unit_price', i.unit_price,
                    'quantity', i.quantity, 'line_total', i.line_total, 'note', i.note)
                  order by i.item_name, i.id)
           from public.order_items i
           where i.order_id = o.id
         ), '[]'::jsonb)
  from public.orders o
  where o.customer_id = public.current_customer_id()
    and (p_code is null or o.code = upper(btrim(p_code)))
    and (not p_active_only or o.status in ('pending', 'processing', 'ready'))
  order by o.placed_at desc, o.id
  limit 100
$$;

-- Function privileges ------------------------------------------------------------------------------------
-- Postgres lets PUBLIC execute new functions and Supabase's default privileges
-- grant them to the API roles, so state each one explicitly.

-- Used by the RLS policies (for every role) and the customer's own reads.
grant execute on function public.current_customer_id() to anon, authenticated;
grant execute on function public.cancel_reason_text(public.cancel_reason, text) to anon, authenticated;

-- The order RPCs: signed-in users only; each checks the caller inside.
revoke execute on function
  public.place_order(jsonb, timestamptz, public.payment_preference, text, uuid),
  public.cancel_my_order(text),
  public.my_orders(text, boolean)
  from public, anon;
grant execute on function
  public.place_order(jsonb, timestamptz, public.payment_preference, text, uuid),
  public.cancel_my_order(text),
  public.my_orders(text, boolean)
  to authenticated;

-- Internal: code generation and the trigger functions are never called through the API.
revoke execute on function
  public.new_order_code(),
  public.order_tables_guard(),
  public.orders_guard(),
  public.notifications_guard(),
  public.orders_notify()
  from public, anon, authenticated;
