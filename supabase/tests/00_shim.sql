-- =============================================================================
-- 00_shim.sql: a tiny stand-in for Supabase, for LOCAL TESTS ONLY.
--
-- A real Supabase project already has these roles, schemas and functions. This
-- file recreates just enough of them on a plain Postgres 16 so the migrations in
-- supabase/migrations/ run unchanged and RLS can be tested.
--
-- This is NOT a migration. Never copy it into supabase/migrations/.
-- Applied by scripts/db/local.sh before the migrations.
-- =============================================================================

-- Roles (cluster-wide, so only create them once) ------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    -- On Supabase the secret (service_role) key bypasses RLS.
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

-- Schemas ----------------------------------------------------------------------
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists extensions;

-- Supabase puts "extensions" on the search path, so extension types and operator
-- classes (e.g. btree_gist) resolve without a schema prefix.
do $$
begin
  execute format('alter database %I set search_path = "$user", public, extensions', current_database());
end
$$;

-- Grants that mirror Supabase's defaults: the API roles can use the schemas and
-- get table privileges by default; RLS policies decide which rows they see.
grant usage on schema public, extensions to anon, authenticated, service_role;
grant usage on schema auth, storage to anon, authenticated, service_role;

alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- auth -------------------------------------------------------------------------
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  -- user_metadata: set by the user at sign-up (untrusted).
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  -- app_metadata: only the secret key (service_role) can set it.
  raw_app_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Tests simulate a signed-in user with:
--   set local role authenticated;
--   select set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true);
create or replace function auth.jwt() returns jsonb
language sql stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create or replace function auth.uid() returns uuid
language sql stable
as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create or replace function auth.role() returns text
language sql stable
as $$
  select nullif(auth.jwt() ->> 'role', '')
$$;

grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role;

-- storage (minimal) ------------------------------------------------------------
create table if not exists storage.buckets (
  id text primary key,
  name text not null unique,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  owner uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  metadata jsonb,
  path_tokens text[] generated always as (string_to_array(name, '/')) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table storage.objects enable row level security;
alter table storage.buckets enable row level security;

grant all on storage.buckets, storage.objects to anon, authenticated, service_role;

-- storage.foldername('a/b/c.jpg') = {a,b}; storage.filename('a/b/c.jpg') = 'c.jpg'
create or replace function storage.foldername(name text) returns text[]
language plpgsql immutable
as $$
declare
  parts text[];
begin
  parts := string_to_array(name, '/');
  return parts[1 : array_length(parts, 1) - 1];
end
$$;

create or replace function storage.filename(name text) returns text
language plpgsql immutable
as $$
declare
  parts text[];
begin
  parts := string_to_array(name, '/');
  return parts[array_length(parts, 1)];
end
$$;

grant execute on function storage.foldername(text), storage.filename(text) to anon, authenticated, service_role;

-- realtime -----------------------------------------------------------------------
-- Supabase creates an empty publication called supabase_realtime; Postgres Changes
-- streams the tables added to it. Migrations add tables with a guarded
-- `alter publication supabase_realtime add table ...` (plan §8.4), so the same
-- migration runs here and on Supabase. The database is recreated on every reset,
-- so a plain guarded create is enough.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end
$$;
