-- BBC Cafe (D-108): the business that uses CAN2GO is BBC Cafeteria – CSU Main.
--
-- The settings row is created by 20261127120000_menu_and_settings.sql with the
-- generic demo name. This moves the column defaults to the cafe's name and
-- renames the row only while it still holds the untouched demo values, so a
-- name or counter an admin already typed in Settings is never overwritten.
-- No new table, function, grant or policy.

alter table public.settings
  alter column canteen_name set default 'BBC Cafeteria – CSU Main',
  alter column pickup_counter set default 'Pickup counter';

update public.settings
   set canteen_name = 'BBC Cafeteria – CSU Main'
 where canteen_name = 'CAN2GO Demo Canteen';

update public.settings
   set pickup_counter = 'Pickup counter'
 where pickup_counter = 'Pickup counter, main canteen';
