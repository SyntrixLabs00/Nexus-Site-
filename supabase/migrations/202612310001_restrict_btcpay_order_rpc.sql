-- Restrict the SECURITY DEFINER BTCPay order RPC to the server-side service role.
-- The checkout Worker calls this function with SUPABASE_SERVICE_ROLE_KEY.
-- Never allow anon/authenticated clients to forge order status or invoice metadata.

REVOKE ALL ON FUNCTION public.apply_btcpay_invoice_event(
  text,
  text,
  numeric,
  text,
  text,
  text,
  text,
  text,
  text
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.apply_btcpay_invoice_event(
  text,
  text,
  numeric,
  text,
  text,
  text,
  text,
  text,
  text
) FROM anon, authenticated;

GRANT EXECUTE ON FUNCTION public.apply_btcpay_invoice_event(
  text,
  text,
  numeric,
  text,
  text,
  text,
  text,
  text,
  text
) TO service_role;
