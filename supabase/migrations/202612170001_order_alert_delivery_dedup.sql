-- Durable idempotency for administrative BTCPay order alerts.
-- A single row per invoice + alert category suppresses duplicate BTCPay webhook deliveries.

CREATE TABLE IF NOT EXISTS public.order_alert_deliveries (
  invoice_id text NOT NULL,
  alert_type text NOT NULL CHECK (alert_type IN ('paid', 'expired', 'review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (invoice_id, alert_type)
);

ALTER TABLE public.order_alert_deliveries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.order_alert_deliveries FROM anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.order_alert_deliveries TO service_role;
