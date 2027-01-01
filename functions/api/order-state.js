export async function readPersistedOrderStatus(env, invoiceId) {
  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceKey) throw new Error("Order database is not configured");

  const params = new URLSearchParams({
    btcpay_invoice_id: "eq." + invoiceId,
    select: "order_status",
    limit: "1"
  });
  const response = await fetch(supabaseUrl + "/rest/v1/customer_orders?" + params.toString(), {
    method: "GET",
    headers: {
      "apikey": serviceKey,
      "authorization": "Bearer " + serviceKey,
      "accept": "application/json"
    },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error("Persisted order status lookup failed (" + response.status + ")");
  const rows = await response.json();
  const status = Array.isArray(rows) && rows[0] ? String(rows[0].order_status || "").toLowerCase() : "";
  if (!["pending", "paid", "cancelled"].includes(status)) throw new Error("Persisted order status is missing or invalid");
  return status;
}
