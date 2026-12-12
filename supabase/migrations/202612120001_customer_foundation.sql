-- Nexus Sequence Labs
-- Customer platform foundation
-- Migration: 202612120001_customer_foundation
-- Apply first to Nexus-Customer-Platform-DEV only.

create table if not exists public.customer_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_consent_events (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  opted_in boolean not null,
  consent_source text not null,
  consent_text_version text not null,
  recorded_at timestamptz not null default now()
);

create table if not exists public.customer_orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  order_number text not null unique,
  order_total numeric(12,2) not null check (order_total >= 0),
  currency text not null default 'USD',
  order_status text not null default 'pending'
    check (order_status in (
      'pending', 'paid', 'processing', 'shipped',
      'completed', 'cancelled', 'refunded'
    )),
  created_at timestamptz not null default now()
);

create table if not exists public.customer_rewards (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  reward_type text not null,
  reward_value numeric(12,2) not null check (reward_value >= 0),
  reward_status text not null default 'issued'
    check (reward_status in ('issued', 'redeemed', 'expired', 'cancelled')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz,
  redeemed_at timestamptz
);

create index if not exists marketing_consent_customer_recorded_idx
  on public.marketing_consent_events (customer_id, recorded_at desc);
create index if not exists customer_orders_customer_created_idx
  on public.customer_orders (customer_id, created_at desc);
create index if not exists customer_rewards_customer_issued_idx
  on public.customer_rewards (customer_id, issued_at desc);

alter table public.customer_profiles enable row level security;
alter table public.marketing_consent_events enable row level security;
alter table public.customer_orders enable row level security;
alter table public.customer_rewards enable row level security;

drop policy if exists "Customers can view their own profile" on public.customer_profiles;
create policy "Customers can view their own profile"
  on public.customer_profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Customers can update their own profile" on public.customer_profiles;
create policy "Customers can update their own profile"
  on public.customer_profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Customers can view their own consent history" on public.marketing_consent_events;
create policy "Customers can view their own consent history"
  on public.marketing_consent_events for select to authenticated
  using ((select auth.uid()) = customer_id);

drop policy if exists "Customers can record their own consent" on public.marketing_consent_events;
create policy "Customers can record their own consent"
  on public.marketing_consent_events for insert to authenticated
  with check ((select auth.uid()) = customer_id);

drop policy if exists "Customers can view their own orders" on public.customer_orders;
create policy "Customers can view their own orders"
  on public.customer_orders for select to authenticated
  using ((select auth.uid()) = customer_id);

drop policy if exists "Customers can view their own rewards" on public.customer_rewards;
create policy "Customers can view their own rewards"
  on public.customer_rewards for select to authenticated
  using ((select auth.uid()) = customer_id);

-- Explicit API grants: new tables are not granted automatically.
grant usage on schema public to authenticated;
grant select, update on public.customer_profiles to authenticated;
grant select, insert on public.marketing_consent_events to authenticated;
grant select on public.customer_orders to authenticated;
grant select on public.customer_rewards to authenticated;

-- Create a profile automatically for each newly registered Auth user.
create or replace function public.handle_new_customer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.customer_profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_customer() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_customer();
