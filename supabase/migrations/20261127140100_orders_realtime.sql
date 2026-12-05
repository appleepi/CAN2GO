-- =============================================================================
-- Phase 3: Realtime for orders and notifications (plan §8.4, §9 rule 6)
--
-- Supabase Realtime (Postgres Changes) streams the rows of the tables in the
-- supabase_realtime publication. RLS decides which rows each subscriber gets:
-- a customer receives changes to their own orders and notifications only;
-- staff receive every order (the board, Phase 4) and no one's notifications.
--
-- Guarded, so it runs on Supabase (where the publication exists) and on the
-- local test cluster (the shim creates an empty one), and twice without error.
-- Nothing in the realtime schema is touched (BUILD_ENV rule 3).
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'supabase_realtime publication not found; skipping (Realtime is off for this database)';
    return;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end
$$;
