-- =============================================================================
-- CAN2GO: fixes from the final independent review (D-99 to D-103)
--
-- 1. Available credit can't go above the limit (D-99). After a charge that was
--    already paid down is voided, the balance is negative (e.g. -₱100.00, the
--    refund case of D-73). The old formula, limit - balance - reserved, then
--    gave ₱600.00 available on a ₱500.00 limit. Now:
--      available = max(0, limit - max(balance, 0) - reserved)  (active account)
--    The balance itself is still shown as it is (negative). Every caller
--    (credit_summary, place_order, charge_order_to_credit, staff_hand_over,
--    report_credit) goes through credit_available(), so this one function is
--    the whole fix.
--
-- 2. A deleted (anonymized) or deactivated account can't write its details
--    back (D-100). own_account_status() says, for the signed-in user:
--      'active' | 'inactive' (profile switched off) | 'deleted' (anonymized)
--      | null (not signed in, no profile)
--    and the policies and functions below need 'active':
--      profiles_update_own, customers_update_own, notifications_update_own,
--      update_my_profile (ACCOUNT_DELETED / ACCOUNT_INACTIVE),
--      mark_all_notifications_read (same keys).
--    Ordering and cancelling were already refused: place_order and
--    cancel_my_order find the caller with current_customer_id(), which needs an
--    active profile and a customer row that isn't anonymized (NOT_A_CUSTOMER).
--
-- 3. customer_unpaid_orders(customer default me) (D-101): picked-up orders
--    whose settlement was voided and not collected again, for the credit
--    section of the staff customer page and /account, so that debt doesn't
--    vanish from view. Same access as credit_summary().
--
-- Errors (stable keys as the message; lib/errors.ts maps them):
--   ACCOUNT_DELETED, ACCOUNT_INACTIVE, NOT_SIGNED_IN, NOT_YOUR_ACCOUNT (42501)
--
-- Runs unchanged on Supabase and on the local test cluster (with the shim).
-- =============================================================================

-- 1. Available credit -----------------------------------------------------------------------

-- available = max(0, limit - max(balance, 0) - reserved), only for an active
-- account. A negative balance (a voided charge that was paid) adds nothing.
create or replace function public.credit_available(p_limit numeric, p_status text, p_balance numeric, p_reserved numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_status = 'active' then round(greatest(0, p_limit - greatest(p_balance, 0) - p_reserved), 2)
    else 0.00
  end
$$;

-- 2. Deleted and deactivated accounts -------------------------------------------------------------

-- The signed-in user's account state. SECURITY DEFINER so policies can call it
-- without depending on other tables' policies; it only ever answers for
-- auth.uid().
create function public.own_account_status() returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.customers c where c.user_id = p.id and c.anonymized_at is not null) then 'deleted'
    when p.is_active then 'active'
    else 'inactive'
  end
  from public.profiles p
  where p.id = auth.uid()
$$;

-- Own profile: only while the account is active and not deleted.
drop policy profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select public.own_account_status()) = 'active')
  with check (id = (select auth.uid()) and (select public.own_account_status()) = 'active');

-- Own customer row: current_customer_id() is null for a deactivated or
-- anonymized account, so neither can match.
drop policy customers_update_own on public.customers;
create policy customers_update_own on public.customers
  for update to authenticated
  using (id = (select public.current_customer_id()))
  with check (id = (select public.current_customer_id()));

-- Marking notifications read: active accounts only, like the rest.
drop policy notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.own_account_status()) = 'active')
  with check (user_id = (select auth.uid()) and (select public.own_account_status()) = 'active');

-- Refuses the caller unless the account is active (shared by the two RPCs below).
create function public.require_active_account() returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
  v_status := public.own_account_status();
  if v_status = 'deleted' then
    raise exception 'ACCOUNT_DELETED' using errcode = '42501';
  elsif v_status is distinct from 'active' then
    raise exception 'ACCOUNT_INACTIVE' using errcode = '42501';
  end if;
end
$$;

-- /account: name (on both rows), mobile and student number (students only).
-- Runs as the caller, so RLS and the column grants apply. Now refuses deleted
-- and deactivated accounts with their own keys (the policies would only make
-- the updates match no row).
create or replace function public.update_my_profile(p_full_name text, p_mobile text, p_student_no text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  perform public.require_active_account();
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'FULL_NAME_REQUIRED' using errcode = '22023';
  end if;

  update public.profiles set full_name = v_name where id = auth.uid();
  update public.customers
     set full_name = v_name,
         mobile = p_mobile,
         student_no = case when customer_type = 'student' then p_student_no end
   where user_id = auth.uid();
end
$$;

-- The bell's "mark all read". Runs as the customer (read_at grant + RLS).
create or replace function public.mark_all_notifications_read() returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.require_active_account();
  update public.notifications
     set read_at = now()
   where user_id = auth.uid() and read_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

-- 3. Unpaid picked-up orders ----------------------------------------------------------------------

-- Picked-up orders that aren't settled: the settlement was voided and nobody
-- collected again (D-69). Newest first, at most 50. Staff may ask about anyone;
-- a customer only about themselves (p_customer_id null = me). No rows when the
-- caller has no customer record.
create function public.customer_unpaid_orders(p_customer_id uuid default null)
returns table (
  order_id uuid,
  code text,
  pickup_no integer,
  order_day date,
  total numeric,
  completed_at timestamptz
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
    select o.id, o.code, o.pickup_no, o.order_day, o.total, o.completed_at
    from public.orders o
    where o.customer_id = v_customer
      and o.status = 'completed'
      and not public.order_is_settled(o.id)
    order by o.completed_at desc
    limit 50;
end
$$;

-- Function privileges --------------------------------------------------------------------------
-- Postgres lets PUBLIC execute new functions and Supabase's default privileges
-- grant them to the API roles, so state each one explicitly.

-- own_account_status: the policies above call it for signed-in users.
-- require_active_account: called inside update_my_profile and
-- mark_all_notifications_read, which run as the caller.
-- customer_unpaid_orders: checks the caller inside.
revoke execute on function
  public.own_account_status(),
  public.require_active_account(),
  public.customer_unpaid_orders(uuid)
  from public, anon;
grant execute on function
  public.own_account_status(),
  public.require_active_account(),
  public.customer_unpaid_orders(uuid)
  to authenticated;
