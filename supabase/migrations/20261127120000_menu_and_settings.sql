-- =============================================================================
-- Phase 2: menu, availability and canteen settings (FR-01, US-01, BR-1;
-- plan §5.2, §5.9, §8.1, §9, §12)
--
--   categories   Breakfast, Rice meals, ... with a glyph key and a sort order
--   menu_items   the dishes: price, photo, the sold-out switch, servings left
--   settings     ONE row: name, hours, pause, limits (§5.9)
--
-- "Now" and "today" are Asia/Manila: canteen_now() and canteen_today(). Tests
-- pin "now" with the setting app.now_override (e.g. '2026-12-01 11:30:00+08');
-- the override is ignored for API requests (PostgREST logs in as
-- "authenticator"), so nobody can move the canteen's clock from the browser.
--
-- Access rules (§9):
--   * Anonymous visitors and customers read the menu only through the
--     SECURITY DEFINER functions menu_list(), menu_categories(),
--     canteen_status() and canteen_info(), which return public columns only
--     (no is_demo, updated_by, default credit limit, ...).
--   * Active staff and admins read the three tables directly (RLS), for the
--     staff screens.
--   * Nobody writes these tables directly through the API: no insert, update
--     or delete privileges, and a guard trigger refuses API roles even if a
--     later grant is too wide. Writes go through role-checked functions:
--       staff + admin  set_dish_availability, set_ordering_paused
--       admin only     admin_save_dish, admin_save_category, admin_save_settings
--     Each one writes activity_log. Dishes are never deleted (orders will point
--     at them from Phase 3): hide them with is_active = false.
--
-- Availability (§5.2): sold_out when the switch is off or servings_left = 0;
-- low ("Only N left") when servings are counted and <= the threshold (DEMO 5);
-- otherwise available. servings_left null = not counted.
--
-- Errors are raised with stable keys as the message (lib/errors.ts maps them):
--   ADMIN_ONLY, STAFF_ONLY, PROTECTED_COLUMN                       (42501)
--   INVALID_DISH_NAME, DESCRIPTION_TOO_LONG, INVALID_PRICE, INVALID_PHOTO,
--   INVALID_SORT_ORDER, INVALID_SERVINGS, INVALID_AVAILABILITY,
--   INVALID_CATEGORY_NAME, INVALID_ICON, INVALID_SETTING:<constraint>,
--   INVALID_HOURS, PAUSE_MESSAGE_TOO_LONG                          (22023)
--   DISH_NAME_TAKEN, CATEGORY_NAME_TAKEN                           (23505)
--   DISH_NOT_FOUND, CATEGORY_NOT_FOUND                             (P0002)
-- =============================================================================

-- "Now" and "today" at the canteen ---------------------------------------------------

create function public.canteen_now() returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_override text;
begin
  -- Tests pin "now" with:
  --   select set_config('app.now_override', '2026-12-01 11:30:00+08', true)
  -- Never honored for API requests (PostgREST logs in as "authenticator").
  if session_user <> 'authenticator' then
    v_override := nullif(current_setting('app.now_override', true), '');
    if v_override is not null then
      return v_override::timestamptz;
    end if;
  end if;
  return now();
end
$$;

comment on function public.canteen_now() is
  'Now (an instant; read it in Asia/Manila). Tests may pin it with app.now_override (ignored for API requests).';

create function public.canteen_today() returns date
language sql
stable
set search_path = ''
as $$
  select (public.canteen_now() at time zone 'Asia/Manila')::date
$$;

comment on function public.canteen_today() is 'Today in Asia/Manila (follows canteen_now()).';

-- Shared helpers ------------------------------------------------------------------------

-- '%' || text with the LIKE wildcards escaped || '%': what someone typed, matched literally.
create function public.like_pattern(p_text text) returns text
language sql
immutable
set search_path = ''
as $$
  select '%' || replace(replace(replace(coalesce(p_text, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%'
$$;

-- The availability rule of §5.2, in one place. Returns available | low | sold_out.
create function public.dish_availability(p_is_available boolean, p_servings_left integer, p_low_threshold integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when not coalesce(p_is_available, false) or p_servings_left = 0 then 'sold_out'
    when p_servings_left is not null and p_servings_left <= p_low_threshold then 'low'
    else 'available'
  end
$$;

-- Only the role-checked functions write the menu and settings tables. API roles
-- (anon, authenticated) have no write privileges at all; this trigger refuses
-- them anyway, in case a later grant is too wide (D-22 pattern). It also keeps
-- updated_at current.
create function public.menu_tables_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'PROTECTED_COLUMN' using errcode = '42501',
      hint = 'The menu and the settings change only through the role-checked functions.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  new.updated_at := now();
  return new;
end
$$;

-- categories --------------------------------------------------------------------------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  -- for the chips' links (/?category=rice-meals); made from the name
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 50),
  -- the glyph shown when a dish has no photo (lib/menu/glyphs.ts)
  icon text not null default 'general'
    check (icon in ('breakfast', 'rice', 'noodles', 'snacks', 'drinks', 'desserts', 'addons', 'general')),
  sort_order integer not null default 0 check (sort_order between 0 and 9999),
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.categories is
  'Menu categories (§5.2). Public reads through menu_categories(); written by admin_save_category().';

create unique index categories_name_uq on public.categories (lower(name));

alter table public.categories enable row level security;

create policy categories_staff_select on public.categories
  for select to authenticated
  using ((select public.is_staff()));

revoke all on table public.categories from anon, authenticated;
grant select on table public.categories to authenticated;

create trigger categories_guard
  before insert or update or delete on public.categories
  for each row execute function public.menu_tables_guard();

-- menu_items (dishes) -------------------------------------------------------------------

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 60),
  description text check (char_length(description) between 1 and 160),
  price numeric(10, 2) not null check (price > 0 and price <= 9999.99),
  -- objects in the menu-photos bucket: dishes/<uuid>.webp (960 px) and
  -- dishes/<uuid>-thumb.webp (320 px), both made in the browser (§12)
  photo_path text check (photo_path ~ '^dishes/[0-9a-f-]{36}\.webp$'),
  thumb_path text check (thumb_path ~ '^dishes/[0-9a-f-]{36}-thumb\.webp$'),
  -- the staff's sold-out switch
  is_available boolean not null default true,
  -- servings left today; null = not counted (§5.2)
  servings_left integer,
  is_featured boolean not null default false,
  -- inactive dishes are hidden from the menu (dishes are never deleted)
  is_active boolean not null default true,
  sort_order integer not null default 0 check (sort_order between 0 and 9999),
  is_demo boolean not null default false,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint menu_items_photo_pair check (
    (photo_path is null and thumb_path is null)
    or thumb_path = replace(photo_path, '.webp', '-thumb.webp')
  ),
  -- the final guard when orders use up servings (§8.1 step 8)
  constraint servings_not_negative check (servings_left is null or servings_left >= 0),
  constraint servings_max check (servings_left is null or servings_left <= 9999)
);

comment on table public.menu_items is
  'SRS "Food/Menu" (§5.2). Public reads through menu_list(); staff change availability through set_dish_availability(); admins edit through admin_save_dish().';

-- one dish per name, so "Leche flan just sold out" is never ambiguous
create unique index menu_items_name_uq on public.menu_items (lower(name));
create index menu_items_category_idx on public.menu_items (category_id, sort_order);
-- search over names and descriptions (menu_list uses the same expression with ILIKE)
create index menu_items_search_trgm_idx on public.menu_items
  using gin ((name || ' ' || coalesce(description, '')) extensions.gin_trgm_ops);

alter table public.menu_items enable row level security;

create policy menu_items_staff_select on public.menu_items
  for select to authenticated
  using ((select public.is_staff()));

revoke all on table public.menu_items from anon, authenticated;
grant select on table public.menu_items to authenticated;

create trigger menu_items_guard
  before insert or update or delete on public.menu_items
  for each row execute function public.menu_tables_guard();

-- settings (one row, §5.9) ----------------------------------------------------------------
-- The defaults are the DEMO values of §5.9; the canteen confirms each one
-- before going live. The single row is created here, so the menu works on a
-- fresh project before the seed runs.

create table public.settings (
  id boolean primary key default true check (id),
  canteen_name text not null default 'CAN2GO Demo Canteen' check (char_length(canteen_name) between 1 and 80),
  pickup_counter text not null default 'Pickup counter, main canteen' check (char_length(pickup_counter) between 1 and 120),
  -- ISO weekdays: 1 = Monday ... 7 = Sunday
  open_days integer[] not null default '{1,2,3,4,5,6}'
    constraint settings_open_days check (open_days <@ '{1,2,3,4,5,6,7}'::integer[] and cardinality(open_days) <= 7),
  open_time time not null default '07:00',
  close_time time not null default '17:00',
  ordering_paused boolean not null default false,
  pause_message text check (char_length(pause_message) between 1 and 120),
  max_active_orders integer not null default 3 check (max_active_orders between 1 and 20),
  max_lines_per_order integer not null default 15 check (max_lines_per_order between 1 and 50),
  max_qty_per_dish integer not null default 10 check (max_qty_per_dish between 1 and 50),
  pickup_slot_minutes integer not null default 15 check (pickup_slot_minutes in (5, 10, 15, 20, 30, 60)),
  min_lead_minutes integer not null default 15 check (min_lead_minutes between 0 and 180),
  low_stock_threshold integer not null default 5 check (low_stock_threshold between 0 and 100),
  default_credit_limit numeric(10, 2) not null default 0 check (default_credit_limit between 0 and 99999.99),
  -- who to contact about personal data; shown on /privacy (§12)
  privacy_contact text not null default 'the canteen operator' check (char_length(privacy_contact) between 1 and 200),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint settings_hours check (open_time < close_time)
);

comment on table public.settings is
  'Canteen settings, one row (§5.9). Public reads through canteen_status() / canteen_info(); admin writes through admin_save_settings(); pause through set_ordering_paused().';

insert into public.settings (id) values (true);

alter table public.settings enable row level security;

create policy settings_staff_select on public.settings
  for select to authenticated
  using ((select public.is_staff()));

revoke all on table public.settings from anon, authenticated;
grant select on table public.settings to authenticated;

create trigger settings_guard
  before insert or update or delete on public.settings
  for each row execute function public.menu_tables_guard();

-- Public reads (anon and signed-in) ------------------------------------------------------

-- Today's menu: active dishes in active categories, public columns only,
-- ordered by category, then the dish's sort order and name.
--   p_search    matched case-insensitively against the name and description
--   p_category  a category slug (e.g. 'rice-meals'); null = every category
-- servings_left is returned only when servings are counted (null otherwise).
create function public.menu_list(p_search text default null, p_category text default null)
returns table (
  id uuid,
  category_id uuid,
  category_slug text,
  category_name text,
  category_icon text,
  name text,
  description text,
  price numeric,
  photo_path text,
  thumb_path text,
  availability text,
  servings_left integer,
  is_featured boolean,
  sort_order integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select
      nullif(btrim(left(coalesce(p_search, ''), 60)), '') as search,
      nullif(lower(btrim(coalesce(p_category, ''))), '') as category,
      coalesce((select s.low_stock_threshold from public.settings s), 5) as threshold
  )
  select
    m.id, c.id, c.slug, c.name, c.icon,
    m.name, m.description, m.price, m.photo_path, m.thumb_path,
    public.dish_availability(m.is_available, m.servings_left, q.threshold),
    m.servings_left, m.is_featured, m.sort_order
  from public.menu_items m
  join public.categories c on c.id = m.category_id
  cross join q
  where m.is_active
    and c.is_active
    and (q.category is null or c.slug = q.category)
    and (q.search is null or (m.name || ' ' || coalesce(m.description, '')) ilike public.like_pattern(q.search))
  order by c.sort_order, lower(c.name), c.id, m.sort_order, lower(m.name), m.id
$$;

-- The active categories, for the chips (including ones with no dishes today).
create function public.menu_categories()
returns table (id uuid, slug text, name text, icon text, sort_order integer)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.slug, c.name, c.icon, c.sort_order
  from public.categories c
  where c.is_active
  order by c.sort_order, lower(c.name), c.id
$$;

-- Is the canteen taking online orders right now? One row:
--   state         open | closed | paused
--   now_at        canteen_now()
--   closes_at     today's closing time (when open)
--   opens_at      the next opening (when closed; null if no opening day is set)
--   pause_message the staff's message (when paused; may be null)
-- Paused wins over the hours: a pause stays until staff resume ordering.
create function public.canteen_status()
returns table (state text, now_at timestamptz, closes_at timestamptz, opens_at timestamptz, pause_message text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.settings%rowtype;
  v_now timestamptz := public.canteen_now();
  v_local timestamp := v_now at time zone 'Asia/Manila';
  v_today date := v_local::date;
  v_day date;
begin
  select * into s from public.settings where id;
  if not found then
    return query select 'closed'::text, v_now, null::timestamptz, null::timestamptz, null::text;
    return;
  end if;

  if s.ordering_paused then
    return query select 'paused'::text, v_now, null::timestamptz, null::timestamptz, s.pause_message;
    return;
  end if;

  if extract(isodow from v_today)::integer = any (s.open_days)
     and v_local::time >= s.open_time and v_local::time < s.close_time then
    return query select 'open'::text, v_now, (v_today + s.close_time) at time zone 'Asia/Manila',
                        null::timestamptz, null::text;
    return;
  end if;

  -- The next opening: later today (before opening time), or the next open day.
  for i in 0..7 loop
    v_day := v_today + i;
    if extract(isodow from v_day)::integer = any (s.open_days) and (i > 0 or v_local::time < s.open_time) then
      return query select 'closed'::text, v_now, null::timestamptz,
                          (v_day + s.open_time) at time zone 'Asia/Manila', null::text;
      return;
    end if;
  end loop;

  return query select 'closed'::text, v_now, null::timestamptz, null::timestamptz, null::text;
end
$$;

-- The settings anyone may read (header, ticket, cart limits, /privacy).
-- Leaves out the internal ones: default credit limit, who changed what.
create function public.canteen_info()
returns table (
  canteen_name text,
  pickup_counter text,
  open_days integer[],
  open_time time,
  close_time time,
  max_active_orders integer,
  max_lines_per_order integer,
  max_qty_per_dish integer,
  pickup_slot_minutes integer,
  min_lead_minutes integer,
  low_stock_threshold integer,
  privacy_contact text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.canteen_name, s.pickup_counter, s.open_days, s.open_time, s.close_time,
         s.max_active_orders, s.max_lines_per_order, s.max_qty_per_dish,
         s.pickup_slot_minutes, s.min_lead_minutes, s.low_stock_threshold, s.privacy_contact
  from public.settings s
  where s.id
$$;

-- Staff and admin ----------------------------------------------------------------------------

-- Every dish (hidden ones too) for /staff/menu, with its availability state.
-- Active staff or admin only; runs as the caller, so RLS applies as well.
create function public.staff_menu_list(p_category text default null)
returns table (
  id uuid,
  category_id uuid,
  category_slug text,
  category_name text,
  category_icon text,
  category_active boolean,
  name text,
  price numeric,
  photo_path text,
  thumb_path text,
  is_available boolean,
  servings_left integer,
  availability text,
  is_featured boolean,
  is_active boolean,
  sort_order integer,
  updated_at timestamptz
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_threshold integer := coalesce((select s.low_stock_threshold from public.settings s), 5);
  v_category text := nullif(lower(btrim(coalesce(p_category, ''))), '');
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  return query
    select m.id, c.id, c.slug, c.name, c.icon, c.is_active,
           m.name, m.price, m.photo_path, m.thumb_path, m.is_available, m.servings_left,
           public.dish_availability(m.is_available, m.servings_left, v_threshold),
           m.is_featured, m.is_active, m.sort_order, m.updated_at
    from public.menu_items m
    join public.categories c on c.id = m.category_id
    where v_category is null or c.slug = v_category
    order by c.sort_order, lower(c.name), c.id, m.sort_order, lower(m.name), m.id;
end
$$;

-- The sold-out switch and the servings count (§5.2). Staff and admin.
-- p_servings_left null = not counted. Returns the new availability state.
create function public.set_dish_availability(p_dish_id uuid, p_is_available boolean, p_servings_left integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.menu_items%rowtype;
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if p_is_available is null then
    raise exception 'INVALID_AVAILABILITY' using errcode = '22023';
  end if;
  if p_servings_left is not null and (p_servings_left < 0 or p_servings_left > 9999) then
    raise exception 'INVALID_SERVINGS' using errcode = '22023';
  end if;

  select * into v_old from public.menu_items where id = p_dish_id for update;
  if not found then
    raise exception 'DISH_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_old.is_available is distinct from p_is_available or v_old.servings_left is distinct from p_servings_left then
    update public.menu_items
       set is_available = p_is_available, servings_left = p_servings_left, updated_by = auth.uid()
     where id = p_dish_id;

    insert into public.activity_log (actor_id, action, entity, entity_id, details)
    values (auth.uid(), 'dish.set_availability', 'menu_item', p_dish_id::text,
            jsonb_build_object(
              'from', jsonb_build_object('is_available', v_old.is_available, 'servings_left', v_old.servings_left),
              'to', jsonb_build_object('is_available', p_is_available, 'servings_left', p_servings_left)));
  end if;

  return public.dish_availability(p_is_available, p_servings_left,
                                  coalesce((select s.low_stock_threshold from public.settings s), 5));
end
$$;

-- Pause or resume online ordering, with an optional message for the menu's
-- status line (§5.5 "Pause online ordering"). Staff and admin.
create function public.set_ordering_paused(p_paused boolean, p_message text default null) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_was boolean;
begin
  if not public.is_staff() then
    raise exception 'STAFF_ONLY' using errcode = '42501';
  end if;
  if p_paused is null then
    raise exception 'INVALID_SETTING:ordering_paused' using errcode = '22023';
  end if;
  if char_length(v_message) > 120 then
    raise exception 'PAUSE_MESSAGE_TOO_LONG' using errcode = '22023';
  end if;

  select ordering_paused into v_was from public.settings where id for update;
  update public.settings
     set ordering_paused = p_paused,
         pause_message = case when p_paused then v_message end,
         updated_by = auth.uid()
   where id;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), case when p_paused then 'ordering.pause' else 'ordering.resume' end, 'settings', null,
          jsonb_build_object('was_paused', v_was));
end
$$;

-- Admin: dishes ---------------------------------------------------------------------------------

-- Creates (p_id null) or updates a dish. Admin only. Availability and servings
-- are left alone here (set_dish_availability); a new dish starts available and
-- not counted. Returns the dish id.
create function public.admin_save_dish(
  p_id uuid,
  p_category_id uuid,
  p_name text,
  p_description text,
  p_price numeric,
  p_photo_path text,
  p_thumb_path text,
  p_is_featured boolean,
  p_is_active boolean,
  p_sort_order integer
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_photo text := nullif(btrim(coalesce(p_photo_path, '')), '');
  v_thumb text := nullif(btrim(coalesce(p_thumb_path, '')), '');
  v_sort integer := coalesce(p_sort_order, 0);
  v_old public.menu_items%rowtype;
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception 'INVALID_DISH_NAME' using errcode = '22023';
  end if;
  if char_length(v_description) > 160 then
    raise exception 'DESCRIPTION_TOO_LONG' using errcode = '22023';
  end if;
  if p_price is null or p_price <= 0 or p_price > 9999.99 or p_price <> round(p_price, 2) then
    raise exception 'INVALID_PRICE' using errcode = '22023';
  end if;
  if (v_photo is null) <> (v_thumb is null)
     or (v_photo is not null and (v_photo !~ '^dishes/[0-9a-f-]{36}\.webp$'
                                  or v_thumb <> replace(v_photo, '.webp', '-thumb.webp'))) then
    raise exception 'INVALID_PHOTO' using errcode = '22023';
  end if;
  if v_sort < 0 or v_sort > 9999 then
    raise exception 'INVALID_SORT_ORDER' using errcode = '22023';
  end if;
  if not exists (select 1 from public.categories where id = p_category_id) then
    raise exception 'CATEGORY_NOT_FOUND' using errcode = 'P0002';
  end if;

  begin
    if p_id is null then
      insert into public.menu_items (category_id, name, description, price, photo_path, thumb_path,
                                     is_featured, is_active, sort_order, updated_by)
      values (p_category_id, v_name, v_description, p_price, v_photo, v_thumb,
              coalesce(p_is_featured, false), coalesce(p_is_active, true), v_sort, auth.uid())
      returning id into v_id;

      insert into public.activity_log (actor_id, action, entity, entity_id, details)
      values (auth.uid(), 'dish.create', 'menu_item', v_id::text, jsonb_build_object('price', p_price));
    else
      select * into v_old from public.menu_items where id = p_id for update;
      if not found then
        raise exception 'DISH_NOT_FOUND' using errcode = 'P0002';
      end if;

      update public.menu_items
         set category_id = p_category_id, name = v_name, description = v_description, price = p_price,
             photo_path = v_photo, thumb_path = v_thumb, is_featured = coalesce(p_is_featured, false),
             is_active = coalesce(p_is_active, true), sort_order = v_sort, updated_by = auth.uid()
       where id = p_id
      returning id into v_id;

      insert into public.activity_log (actor_id, action, entity, entity_id, details)
      values (auth.uid(), 'dish.update', 'menu_item', v_id::text,
              jsonb_strip_nulls(jsonb_build_object(
                'price', case when v_old.price <> p_price
                              then jsonb_build_object('from', v_old.price, 'to', p_price) end,
                'category_changed', case when v_old.category_id <> p_category_id then true end,
                'name_changed', case when v_old.name <> v_name then true end,
                'photo_changed', case when v_old.photo_path is distinct from v_photo then true end,
                'is_active', case when v_old.is_active <> coalesce(p_is_active, true)
                                  then coalesce(p_is_active, true) end)));
    end if;
  exception when unique_violation then
    raise exception 'DISH_NAME_TAKEN' using errcode = '23505';
  end;

  return v_id;
end
$$;

-- Admin: categories --------------------------------------------------------------------------------

-- Creates (p_id null) or updates a category. Admin only. The slug follows the
-- name ("Rice meals" -> rice-meals). Categories are hidden, not deleted.
create function public.admin_save_category(
  p_id uuid,
  p_name text,
  p_icon text,
  p_sort_order integer,
  p_is_active boolean
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text;
  v_sort integer := coalesce(p_sort_order, 0);
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  v_slug := left(btrim(regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g'), '-'), 50);
  if char_length(v_name) < 1 or char_length(v_name) > 40 or v_slug = '' then
    raise exception 'INVALID_CATEGORY_NAME' using errcode = '22023';
  end if;
  if p_icon is null or p_icon not in ('breakfast', 'rice', 'noodles', 'snacks', 'drinks', 'desserts', 'addons', 'general') then
    raise exception 'INVALID_ICON' using errcode = '22023';
  end if;
  if v_sort < 0 or v_sort > 9999 then
    raise exception 'INVALID_SORT_ORDER' using errcode = '22023';
  end if;

  begin
    if p_id is null then
      insert into public.categories (name, slug, icon, sort_order, is_active)
      values (v_name, v_slug, p_icon, v_sort, coalesce(p_is_active, true))
      returning id into v_id;
    else
      update public.categories
         set name = v_name, slug = v_slug, icon = p_icon, sort_order = v_sort,
             is_active = coalesce(p_is_active, true)
       where id = p_id
      returning id into v_id;
      if v_id is null then
        raise exception 'CATEGORY_NOT_FOUND' using errcode = 'P0002';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'CATEGORY_NAME_TAKEN' using errcode = '23505';
  end;

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), case when p_id is null then 'category.create' else 'category.update' end,
          'category', v_id::text, jsonb_build_object('is_active', coalesce(p_is_active, true)));
  return v_id;
end
$$;

-- Admin: settings ------------------------------------------------------------------------------------

-- Saves every setting except the pause (set_ordering_paused). Admin only.
-- The table's CHECK constraints are the rules; a value that breaks one raises
-- INVALID_SETTING:<constraint name> (INVALID_HOURS when opening isn't before
-- closing). The activity log lists which settings changed, not their values.
create function public.admin_save_settings(
  p_canteen_name text,
  p_pickup_counter text,
  p_open_days integer[],
  p_open_time time,
  p_close_time time,
  p_max_active_orders integer,
  p_max_lines_per_order integer,
  p_max_qty_per_dish integer,
  p_pickup_slot_minutes integer,
  p_min_lead_minutes integer,
  p_low_stock_threshold integer,
  p_default_credit_limit numeric,
  p_privacy_contact text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.settings%rowtype;
  v_new public.settings%rowtype;
  v_changed text[];
  v_constraint text;
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = '42501';
  end if;
  if p_open_time is null or p_close_time is null or p_open_time >= p_close_time then
    raise exception 'INVALID_HOURS' using errcode = '22023';
  end if;

  select * into v_old from public.settings where id for update;

  begin
    update public.settings
       set canteen_name = btrim(p_canteen_name),
           pickup_counter = btrim(p_pickup_counter),
           -- sorted, without repeats
           open_days = coalesce((select array_agg(distinct d order by d) from unnest(p_open_days) d), '{}'),
           open_time = p_open_time,
           close_time = p_close_time,
           max_active_orders = p_max_active_orders,
           max_lines_per_order = p_max_lines_per_order,
           max_qty_per_dish = p_max_qty_per_dish,
           pickup_slot_minutes = p_pickup_slot_minutes,
           min_lead_minutes = p_min_lead_minutes,
           low_stock_threshold = p_low_stock_threshold,
           default_credit_limit = p_default_credit_limit,
           privacy_contact = btrim(p_privacy_contact),
           updated_by = auth.uid()
     where id
    returning * into v_new;
  exception
    when check_violation then
      get stacked diagnostics v_constraint = constraint_name;
      raise exception 'INVALID_SETTING:%', v_constraint using errcode = '22023';
    when not_null_violation then
      get stacked diagnostics v_constraint = column_name;
      raise exception 'INVALID_SETTING:%', v_constraint using errcode = '22023';
  end;

  select coalesce(array_agg(n.key order by n.key), '{}') into v_changed
  from jsonb_each(to_jsonb(v_new)) n
  join jsonb_each(to_jsonb(v_old)) o on o.key = n.key
  where n.value is distinct from o.value and n.key not in ('updated_at', 'updated_by');

  insert into public.activity_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'settings.update', 'settings', null, jsonb_build_object('changed', v_changed));
end
$$;

-- Function privileges ----------------------------------------------------------------------------------
-- Postgres lets PUBLIC execute new functions and Supabase's default privileges
-- grant them to the API roles, so state each one explicitly.

-- Public reads and the small pure helpers: everyone.
grant execute on function
  public.canteen_now(),
  public.canteen_today(),
  public.like_pattern(text),
  public.dish_availability(boolean, integer, integer),
  public.menu_list(text, text),
  public.menu_categories(),
  public.canteen_status(),
  public.canteen_info()
  to anon, authenticated;

-- Staff and admin RPCs: signed-in users only; each checks the role inside.
revoke execute on function
  public.staff_menu_list(text),
  public.set_dish_availability(uuid, boolean, integer),
  public.set_ordering_paused(boolean, text),
  public.admin_save_dish(uuid, uuid, text, text, numeric, text, text, boolean, boolean, integer),
  public.admin_save_category(uuid, text, text, integer, boolean),
  public.admin_save_settings(text, text, integer[], time, time, integer, integer, integer, integer, integer, integer, numeric, text)
  from public, anon;
grant execute on function
  public.staff_menu_list(text),
  public.set_dish_availability(uuid, boolean, integer),
  public.set_ordering_paused(boolean, text),
  public.admin_save_dish(uuid, uuid, text, text, numeric, text, text, boolean, boolean, integer),
  public.admin_save_category(uuid, text, text, integer, boolean),
  public.admin_save_settings(text, text, integer[], time, time, integer, integer, integer, integer, integer, integer, numeric, text)
  to authenticated;

-- Trigger functions are never called directly.
revoke execute on function public.menu_tables_guard() from public, anon, authenticated;
