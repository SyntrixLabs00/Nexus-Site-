-- Nexus Sequence Labs — BTCPay payment-to-order integration
-- Apply to the DEV Supabase project before enabling the DEV webhook.

alter table public.customer_orders
  alter column customer_id drop not null;

alter table public.customer_orders
  add column if not exists buyer_email text,
  add column if not exists buyer_name text,
  add column if not exists shipping_address text,
  add column if not exists items_summary text,
  add column if not exists btcpay_invoice_id text;

create unique index if not exists customer_orders_btcpay_invoice_id_uidx
  on public.customer_orders (btcpay_invoice_id)
  where btcpay_invoice_id is not null;

drop policy if exists "Customers can view their own orders" on public.customer_orders;
create policy "Customers can view their own orders"
  on public.customer_orders for select to authenticated
  using (
    (select auth.uid()) = customer_id
    or lower(coalesce(buyer_email, '')) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
  );

create or replace function public.apply_btcpay_invoice_event(
  p_order_number text,
  p_invoice_id text,
  p_order_total numeric,
  p_currency text,
  p_order_status text,
  p_buyer_email text,
  p_buyer_name text,
  p_shipping_address text,
  p_items_summary text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_order_number is null or length(p_order_number) < 6 or length(p_order_number) > 80 then
    raise exception 'Invalid order number';
  end if;
  if p_invoice_id is null or length(p_invoice_id) < 1 or length(p_invoice_id) > 120 then
    raise exception 'Invalid invoice id';
  end if;
  if p_order_total is null or p_order_total <= 0 then
    raise exception 'Invalid order total';
  end if;
  if p_currency <> 'USD' then
    raise exception 'Unsupported currency';
  end if;
  if p_order_status not in ('pending', 'paid', 'cancelled') then
    raise exception 'Invalid order status';
  end if;
  if p_buyer_email is null or length(p_buyer_email) > 254 then
    raise exception 'Invalid buyer email';
  end if;

  insert into public.customer_orders (
    customer_id, order_number, order_total, currency, order_status,
    buyer_email, buyer_name, shipping_address, items_summary, btcpay_invoice_id
  ) values (
    null, p_order_number, p_order_total, p_currency, p_order_status,
    lower(p_buyer_email), p_buyer_name, p_shipping_address, p_items_summary, p_invoice_id
  )
  on conflict (order_number) do update set
    order_total = excluded.order_total,
    currency = excluded.currency,
    order_status = case
      when public.customer_orders.order_status = 'paid' then 'paid'
      else excluded.order_status
    end,
    buyer_email = excluded.buyer_email,
    buyer_name = excluded.buyer_name,
    shipping_address = excluded.shipping_address,
    items_summary = excluded.items_summary,
    btcpay_invoice_id = excluded.btcpay_invoice_id;
end;
$$;

revoke all on function public.apply_btcpay_invoice_event(
  text, text, numeric, text, text, text, text, text, text
) from public, anon, authenticated;

grant execute on function public.apply_btcpay_invoice_event(
  text, text, numeric, text, text, text, text, text, text
) to service_role;
