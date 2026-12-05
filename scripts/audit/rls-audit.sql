-- =============================================================================
-- CAN2GO RLS and privilege audit (NFR-02, plan §12, Phase 7). Read-only: it
-- only SELECTs from the system catalogs. Run it on the local test database or
-- on a real project:
--
--   npm run audit:rls                                  local test DB (scripts/db/local.sh)
--   DATABASE_URL=postgresql://... npm run audit:rls    any database (the connection
--                                                      string from the Supabase dashboard)
--   or paste this file into the Supabase SQL editor.
--
-- What a clean result looks like:
--   1. every table in public has rls_enabled = t and at least one policy;
--   2. anon_grants is "-" everywhere (visitors read the menu through functions);
--      authenticated has SELECT plus a few column UPDATEs on its own rows
--      (profiles.full_name; customers full_name/mobile/student_no; notifications.read_at);
--   3. no views;
--   4. every function has a fixed search_path (section 6 is empty);
--   5. anon can execute only the menu / canteen-status functions and helpers;
--   6. only orders and notifications are in the supabase_realtime publication;
--   7. one bucket, menu-photos, public to read, admin-only writes (section 3).
-- tests/db/07_hardening.test.ts fails when any of these is broken.
-- =============================================================================

\echo '== 1. Tables in public: RLS on/off, policy count, grants to anon and authenticated'
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced,
       (select count(*) from pg_policy pol where pol.polrelid = c.oid) as policies,
       coalesce((select string_agg(privilege_type, ',' order by privilege_type)
                 from information_schema.role_table_grants g
                 where g.table_schema = 'public' and g.table_name = c.relname and g.grantee = 'anon'), '-') as anon_grants,
       coalesce((select string_agg(privilege_type, ',' order by privilege_type)
                 from information_schema.role_table_grants g
                 where g.table_schema = 'public' and g.table_name = c.relname and g.grantee = 'authenticated'), '-') as authenticated_grants,
       coalesce((select string_agg(distinct column_name || ':' || privilege_type, ', ')
                 from information_schema.column_privileges cp
                 where cp.table_schema = 'public' and cp.table_name = c.relname and cp.grantee = 'authenticated'
                   and not exists (select 1 from information_schema.role_table_grants g
                                   where g.table_schema = 'public' and g.table_name = c.relname
                                     and g.grantee = 'authenticated' and g.privilege_type = cp.privilege_type)), '-')
         as authenticated_column_grants
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
order by c.relname;

\echo '== 2. Views in public (should be none, or security_invoker)'
select c.relname as view_name, c.relkind, c.reloptions
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('v', 'm')
order by c.relname;

\echo '== 3. Policies (table, name, command, roles, USING, WITH CHECK)'
select schemaname, tablename, policyname, cmd, roles::text as roles,
       qual as using_expr, with_check as with_check_expr
from pg_policies
where schemaname in ('public', 'storage')
order by schemaname, tablename, policyname;

\echo '== 4. SECURITY DEFINER functions: search_path and EXECUTE grants'
select p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       coalesce(array_to_string(p.proconfig, ' '), '(none: mutable search_path!)') as config,
       has_function_privilege('anon', p.oid, 'execute') as anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
order by anon_can_execute desc, authenticated_can_execute desc, p.proname;

\echo '== 5. Other public functions anon can execute (SECURITY INVOKER)'
select p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       coalesce(array_to_string(p.proconfig, ' '), '(none)') as config
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and not p.prosecdef
  and has_function_privilege('anon', p.oid, 'execute')
order by p.proname;

\echo '== 6. Functions in public without a fixed search_path (should be none)'
select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as arguments
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
left join pg_depend d on d.objid = p.oid and d.deptype = 'e'
where n.nspname = 'public' and d.objid is null
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')
order by p.proname;

\echo '== 7. Realtime publication (should be: notifications, orders)'
select pubname, schemaname, tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename;

\echo '== 8. Storage buckets (public flag)'
select id, name, public from storage.buckets order by id;
