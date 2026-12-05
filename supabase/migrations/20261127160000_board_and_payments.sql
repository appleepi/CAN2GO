-- =============================================================================
-- Phase 4: order board, order payments and notifications (FR-04, US-04,
-- FR-03 + BR-6, FR-05 partial, BR-2, BR-3; plan §5.5, §5.6, §5.7, §8.2,
-- §8.3, §9, §12)
--
--   payments   the money ledger (SRS "Payment"): every kind is defined here;
--              this phase writes order payments only (credit arrives in
--              Phase 5). APPEND-ONLY: a trigger refuses every UPDATE and
--              DELETE (see "The void hook" below for Phase 5).
--
-- The staff status functions (§8.2). Each takes the status the staff member
-- SAW; if the order has moved meanwhile it is refused (STALE_STATUS), so two
-- people tapping at once can't skip a step. The orders_guard trigger from
-- Phase 3 stays the final guard for the machine, and the orders_notify
-- trigger writes the customer's notification and the activity log for every
-- change, so nothing here writes notifications.
--
--   staff_set_order_status(order, expected, new)   Start preparing, Mark ready, Hand over
--   staff_cancel_order(order, expected, reason, note)
--   record_order_payment(order, method, amount, reference, cash_received, note)
--   staff_hand_over(order, expected, payment fields or nulls)
--                       records the payment (when given) and completes the
--                       order in ONE transaction: if completing fails, the
--                       payment is undone too.
--
-- "Hand over only when settled" is enforced here: an order is settled when it
-- has exactly one non-voided order_payment or credit_charge (the unique index
-- one_settlement_per_order). ANY cancellation (staff or the customer's own
-- cancel_my_order, replaced below) is refused while the order is settled.
--
-- Reads: order_payment_status(order) (unpaid | paid + method | charged),
-- my_orders (now with the payment status), staff_orders (board and search),
-- staff_order_detail (the order page for staff). And
-- mark_all_notifications_read() for /notifications.
--
-- Errors are raised with stable keys as the message (lib/orders/errors.ts):
--   STAFF_ONLY, PAYMENTS_APPEND_ONLY, PROTECTED_COLUMN                 (42501)
--   STALE_STATUS:<current status>, INVALID_STATUS_CHANGE, NOT_SETTLED,
--   ORDER_SETTLED, ORDER_NOT_CANCELLABLE, ORDER_CANCELLED,
--   ALREADY_SETTLED, ORDER_NOT_PAYABLE                                  (P0001)
--   CANCEL_REASON_REQUIRED, CANCEL_NOTE_REQUIRED, CANCEL_NOTE_TOO_LONG,
--   INVALID_PAYMENT_METHOD, AMOUNT_NOT_TOTAL:<total>, REFERENCE_REQUIRED,
--   REFERENCE_TOO_LONG, CASH_RECEIVED_REQUIRED, CASH_RECEIVED_TOO_LOW,
--   INVALID_CASH_RECEIVED, PAYMENT_NOTE_TOO_LONG                        (22023)
--   ORDER_NOT_FOUND                                                     (P0002)
--
-- Runs unchanged on Supabase and on the local test cluster (with the shim).
-- payments is NOT in the Realtime publication: recording a payment touches
-- the order's updated_at, so the boards (subscribed to orders) hear about it.
-- =============================================================================

-- payments ---------------------------------------------------------------------------------

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  -- the order it settles (order_payment, credit_charge); null for credit
  -- payments and adjustments, which are about the customer's account
  order_id uuid references public.orders (id) on delete restrict,
  customer_id uuid not null references public.customers (id) on delete restrict,
  kind public.payment_kind not null,
  method public.payment_method not null,
  -- the GCash / Maya / bank / other transaction number (required unless cash)
  reference_no text check (char_length(reference_no) between 1 and 60),
  amount numeric(10, 2) not null,
  -- cash only: what the customer handed over; the change is computed here
  cash_received numeric(10, 2),
  change_due numeric(10, 2) generated always as (cash_received - amount) stored,
  -- a profile id. No foreign key on purpose (as activity_log, D-24): rows are
  -- never updated, so an "on delete set null" would block removing an account.
  recorded_by uuid,
  recorded_at timestamptz not null default now(),
  note text check (char_length(note) between 1 and 200),
  -- Phase 5: void_payment() fills these in once (see the void hook below)
  voided_at timestamptz,
  voided_by uuid,
  void_reason text check (char_length(void_reason) between 1 and 200),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  -- each kind has its methods (D-12): money methods for money received,
  -- "credit" for a charge to the account, "adjustment" for an admin adjustment
  constraint payments_method_fits_kind check (
       (kind in ('order_payment', 'credit_payment') and method in ('cash', 'gcash', 'maya', 'bank', 'other'))
    or (kind = 'credit_charge' and method = 'credit')
    or (kind = 'credit_adjustment' and method = 'adjustment')
  ),
  -- adjustments may be minus (a write-off) but never zero; everything else is > 0
  constraint payments_amount_sign check (
    case when kind = 'credit_adjustment' then amount <> 0 else amount > 0 end
  ),
  constraint payments_reference_unless_cash check (method in ('cash', 'credit', 'adjustment') or reference_no is not null),
  constraint payments_cash_received check (cash_received is null or (method = 'cash' and cash_received >= amount)),
  constraint payments_order_kinds check ((kind in ('order_payment', 'credit_charge')) = (order_id is not null)),
  constraint payments_adjustment_note check (kind <> 'credit_adjustment' or note is not null),
  constraint payments_void_fields check ((voided_at is null) = (void_reason is null))
);

comment on table public.payments is
  'SRS "Payment" (§5.7, §9). Append-only ledger: written only by the payment functions; updates and deletes are refused (voids arrive in Phase 5).';

-- §8.1: at most ONE non-voided settlement per order
create unique index one_settlement_per_order on public.payments (order_id)
  where kind in ('order_payment', 'credit_charge') and voided_at is null;
create index payments_customer_idx on public.payments (customer_id, recorded_at desc);
create index payments_recorded_at_idx on public.payments (recorded_at);

alter table public.payments enable row level security;

-- Customers read their own entries; active staff and admins read all of them.
create policy payments_select_own_or_staff on public.payments
  for select to authenticated
  using (customer_id = (select public.current_customer_id()) or (select public.is_staff()));

-- No direct insert, update or delete for the API roles.
revoke all on table public.payments from anon, authenticated;
grant select on table public.payments to authenticated;

-- The append-only guard, for EVERY path (the API roles, the secret key, the
-- SQL editor):
--   * API roles can't insert, update or delete at all (backstop for the grants).
--   * DELETE is refused for everyone.
--   * UPDATE is refused for everyone, except the void hook.
--
-- The void hook (for Phase 5): void_payment(id, reason) will run
--   perform set_config('can2go.voiding_payment', <payment id>, true);
-- (transaction-local) and then update that ONE row. The guard lets that
-- update through only if the flag names this row, the row isn't voided yet,
-- the void fields (voided_at, voided_by, void_reason) are being filled in and
-- nothing else changes. Nothing sets the flag in Phase 4, so every update is
-- refused. The API roles are refused before the flag is even looked at.
create function public.payments_guard() returns trigger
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

create trigger payments_guard
  before insert or update or delete on public.payments
  for each row execute function public.payments_guard();

-- Payment status (§8.3) -----------------------------------------------------------------------

-- Settled = one non-voided order_payment or credit_charge (§5.7). Internal:
-- called by the SECURITY DEFINER functions below.
create function public.order_is_settled(p_order_id uuid) returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.payments p
    where p.order_id = p_order_id
      and p.kind in ('order_payment', 'credit_charge')
      and p.voided_at is null
  )
$$;

-- unpaid | paid (with the method) | charged (Phase 5), as §8.3 defines it.
-- Runs as the caller, so RLS applies: a customer asking about someone else's
-- order learns nothing (it reads "unpaid").
create function public.order_payment_status(p_order_id uuid)
returns table (status text, method public.payment_method)
language sql
stable
set search_path = ''
as $$
  select coalesce(case p.kind when 'order_payment' then 'paid' when 'credit_charge' then 'charged' end, 'unpaid'),
         p.method
  from (select 1) as one
  left join lateral (
    select x.kind, x.method
    from public.payments x
    where x.order_id = p_order_id
      and x.kind in ('order_payment', 'credit_charge')
      and x.voided_at is null
    order by x.recorded_at desc
    limit 1
  ) p on true
$$;

-- Counted servings go back to the menu (a cancelled Placed order, §5.5).
-- Dishes are locked in id order, as place_order does. Internal.
create function public.return_order_servings(p_order_id uuid) returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.menu_items m
   where m.id in (select i.menu_item_id from public.order_items i where i.order_id = p_order_id)
   order by m.id
   for update;
  update public.menu_items m
     set servings_left = least(9999, m.servings_left + i.quantity)
    from public.order_items i
   where i.order_id = p_order_id and i.menu_item_id = m.id and m.servings_left is not null;
end
$$;

-- Staff: move an order one step (§8.2) --------------------------------------------------------------

-- pending -> processing (Start preparing), processing -> ready (Mark ready),
-- ready -> completed (Hand over; the order must be settled). Active staff and
-- admins only. p_expected is the status the staff member saw. Cancelling has
-- its own function (it needs a reason).
create function public.staff_set_order_status(
  p_order_id uuid,
  p_expected public.order_status,
  p_new public.order_status
) returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_now timestamptz := public.canteen_now();
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if p_expected is null or p_new is null or not (
       (p_expected = 'pending' and p_new = 'processing')
    or (p_expected = 'processing' and p_new = 'ready')
    or (p_expected = 'ready' and p_new = 'completed')
  ) then
    raise exception 'INVALID_STATUS_CHANGE' using
      detail = format('%s -> %s', p_expected, p_new),
      hint = 'One step at a time: pending -> processing -> ready -> completed. Cancel with staff_cancel_order.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status <> p_expected then
    raise exception 'STALE_STATUS:%', v_order.status using hint = 'Someone else changed this order. Reload it.';
  end if;
  if p_new = 'completed' and not public.order_is_settled(v_order.id) then
    raise exception 'NOT_SETTLED' using hint = 'Hand over requires a settled order: record the payment first.';
  end if;

  -- The orders_notify trigger writes the notification and the activity log.
  update public.orders
     set status = p_new,
         accepted_at = case when p_new = 'processing' then v_now else accepted_at end,
         accepted_by = case when p_new = 'processing' then auth.uid() else accepted_by end,
         ready_at = case when p_new = 'ready' then v_now else ready_at end,
         completed_at = case when p_new = 'completed' then v_now else completed_at end,
         completed_by = case when p_new = 'completed' then auth.uid() else completed_by end
   where id = v_order.id
  returning * into v_order;
  return v_order;
end
$$;

-- Staff: cancel an order with a reason (§5.5) -------------------------------------------------------

-- From Placed, Preparing or Ready. Reasons: customer_request ("Customer
-- asked"), sold_out, not_picked_up, canteen_closing, other (note required).
-- Counted servings go back only when the order was still Placed (the kitchen
-- hasn't used them yet). Refused while the order is settled (void first,
-- Phase 5).
create function public.staff_cancel_order(
  p_order_id uuid,
  p_expected public.order_status,
  p_reason public.cancel_reason,
  p_note text default null
) returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if p_reason is null then
    raise exception 'CANCEL_REASON_REQUIRED' using errcode = '22023';
  end if;
  if p_reason = 'other' and v_note is null then
    raise exception 'CANCEL_NOTE_REQUIRED' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'CANCEL_NOTE_TOO_LONG' using errcode = '22023';
  end if;
  if p_expected is null or p_expected not in ('pending', 'processing', 'ready') then
    raise exception 'ORDER_NOT_CANCELLABLE';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_order.status <> p_expected then
    raise exception 'STALE_STATUS:%', v_order.status using hint = 'Someone else changed this order. Reload it.';
  end if;
  if public.order_is_settled(v_order.id) then
    raise exception 'ORDER_SETTLED' using hint = 'The order is paid. Void the payment first, then cancel.';
  end if;

  if v_order.status = 'pending' then
    perform public.return_order_servings(v_order.id);
  end if;

  update public.orders
     set status = 'cancelled', cancelled_at = public.canteen_now(), cancelled_by = auth.uid(),
         cancel_reason = p_reason, cancel_note = v_note
   where id = v_order.id
  returning * into v_order;
  return v_order;
end
$$;

-- The customer's own cancel, now also refused while the order is settled ------------------------

-- As in Phase 3 (own order, only while Placed, servings back), plus §8.2:
-- an order paid in advance at the counter can't be cancelled online.
create or replace function public.cancel_my_order(p_code text) returns public.orders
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
  if public.order_is_settled(v_order.id) then
    raise exception 'ORDER_SETTLED';
  end if;

  perform public.return_order_servings(v_order.id);

  update public.orders
     set status = 'cancelled', cancelled_at = public.canteen_now(), cancelled_by = auth.uid(),
         cancel_reason = 'customer_request'
   where id = v_order.id
  returning * into v_order;

  return v_order;
end
$$;

-- Staff: record an order payment (§5.7) ---------------------------------------------------------------

-- Money received for an order: cash (with the cash received, for the change)
-- or GCash / Maya / bank / other (with the reference number). Allowed at any
-- status before pickup (e.g. paid in advance at the counter). The amount must
-- equal the order total computed in SQL. Returns the ledger entry (change_due
-- = cash_received - amount, for cash).
create function public.record_order_payment(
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
  if v_order.status = 'completed' then
    -- only orders picked up before payments existed (Phase 3 data)
    raise exception 'ORDER_NOT_PAYABLE';
  end if;

  if p_method is null or p_method not in ('cash', 'gcash', 'maya', 'bank', 'other') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023',
      hint = 'Order payments are cash, gcash, maya, bank or other. Charging to an account is Phase 5.';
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

  -- Touch the order (the guard sets updated_at), so boards and the customer's
  -- order page, subscribed to orders, hear about the payment. No status
  -- change, so no notification.
  update public.orders set updated_at = now() where id = v_order.id;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'payment.record', 'payment', v_payment.id::text,
          jsonb_build_object('order_id', v_order.id, 'code', v_order.code, 'kind', v_payment.kind,
                             'method', v_payment.method, 'amount', v_payment.amount));
  return v_payment;
end
$$;

-- Staff: Hand over, in one transaction ---------------------------------------------------------------------

-- Records the payment when p_method is given (an unpaid order), then
-- completes the order. Both happen, or neither: if completing is refused
-- (stale status, not Ready, ...) the payment is rolled back with it. With
-- p_method null the order must already be settled. Returns
-- {order_id, code, status, change_due} (change_due only for a cash payment
-- recorded here).
create function public.staff_hand_over(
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
  if p_method is not null then
    select * into v_payment
    from public.record_order_payment(p_order_id, p_method, p_amount, p_reference_no, p_cash_received, p_note);
  end if;
  select * into v_order from public.staff_set_order_status(p_order_id, p_expected, 'completed');
  return jsonb_build_object('order_id', v_order.id, 'code', v_order.code, 'status', v_order.status,
                            'change_due', v_payment.change_due);
end
$$;

-- The customer's own orders, now with the payment status ---------------------------------------------------

-- As in Phase 3 (runs as the caller; only the caller's orders, even for
-- staff), plus payment_status / payment_method from order_payment_status().
drop function public.my_orders(text, boolean);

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
  payment_status text,
  payment_method public.payment_method,
  lines jsonb
)
language sql
stable
set search_path = ''
as $$
  select o.id, o.code, o.order_day, o.pickup_no, o.status, o.pickup_at, o.payment_preference, o.note,
         o.total, o.placed_at, o.accepted_at, o.ready_at, o.completed_at, o.cancelled_at,
         o.cancel_reason, o.cancel_note, o.updated_at, ps.status, ps.method,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'id', i.id, 'dish_id', i.menu_item_id, 'name', i.item_name, 'unit_price', i.unit_price,
                    'quantity', i.quantity, 'line_total', i.line_total, 'note', i.note)
                  order by i.item_name, i.id)
           from public.order_items i
           where i.order_id = o.id
         ), '[]'::jsonb)
  from public.orders o
  left join lateral public.order_payment_status(o.id) ps on true
  where o.customer_id = public.current_customer_id()
    and (p_code is null or o.code = upper(btrim(p_code)))
    and (not p_active_only or o.status in ('pending', 'processing', 'ready'))
  order by o.placed_at desc, o.id
  limit 100
$$;

-- Staff reads: the board and the order search (§5.5) ---------------------------------------------------------

-- Orders for the board (p_day = today) and /staff/orders: one day (null =
-- every day), one status (null = all), and a search: a number ("47", "#047")
-- finds that pickup number; anything else is matched against the code and
-- the customer's name. Newest first. Active staff and admins only; runs as
-- the caller, so RLS applies too.
create function public.staff_orders(
  p_day date default null,
  p_status public.order_status default null,
  p_query text default null,
  p_limit integer default 200
)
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
  lines jsonb
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_query text := left(btrim(coalesce(p_query, '')), 60);
  v_number integer;
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if v_query ~ '^#?[0-9]{1,4}$' then
    v_number := ltrim(v_query, '#')::integer;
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
           ), '[]'::jsonb)
    from public.orders o
    join public.customers c on c.id = o.customer_id
    left join lateral public.order_payment_status(o.id) ps on true
    where (p_day is null or o.order_day = p_day)
      and (p_status is null or o.status = p_status)
      and (v_query = ''
           or (v_number is not null and o.pickup_no = v_number)
           or (v_number is null and (o.code ilike public.like_pattern(v_query)
                                     or c.full_name ilike public.like_pattern(v_query))))
    order by o.placed_at desc, o.id
    limit least(greatest(coalesce(p_limit, 200), 1), 500);
end
$$;

-- One order for /staff/orders/[code]: the order, the customer, the lines,
-- who did each step, and every ledger entry (voided ones too, for Phase 5).
-- No row = no such order. Active staff and admins only (runs as the caller).
create function public.staff_order_detail(p_code text)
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
                      'voided_at', p.voided_at, 'void_reason', p.void_reason)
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

-- Customer: Mark all as read (/notifications) ---------------------------------------------------------------

-- Sets read_at on the caller's unread notifications and nothing else. Runs as
-- the caller: the Phase 3 column grant (read_at only) and RLS (own rows only)
-- apply. Returns how many were marked.
create function public.mark_all_notifications_read() returns integer
language sql
volatile
set search_path = ''
as $$
  with marked as (
    update public.notifications
       set read_at = now()
     where user_id = auth.uid() and read_at is null
    returning 1
  )
  select count(*)::integer from marked
$$;

-- Function privileges -------------------------------------------------------------------------------------
-- Postgres lets PUBLIC execute new functions and Supabase's default privileges
-- grant them to the API roles, so state each one explicitly.

-- Signed-in users only; each checks the caller (or RLS does) inside.
revoke execute on function
  public.order_payment_status(uuid),
  public.staff_set_order_status(uuid, public.order_status, public.order_status),
  public.staff_cancel_order(uuid, public.order_status, public.cancel_reason, text),
  public.record_order_payment(uuid, public.payment_method, numeric, text, numeric, text),
  public.staff_hand_over(uuid, public.order_status, public.payment_method, numeric, text, numeric, text),
  public.my_orders(text, boolean),
  public.staff_orders(date, public.order_status, text, integer),
  public.staff_order_detail(text),
  public.mark_all_notifications_read()
  from public, anon;
grant execute on function
  public.order_payment_status(uuid),
  public.staff_set_order_status(uuid, public.order_status, public.order_status),
  public.staff_cancel_order(uuid, public.order_status, public.cancel_reason, text),
  public.record_order_payment(uuid, public.payment_method, numeric, text, numeric, text),
  public.staff_hand_over(uuid, public.order_status, public.payment_method, numeric, text, numeric, text),
  public.my_orders(text, boolean),
  public.staff_orders(date, public.order_status, text, integer),
  public.staff_order_detail(text),
  public.mark_all_notifications_read()
  to authenticated;

-- Internal: helpers and the trigger function are never called through the API.
revoke execute on function
  public.order_is_settled(uuid),
  public.return_order_servings(uuid),
  public.payments_guard()
  from public, anon, authenticated;
