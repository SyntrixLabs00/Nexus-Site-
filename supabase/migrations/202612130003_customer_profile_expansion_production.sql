-- Nexus Sequence Labs — production customer profile expansion
-- Apply to Nexus-Customer-Platform after the account portal is staged for review.
-- Adds optional profile fields and ensures existing Auth users have a profile row.

alter table public.customer_profiles
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists phone text,
  add column if not exists organization text;

insert into public.customer_profiles (id, full_name)
select id, raw_user_meta_data ->> 'full_name'
from auth.users
on conflict (id) do nothing;

update public.customer_profiles
set first_name = coalesce(nullif(first_name, ''), nullif(split_part(trim(full_name), ' ', 1), '')),
    last_name = coalesce(nullif(last_name, ''), nullif(trim(substr(trim(full_name), length(split_part(trim(full_name), ' ', 1)) + 1)), ''))
where first_name is null or last_name is null;

comment on column public.customer_profiles.phone is 'Optional customer contact number for order-related support.';
comment on column public.customer_profiles.organization is 'Optional company or research organization name.';
