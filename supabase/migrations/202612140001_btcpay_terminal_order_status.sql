-- Keep BTCPay order status transitions monotonic.
-- Once an order is paid or cancelled, later webhook deliveries cannot change it.
-- A late payment after cancellation requires manual review rather than an automatic status reversal.

CREATE OR REPLACE FUNCTION public.apply_btcpay_invoice_event(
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
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF p_order_number IS NULL OR length(p_order_number) < 6 OR length(p_order_number) > 80 THEN
    RAISE EXCEPTION 'Invalid order number';
  END IF;
  IF p_invoice_id IS NULL OR length(p_invoice_id) < 1 OR length(p_invoice_id) > 120 THEN
    RAISE EXCEPTION 'Invalid invoice id';
  END IF;
  IF p_order_total IS NULL OR p_order_total <= 0 THEN
    RAISE EXCEPTION 'Invalid order total';
  END IF;
  IF p_currency IS NULL OR p_currency <> 'USD' THEN
    RAISE EXCEPTION 'Unsupported currency';
  END IF;
  IF p_order_status IS NULL OR p_order_status NOT IN ('pending', 'paid', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid order status';
  END IF;
  IF p_buyer_email IS NULL OR length(p_buyer_email) > 254 THEN
    RAISE EXCEPTION 'Invalid buyer email';
  END IF;

  INSERT INTO public.customer_orders AS existing (
    customer_id,
    order_number,
    order_total,
    currency,
    order_status,
    buyer_email,
    buyer_name,
    shipping_address,
    items_summary,
    btcpay_invoice_id
  )
  VALUES (
    NULL,
    p_order_number,
    p_order_total,
    p_currency,
    p_order_status,
    lower(p_buyer_email),
    p_buyer_name,
    p_shipping_address,
    p_items_summary,
    p_invoice_id
  )
  ON CONFLICT (order_number) DO UPDATE SET
    order_total = EXCLUDED.order_total,
    currency = EXCLUDED.currency,
    order_status = CASE
      WHEN existing.order_status IN ('paid', 'cancelled') THEN existing.order_status
      ELSE EXCLUDED.order_status
    END,
    buyer_email = EXCLUDED.buyer_email,
    buyer_name = EXCLUDED.buyer_name,
    shipping_address = EXCLUDED.shipping_address,
    items_summary = EXCLUDED.items_summary,
    btcpay_invoice_id = EXCLUDED.btcpay_invoice_id;
END;
$function$;
