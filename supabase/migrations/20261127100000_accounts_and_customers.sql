-- =============================================================================
-- Phase 1: accounts, roles and customer records (§2.2 registration, NFR-02, BR-5;
-- plan §3, §5.1, §9, §12)
--
--   profiles        one row per auth user: app role, name, active flag
--   customers       the people who order; user_id is null for demo customers
--   customer_notes  a staff-only note per customer (customers never read it)
--   activity_log    append-only audit trail, written by role-checked functions
--
-- Access rules (§9):
--   * Anonymous visitors read none of these tables.
--   * A customer reads only their own profile and customer row, and edits only
--     their name, mobile number and student number (update_my_profile).
--   * Active staff and admins read every profile and customer, and the notes.
--     They write notes only through staff_set_customer_note().
--   * profiles.role, profiles.is_active and customers.user_id can't be changed by
--     a direct UPDATE (column privileges + guard triggers). Admins change roles
--     and the active flag through admin_set_role / admin_set_active.
--   * The last active admin can't be demoted or deactivated, by any path.
--   * An inactive account has no role at all, everywhere (current_app_role()).
--
-- Errors are raised with stable keys as the message (lib/errors.ts maps them):
--   ADMIN_ONLY, STAFF_ONLY, NOT_SIGNED_IN, PROTECTED_COLUMN (SQLSTATE 42501)
--   LAST_ADMIN, PRIVACY_CONSENT_REQUIRED (P0001)
--   FULL_NAME_REQUIRED, INVALID_MOBILE, INVALID_STUDENT_NO, NOTE_TOO_LONG (22023)
--   USER_NOT_FOUND, CUSTOMER_NOT_FOUND (P0002)
--
-- Runs unchanged on Supabase and on the local test cluster (with the shim).
-- The one object that touches the auth schema is the sign-up trigger on
-- auth.users, the pattern Supabase documents for creating profiles.
-- =============================================================================

-- Shared helpers ---------------------------------------------------------------

-- Philippine mobile numbers are stored as +639XXXXXXXXX (§5.1).
-- Accepts 09XX XXX XXXX, 9XXXXXXXXX, 639XXXXXXXXX and +639XXXXXXXXX, with
-- spaces, dashes, dots or brackets. Returns null for anything else.
-- lib/phone.ts mirrors this; both are tested against lib/phone.cases.ts.
create function public.normalize_ph_mobile(p_input text) returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_input text := btrim(p_input);
  v_digits text;
begin
  if v_input is null or v_input !~ '^[0-9 +().-]*$' then
    return null;
  end if;
  -- A "+" is only allowed as the very first character.
  if strpos(substr(v_input, 2), '+') > 0 then
    return null;
  end if;
  v_digits := regexp_replace(v_input, '[^0-9]', '', 'g');
  if v_digits ~ '^09[0-9]{9}$' then
    return '+63' || substr(v_digits, 2);
  elsif v_digits ~ '^9[0-9]{9}$' then
    return '+63' || v_digits;
  elsif v_digits ~ '^639[0-9]{9}$' then
    return '+' || v_digits;
  end if;
  return null;
end
$$;

-- profiles -----------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'customer',
  full_name text not null check (char_length(full_name) between 1 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'SRS "User". One row per auth user. role and is_active change only through admin_set_role / admin_set_active (§9).';

create index profiles_staff_idx on public.profiles (role) where role <> 'customer';

alter table public.profiles enable row level security;

-- Role helpers. SECURITY DEFINER so they can read profiles without tripping the
-- profiles policies (which call them); they only ever answer for auth.uid().

-- The signed-in user's app role, or null when signed out, unknown or inactive.
create function public.current_app_role() returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid() and p.is_active
$$;

-- Active staff or admin.
create function public.is_staff() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() in ('staff', 'admin'), false)
$$;

-- Active admin (the owner).
create function public.is_admin() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'admin', false)
$$;

create policy profiles_select_own_or_staff on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_staff()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Column privileges: users may change only their own name. No inserts or
-- deletes through the API (the sign-up trigger creates profiles).
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name) on table public.profiles to authenticated;

-- Backstop for the column privileges, and the last-admin rule for every path:
--   * API roles (anon, authenticated) can't change id, role or is_active even
--     if a later grant is too wide. The admin RPCs run as the function owner and
--     pass; so does the secret key (service_role, used by make-admin).
--   * Nobody, whatever the path, can demote or deactivate the last active admin.
create function public.profiles_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.id is distinct from old.id
          or new.role is distinct from old.role
          or new.is_active is distinct from old.is_active
          or new.created_at is distinct from old.created_at) then
    raise exception 'PROTECTED_COLUMN' using errcode = '42501',
      hint = 'Roles and the active flag change only through admin_set_role / admin_set_active.';
  end if;

  if old.role = 'admin' and old.is_active
     and not (new.role = 'admin' and new.is_active)
     and not exists (
       select 1 from public.profiles p
       where p.role = 'admin' and p.is_active and p.id <> old.id
     ) then
    raise exception 'LAST_ADMIN' using hint = 'Make another account an admin first.';
  end if;

  new.full_name := btrim(new.full_name);
  new.updated_at := now();
  return new;
end
$$;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.profiles_guard();

-- customers ----------------------------------------------------------------------

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  -- the sign-in account; null for demo customers (and, later, anonymized ones)
  user_id uuid unique references auth.users (id) on delete set null,
  full_name text not null check (char_length(full_name) between 1 and 120),
  -- a copy of the sign-in email, for staff search
  email text check (char_length(email) <= 254),
  -- optional, +639XXXXXXXXX (normalized by customers_guard)
  mobile text check (mobile ~ '^\+639[0-9]{9}$'),
  customer_type public.customer_type not null default 'visitor',
  -- optional, students only; helps staff recognise credit-account holders (§5.1)
  student_no text check (student_no ~ '^[A-Z0-9][A-Z0-9-]{2,19}$'),
  -- Data Privacy Act consent: when it was given and which notice version (§12)
  privacy_consent_at timestamptz,
  privacy_notice_version text check (char_length(privacy_notice_version) between 1 and 40),
  -- set when a deletion request is handled (§5.1, a later phase)
  anonymized_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_student_no_students_only check (student_no is null or customer_type = 'student'),
  constraint customers_consent_pair check ((privacy_consent_at is null) = (privacy_notice_version is null)),
  -- every sign-in account has given consent
  constraint customers_account_consented check (user_id is null or privacy_consent_at is not null)
);

comment on table public.customers is
  'SRS "Student/Customer". user_id, email, type, consent and is_demo can''t be changed by a direct UPDATE (§9).';

create index customers_full_name_idx on public.customers (lower(full_name));
create index customers_mobile_idx on public.customers (mobile);
create index customers_student_no_idx on public.customers (student_no);

alter table public.customers enable row level security;

create policy customers_select_own_or_staff on public.customers
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

create policy customers_update_own on public.customers
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- No insert policy: accounts get their row from the sign-up trigger. No delete:
-- deletion requests are handled by anonymizing (§5.1, later phase).
revoke all on table public.customers from anon, authenticated;
grant select on table public.customers to authenticated;
grant update (full_name, mobile, student_no) on table public.customers to authenticated;

-- Normalizes the mobile number and student number, and protects the columns
-- API roles must not touch.
create function public.customers_guard() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_mobile text;
begin
  if tg_op = 'UPDATE' then
    if current_user in ('anon', 'authenticated')
       and (new.id is distinct from old.id
            or new.user_id is distinct from old.user_id
            or new.email is distinct from old.email
            or new.customer_type is distinct from old.customer_type
            or new.privacy_consent_at is distinct from old.privacy_consent_at
            or new.privacy_notice_version is distinct from old.privacy_notice_version
            or new.anonymized_at is distinct from old.anonymized_at
            or new.is_demo is distinct from old.is_demo
            or new.created_at is distinct from old.created_at) then
      raise exception 'PROTECTED_COLUMN' using errcode = '42501';
    end if;
    new.updated_at := now();
  end if;

  new.full_name := btrim(new.full_name);
  new.email := nullif(btrim(new.email), '');

  new.mobile := nullif(btrim(new.mobile), '');
  if new.mobile is not null then
    v_mobile := public.normalize_ph_mobile(new.mobile);
    if v_mobile is null then
      raise exception 'INVALID_MOBILE' using errcode = '22023',
        hint = 'Use a Philippine mobile number, e.g. 0917 000 0000.';
    end if;
    new.mobile := v_mobile;
  end if;

  new.student_no := nullif(upper(btrim(new.student_no)), '');
  if new.student_no is not null
     and (new.customer_type <> 'student' or new.student_no !~ '^[A-Z0-9][A-Z0-9-]{2,19}$') then
    raise exception 'INVALID_STUDENT_NO' using errcode = '22023';
  end if;

  return new;
end
$$;

create trigger customers_guard
  before insert or update on public.customers
  for each row execute function public.customers_guard();

-- customer_notes (staff and admin only) ---------------------------------------------

create table public.customer_notes (
  customer_id uuid primary key references public.customers (id) on delete cascade,
  note text not null check (char_length(note) between 1 and 1000),
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.customer_notes is
  'A staff-only note per customer. Customers never read it. Written through staff_set_customer_note().';

alter table public.customer_notes enable row level security;

create policy customer_notes_staff_select on public.customer_notes
  for select to authenticated
  using ((select public.is_staff()));

revoke all on table public.customer_notes from anon, authenticated;
grant select on table public.customer_notes to authenticated;

-- activity_log (append-only, §9) ----------------------------------------------------

create table public.activity_log (
  id bigint generated always as identity primary key,
  -- who did it (a profile id). No foreign key on purpose: the log keeps the ID
  -- even if the account is removed later, and rows are never updated.
  actor_id uuid,
  action text not null check (char_length(action) between 1 and 60),
  entity text not null check (char_length(entity) between 1 and 40),
  entity_id text,
  -- IDs, codes and the change itself, never names or contact details
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.activity_log is
  'Append-only audit trail (§9). IDs, not personal data. Read by admins on /staff/activity.';

create index activity_log_created_at_idx on public.activity_log (created_at desc);
create index activity_log_entity_idx on public.activity_log (entity, entity_id);

alter table public.activity_log enable row level security;

create policy activity_log_admin_select on public.activity_log
  for select to authenticated
  using ((select public.is_admin()));

-- Written only by role-checked SECURITY DEFINER functions (and make-admin).
revoke all on table public.activity_log from anon, authenticated;
grant select on table public.activity_log to authenticated;

create function public.activity_log_append_only() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'ACTIVITY_LOG_APPEND_ONLY' using errcode = '42501';
end
$$;

create trigger activity_log_append_only
  before update or delete on public.activity_log
  for each row execute function public.activity_log_append_only();

-- Sign-up: profile + linked customer from the sign-up metadata ----------------------

-- raw_user_meta_data comes from the register form (lib/actions/auth.ts):
--   full_name, customer_type, mobile, student_no,
--   privacy_consent (true), privacy_notice_version.
-- It is user-controlled, so nothing in it can grant a role: every new account is
-- a customer (staff can order food too) with a linked customer record.
-- Consent is required: without privacy_consent = true and a notice version the
-- trigger raises, and the whole sign-up is rolled back (§12). Other bad values
-- are dropped (an invalid mobile or student number becomes null, an unknown
-- customer type becomes visitor) instead of failing the sign-up.
create function public.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_version text := nullif(btrim(coalesce(v_meta ->> 'privacy_notice_version', '')), '');
  v_name text;
  v_type public.customer_type;
  v_student_no text := nullif(upper(btrim(coalesce(v_meta ->> 'student_no', ''))), '');
begin
  if coalesce(v_meta -> 'privacy_consent', 'false'::jsonb) <> 'true'::jsonb
     or v_version is null or char_length(v_version) > 40 then
    raise exception 'PRIVACY_CONSENT_REQUIRED'
      using hint = 'Sign-up needs privacy_consent = true and privacy_notice_version in the user metadata.';
  end if;

  v_name := left(
    coalesce(
      nullif(btrim(coalesce(v_meta ->> 'full_name', '')), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Customer'
    ),
    120
  );

  v_type := case
    when v_meta ->> 'customer_type' in ('student', 'employee', 'visitor')
      then (v_meta ->> 'customer_type')::public.customer_type
    else 'visitor'
  end;

  if v_type <> 'student' or v_student_no !~ '^[A-Z0-9][A-Z0-9-]{2,19}$' then
    v_student_no := null;
  end if;

  insert into public.profiles (id, full_name) values (new.id, v_name);

  insert into public.customers (
    user_id, full_name, email, mobile, customer_type, student_no,
    privacy_consent_at, privacy_notice_version
  ) values (
    new.id,
    v_name,
    left(new.email, 254),
    public.normalize_ph_mobile(v_meta ->> 'mobile'),
    v_type,
    v_student_no,
    now(),
    v_version
  );

  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Signed-in users: their own profile -------------------------------------------------

-- /account: name (on both rows), mobile and student number (students only).
-- Runs as the caller, so RLS and the column grants apply: the email, role,
-- status and customer type can't be changed here.
create function public.update_my_profile(p_full_name text, p_mobile text, p_student_no text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  if auth.uid() is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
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

-- Admin: users and roles (/staff/users) -----------------------------------------------

-- Changes an account's app role. Admin only. The last active admin can't be demoted.
create function public.admin_set_role(p_user_id uuid, p_role public.app_role) returns void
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

-- Deactivates or reactivates an account. Admin only. An inactive account has no
-- role anywhere (current_app_role), so staff lose access at once. The last
-- active admin can't be deactivated.
create function public.admin_set_active(p_user_id uuid, p_active boolean) returns void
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

-- Every account with its sign-in email, role and status, for /staff/users.
-- Admin only. Staff and admins first, then customers. Optional search over the
-- name and email. (SECURITY DEFINER so it can read the email from auth.users.)
create function public.admin_list_users(p_query text default '', p_limit integer default 200)
returns table (
  id uuid,
  full_name text,
  email text,
  role public.app_role,
  is_active boolean,
  customer_type public.customer_type,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_pattern text;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  -- escape the LIKE wildcards in what was typed
  v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
    select p.id, p.full_name, coalesce(u.email::text, c.email), p.role, p.is_active, c.customer_type, p.created_at
    from public.profiles p
    left join auth.users u on u.id = p.id
    left join public.customers c on c.user_id = p.id
    where v_query = ''
       or p.full_name ilike v_pattern
       or coalesce(u.email::text, c.email, '') ilike v_pattern
    order by case p.role when 'admin' then 0 when 'staff' then 1 else 2 end,
             p.is_active desc, lower(p.full_name), p.id
    limit least(greatest(coalesce(p_limit, 200), 1), 500);
end
$$;

-- Staff: customer records (/staff/customers) ------------------------------------------

-- Search by name, email, mobile or student number. Active staff or admin only.
-- Runs as the caller, so RLS applies as well.
create function public.search_customers(p_query text default '', p_limit integer default 50)
returns table (
  id uuid,
  full_name text,
  email text,
  mobile text,
  customer_type public.customer_type,
  student_no text,
  has_account boolean,
  is_demo boolean,
  created_at timestamptz
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_pattern text;
  -- "0917 000 0001" and "+63 917 ..." both search for "9170000001"
  v_digits text := regexp_replace(
    regexp_replace(regexp_replace(coalesce(p_query, ''), '[^0-9]', '', 'g'), '^63', ''), '^0', '');
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
    select c.id, c.full_name, c.email, c.mobile, c.customer_type, c.student_no,
           c.user_id is not null, c.is_demo, c.created_at
    from public.customers c
    where v_query = ''
       or c.full_name ilike v_pattern
       or c.email ilike v_pattern
       or c.student_no ilike v_pattern
       or (char_length(v_digits) >= 3 and c.mobile like '%' || v_digits || '%')
    order by lower(c.full_name), c.created_at, c.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end
$$;

-- One customer for /staff/customers/[id]: the record, the account's role and
-- status, and the staff note. Active staff or admin only (runs as the caller).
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
  note_updated_at timestamptz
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
           n.note, n.updated_at
    from public.customers c
    left join public.profiles p on p.id = c.user_id
    left join public.customer_notes n on n.customer_id = c.id
    where c.id = p_customer_id;
end
$$;

-- Saves (or, when blank, removes) the staff note on a customer. Active staff or
-- admin only. The activity log records that the note changed, not its text.
create function public.staff_set_customer_note(p_customer_id uuid, p_note text) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0002';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'NOTE_TOO_LONG' using errcode = '22023';
  end if;

  if v_note = '' then
    delete from public.customer_notes where customer_id = p_customer_id;
  else
    insert into public.customer_notes (customer_id, note, updated_by)
    values (p_customer_id, v_note, auth.uid())
    on conflict (customer_id) do update
      set note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  end if;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), case when v_note = '' then 'customer.note_cleared' else 'customer.note_saved' end,
          'customer', p_customer_id::text, '{}'::jsonb);
end
$$;

-- Function privileges -------------------------------------------------------------------
-- Postgres lets PUBLIC execute new functions, and Supabase's default privileges
-- grant them to the API roles, so narrow them explicitly.

-- Role helpers and the mobile normalizer: RLS policies and the customers_guard
-- trigger call them for every role, including anon.
grant execute on function public.current_app_role(), public.is_staff(), public.is_admin()
  to anon, authenticated;
grant execute on function public.normalize_ph_mobile(text) to anon, authenticated;

-- RPCs for signed-in users; each checks the role inside.
revoke execute on function
  public.update_my_profile(text, text, text),
  public.admin_set_role(uuid, public.app_role),
  public.admin_set_active(uuid, boolean),
  public.admin_list_users(text, integer),
  public.search_customers(text, integer),
  public.staff_customer_detail(uuid),
  public.staff_set_customer_note(uuid, text)
  from public, anon;
grant execute on function
  public.update_my_profile(text, text, text),
  public.admin_set_role(uuid, public.app_role),
  public.admin_set_active(uuid, boolean),
  public.admin_list_users(text, integer),
  public.search_customers(text, integer),
  public.staff_customer_detail(uuid),
  public.staff_set_customer_note(uuid, text)
  to authenticated;

-- Trigger functions are never called directly.
revoke execute on function
  public.profiles_guard(),
  public.customers_guard(),
  public.activity_log_append_only(),
  public.handle_new_user()
  from public, anon, authenticated;
