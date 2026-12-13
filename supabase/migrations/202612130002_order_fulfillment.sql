-- Nexus Sequence Labs — separate order fulfillment controls and immutable admin audit history.
alter table public.customer_orders
  add column if not exists fulfillment_status text not null default 'not_started',
  add column if not exists shipping_carrier text,
  add column if not exists tracking_number text,
  add column if not exists internal_notes text,
  add column if not exists updated_at timestamptz not null default now();

alter table public.customer_orders
  drop constraint if exists customer_orders_fulfillment_status_check;
alter table public.customer_orders
  add constraint customer_orders_fulfillment_status_check
  check (fulfillment_status in ('not_started','processing','shipped','completed','on_hold'));

create table if not exists public.order_fulfillment_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.customer_orders(id) on delete cascade,
  admin_user_id uuid references auth.users(id) on delete set null,
  event_type text not null default 'fulfillment_updated',
  old_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists order_fulfillment_events_order_created_idx
  on public.order_fulfillment_events(order_id, created_at desc);

alter table public.order_fulfillment_events enable row level security;
revoke all on public.order_fulfillment_events from public, anon, authenticated;
grant select, insert on public.order_fulfillment_events to service_role;

create or replace function public.update_order_fulfillment(
  p_order_id uuid,
  p_admin_user_id uuid,
  p_fulfillment_status text,
  p_shipping_carrier text,
  p_tracking_number text,
  p_internal_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old public.customer_orders%rowtype;
  v_new public.customer_orders%rowtype;
begin
  if p_admin_user_id is null then raise exception 'Administrator identity required'; end if;
  if p_fulfillment_status not in ('not_started','processing','shipped','completed','on_hold') then
    raise exception 'Invalid fulfillment status';
  end if;
  if length(coalesce(p_shipping_carrier,'')) > 120 then raise exception 'Carrier is too long'; end if;
  if length(coalesce(p_tracking_number,'')) > 160 then raise exception 'Tracking number is too long'; end if;
  if length(coalesce(p_internal_notes,'')) > 3000 then raise exception 'Internal notes are too long'; end if;

  select * into v_old from public.customer_orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  update public.customer_orders
  set fulfillment_status = p_fulfillment_status,
      shipping_carrier = nullif(trim(coalesce(p_shipping_carrier,'')), ''),
      tracking_number = nullif(trim(coalesce(p_tracking_number,'')), ''),
      internal_notes = nullif(trim(coalesce(p_internal_notes,'')), ''),
      updated_at = now()
  where id = p_order_id
  returning * into v_new;

  if row(v_old.fulfillment_status,v_old.shipping_carrier,v_old.tracking_number,v_old.internal_notes)
     is distinct from
     row(v_new.fulfillment_status,v_new.shipping_carrier,v_new.tracking_number,v_new.internal_notes) then
    insert into public.order_fulfillment_events(order_id,admin_user_id,event_type,old_values,new_values)
    values (
      p_order_id,p_admin_user_id,'fulfillment_updated',
      jsonb_build_object('fulfillment_status',v_old.fulfillment_status,'shipping_carrier',v_old.shipping_carrier,'tracking_number',v_old.tracking_number,'internal_notes',v_old.internal_notes),
      jsonb_build_object('fulfillment_status',v_new.fulfillment_status,'shipping_carrier',v_new.shipping_carrier,'tracking_number',v_new.tracking_number,'internal_notes',v_new.internal_notes)
    );
  end if;

  return jsonb_build_object(
    'id',v_new.id,'fulfillment_status',v_new.fulfillment_status,
    'shipping_carrier',v_new.shipping_carrier,'tracking_number',v_new.tracking_number,
    'internal_notes',v_new.internal_notes,'updated_at',v_new.updated_at
  );
end;
$$;

revoke all on function public.update_order_fulfillment(uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.update_order_fulfillment(uuid,uuid,text,text,text,text) to service_role;
