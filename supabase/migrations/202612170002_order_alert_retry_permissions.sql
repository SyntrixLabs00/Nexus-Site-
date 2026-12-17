-- Allow failed Telegram webhook alerts to release their deduplication claim.
-- BTCPay can then retry the webhook and the alert can be attempted again.
GRANT DELETE ON TABLE public.order_alert_deliveries TO service_role;
