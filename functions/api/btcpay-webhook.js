function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function equalConstantTime(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validSignature(raw, signature, secret) {
  if (!signature || !secret) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, raw));
  const hex = Array.from(digest).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  return equalConstantTime(String(signature).toLowerCase(), "sha256=" + hex);
}

function paymentEnvironment(request, env) {
  const configuredEnvironment = String(env.NSL_ENV || "").trim().toLowerCase();
  if (configuredEnvironment === "development" || configuredEnvironment === "production") return configuredEnvironment;
  if (configuredEnvironment) return "";
  const host = new URL(request.url).hostname.toLowerCase();
  if (host === "nexussequencelabs.com" || host === "www.nexussequencelabs.com") return "production";
  if (host.endsWith(".workers.dev") && host.includes("nexus-development")) return "development";
  return "";
}

function clean(value, max) {
  const text = String(value == null ? "" : value).trim();
  return text.length <= max ? text : text.slice(0, max);
}

export async function onRequestPost(context) {
  const env = context.env || {};
  if (!env.BTCPAY_WEBHOOK_SECRET || !env.BTCPAY_STORE_ID ||
      !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: "webhook_not_configured" }, 503);
  }

  let raw;
  try { raw = await context.request.arrayBuffer(); }
  catch (e) { return json({ error: "invalid_body" }, 400); }
  if (raw.byteLength < 1 || raw.byteLength > 65536) return json({ error: "invalid_body" }, 413);

  const signature = context.request.headers.get("BTCPay-Sig") || "";
  try {
    if (!(await validSignature(raw, signature, String(env.BTCPAY_WEBHOOK_SECRET)))) {
      return json({ error: "invalid_signature" }, 401);
    }
  } catch (e) {
    return json({ error: "signature_check_failed" }, 401);
  }

  let event;
  try { event = JSON.parse(new TextDecoder().decode(raw)); }
  catch (e) { return json({ error: "invalid_json" }, 400); }

  if (!event || event.storeId !== String(env.BTCPAY_STORE_ID)) {
    return json({ error: "store_mismatch" }, 403);
  }

  const environment = paymentEnvironment(context.request, env);
  if (!environment) return json({ error: "environment_not_configured" }, 503);
  const metadata = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  if (metadata.environment !== environment) return json({ ok: true, ignored: true }, 200);

  const statuses = {
    InvoiceReceivedPayment: "pending",
    InvoicePaymentSettled: "pending",
    InvoiceProcessing: "pending",
    InvoiceSettled: "paid",
    InvoiceExpired: "cancelled",
    InvoiceInvalid: "cancelled"
  };
  const status = statuses[event.type];
  if (!status) return json({ ok: true, ignored: true }, 200);

  const orderNumber = clean(metadata.orderId, 80);
  const buyerEmail = clean(metadata.buyerEmail, 254).toLowerCase();
  const buyerName = clean(metadata.buyerName, 120);
  const invoiceId = clean(event.invoiceId, 120);
  const totalText = clean(metadata.orderTotal, 24);
  const total = Number(totalText);

  if (!orderNumber || !invoiceId ||
      !/^[a-z0-9-]{6,80}$/i.test(orderNumber) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail) ||
      !Number.isFinite(total) || total <= 0 || totalText.length > 24) {
    return json({ error: "missing_order_metadata" }, 422);
  }

  const address = [
    clean(metadata.buyerAddress1, 120),
    clean(metadata.buyerCity, 60),
    clean(metadata.buyerState, 60),
    clean(metadata.buyerZip, 12),
    clean(metadata.buyerCountry, 2)
  ].filter(Boolean).join(", ");

  const base = String(env.SUPABASE_URL).replace(/\/$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY);
  let response;
  try {
    response = await fetch(base + "/rest/v1/rpc/apply_btcpay_invoice_event", {
      method: "POST",
      headers: {
        "apikey": serviceKey,
        "content-type": "application/json",
        "accept": "application/json"
      },
      body: JSON.stringify({
        p_order_number: orderNumber,
        p_invoice_id: invoiceId,
        p_order_total: total,
        p_currency: "USD",
        p_order_status: status,
        p_buyer_email: buyerEmail,
        p_buyer_name: buyerName,
        p_shipping_address: address,
        p_items_summary: clean(metadata.itemDesc, 400)
      })
    });
  } catch (e) {
    console.error("Supabase order write request failed");
    return json({ error: "order_write_failed" }, 502);
  }

  if (!response.ok) {
    console.error("Supabase order write rejected", response.status);
    return json({ error: "order_write_failed" }, 502);
  }
  return json({ ok: true }, 200);
}
