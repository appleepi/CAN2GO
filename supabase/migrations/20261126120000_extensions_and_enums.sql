-- =============================================================================
-- Phase 0: extensions and enum types (plan §5, §8, §9)
--
-- Runs unchanged on Supabase and on the local test cluster
-- (scripts/db/local.sh applies supabase/tests/00_shim.sql first).
-- No tables yet: each later migration creates its tables with RLS enabled.
-- =============================================================================

-- gen_random_bytes() for order codes (C2G-XXXXXX, §8.1 step 10).
-- gen_random_uuid() is built into Postgres and needs no extension.
create extension if not exists pgcrypto with schema extensions;

-- Trigram index for menu search over dish names and descriptions (§5.2, §9).
create extension if not exists pg_trgm with schema extensions;

-- Who a signed-in user is in the app (§3, §9 profiles.role).
create type public.app_role as enum ('customer', 'staff', 'admin');

-- Order life cycle (§8.2). The words customers and staff see:
--   pending = Placed, processing = Preparing, ready = Ready for pickup,
--   completed = Picked up, cancelled = Cancelled.
-- completed and cancelled are final.
create type public.order_status as enum ('pending', 'processing', 'ready', 'completed', 'cancelled');

-- Ledger entry kinds (§5.7):
--   order_payment     money received for an order
--   credit_charge     the order total is put on the customer's account (no money moves)
--   credit_payment    money received toward the customer's balance
--   credit_adjustment admin only, plus or minus, with a required note
create type public.payment_kind as enum ('order_payment', 'credit_charge', 'credit_payment', 'credit_adjustment');

-- How the entry was settled (§5.7). Money methods: cash, gcash, maya, bank, other
-- (order_payment and credit_payment). "credit" is only for credit_charge and
-- "adjustment" only for credit_adjustment: no money moves for either. The
-- payments table (Phase 4) pins each kind to its methods with a CHECK constraint,
-- so every entry has a method and the reports can group by it.
create type public.payment_method as enum ('cash', 'gcash', 'maya', 'bank', 'other', 'credit', 'adjustment');

-- Why an order was cancelled (§5.5). "other" needs a note (checked in Phase 4).
create type public.cancel_reason as enum ('customer_request', 'sold_out', 'not_picked_up', 'canteen_closing', 'other');

-- "I am a..." at registration (§5.1): Student, Faculty or employee, Visitor.
create type public.customer_type as enum ('student', 'employee', 'visitor');

-- How the customer chose to pay at checkout (§5.3, §9 orders.payment_preference).
create type public.payment_preference as enum ('counter', 'credit');
