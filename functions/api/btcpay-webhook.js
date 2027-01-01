import { sendOwnerAlert, claimOrderAlert, releaseOrderAlert } from "./order-alerts.js";
import { readPersistedOrderStatus } from "./order-state.js";

const BTCPAY = "https://btcpay.nexussequencelabs.com";

function response(status, body) {
  return new Response(body || "", { status: status, headers: { "cache-control": "no-store" } });
}

function hex(bytes) {
  return Array.from(new Uint8Array(bytes)).map(function (b) {
    return b.toString(16).padStart(2, "0");
  }).join("");
}

async function validSignature(raw, secret, supplied) {
  if (!secret || !supplied) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const digest = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const received = String(supplied).trim().replace(/^sha256=/i, "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(received)) return false;
  let mismatch = 0;
  for (let i = 0; i < digest.length; i++) mismatch |= digest.charCodeAt(i) ^ received.charCodeAt(i);
  return mismatch === 0;
}

export async function onRequestPost(context) {
  const env = context.env;
  const declaredLength = Number(context.request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > 65536) return response(413, "Payload too large");
  const raw = await context.request.text();
  // BTCPay invoice events are small JSON documents; cap the body before HMAC work.
  if (raw.length > 65536) return response(413, "Payload too large");
  const signature = context.request.headers.get("BTCPay-Sig") ||
    context.request.headers.get("x-btcpay-sig") || "";
  if (!await validSignature(raw, String(env.BTCPAY_WEBHOOK_SECRET || ""), signature)) {
    return response(401, "Invalid signature");
  }

  let event;
  try { event = JSON.parse(raw); } catch (e) { return response(400, "Invalid JSON"); }
  const eventType = String(event && event.type || "");
  const invoiceId = String(event && event.invoiceId || "").trim();
  const storeId = String(event && event.storeId || "").trim();
  const supportedEvents = [
    "InvoiceProcessing", "InvoiceReceivedPayment", "InvoicePaymentSettled",
    "InvoiceSettled", "InvoiceExpired", "InvoiceInvalid"
  ];
  if (!invoiceId || !storeId || storeId !== String(env.BTCPAY_STORE_ID || "").trim()) {
    return response(400, "Invalid invoice event");
  }
  if (!supportedEvents.includes(eventType)) return response(200, "Event ignored");

  let invoiceResponse;
  try {
    invoiceResponse = await fetch(
      BTCPAY + "/api/v1/invoices/" + encodeURIComponent(invoiceId),
      {
        headers: {
          "authorization": "token " + String(env.BTCPAY_API_KEY || "").trim(),
          "accept": "application/json"
        },
        signal: AbortSignal.timeout(10000)
      }
    );
  } catch (e) {
    return response(502, "Invoice lookup failed");
  }
  if (!invoiceResponse.ok) return response(502, "Invoice lookup failed");

  let invoice;
  try { invoice = await invoiceResponse.json(); } catch (e) { return response(502, "Invalid invoice response"); }
  if (String(invoice && invoice.id || "") !== invoiceId) return response(400, "Invoice mismatch");

  const invoiceStatus = String(invoice && invoice.status || "").toLowerCase();
  const additionalStatus = String(invoice && invoice.additionalStatus || "").toLowerCase();
  let orderStatus = "pending";
  if (invoiceStatus === "settled" && (!additionalStatus || additionalStatus === "none")) {
    orderStatus = "paid";
  } else if (invoiceStatus === "expired" && (!additionalStatus || additionalStatus === "none")) {
    orderStatus = "cancelled";
  }
  // Late, partial, overpaid, and invalid invoices remain pending for manual review.

  const metadata = invoice && invoice.metadata || {};
  const orderNumber = String(metadata.orderId || "").trim();
  const email = String(metadata.buyerEmail || "").trim();
  const name = String(metadata.buyerName || "").trim();
  const address = [
    metadata.buyerAddress1,
    metadata.buyerCity,
    [metadata.buyerState, metadata.buyerZip].filter(Boolean).join(" "),
    metadata.buyerCountry || "US"
  ].filter(Boolean).join(", ");
  const total = Number(invoice && invoice.amount);
  const currency = String(invoice && invoice.currency || "").toUpperCase();
  const items = String(metadata.itemDesc || "").trim();
  if (!orderNumber || !email || !Number.isFinite(total) || total <= 0 || currency !== "USD") {
    return response(400, "Invoice metadata incomplete");
  }

  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceKey) return response(503, "Order database unavailable");

  let saved;
  try {
    saved = await fetch(supabaseUrl + "/rest/v1/rpc/apply_btcpay_invoice_event", {
      method: "POST",
      headers: {
        "apikey": serviceKey,
        "authorization": "Bearer " + serviceKey,
        "content-type": "application/json",
        "accept": "application/json"
      },
      body: JSON.stringify({
        p_order_number: orderNumber,
        p_invoice_id: invoiceId,
        p_order_total: total,
        p_currency: currency,
        p_order_status: orderStatus,
        p_buyer_email: email,
        p_buyer_name: name,
        p_shipping_address: address,
        p_items_summary: items
      }),
      signal: AbortSignal.timeout(10000)
    });
  } catch (e) {
    return response(502, "Order update failed");
  }
  if (!saved.ok) return response(502, "Order update failed");

  // The database function deliberately preserves terminal order states. Read
  // the committed state back before choosing an alert so a late settlement
  // cannot be reported as paid when the order was already cancelled (or vice versa).
  let persistedStatus;
  try {
    persistedStatus = await readPersistedOrderStatus(env, invoiceId);
  } catch (error) {
    console.error("Persisted order status verification failed:", error && error.message || String(error));
    return response(502, "Order status verification failed");
  }

  const terminalConflict = (persistedStatus === "paid" || persistedStatus === "cancelled") &&
    persistedStatus !== orderStatus;
  const reviewNeeded = terminalConflict || (persistedStatus === "pending" &&
    (eventType === "InvoiceInvalid" || ["paidlate", "paidpartial", "paidover", "marked"].includes(additionalStatus)));
  let alertType = "";
  let alertSubject = "";
  let alertDetails = [];
  if (persistedStatus === "paid" && orderStatus === "paid" && eventType === "InvoiceSettled") {
    alertType = "paid";
    alertSubject = "Payment received — NSL order " + orderNumber;
    alertDetails = [
      "Event: Payment settled",
      "Order: " + orderNumber,
      "Total: $" + total.toFixed(2) + " " + currency,
      "Customer: " + name,
      "Customer email: " + email,
      "Items: " + items,
      "Payment status: PAID",
      "BTCPay invoice: " + invoiceId
    ];
  } else if (persistedStatus === "cancelled" && orderStatus === "cancelled" && eventType === "InvoiceExpired") {
    alertType = "expired";
    alertSubject = "Payment expired — NSL order " + orderNumber;
    alertDetails = [
      "Event: Invoice expired",
      "Order: " + orderNumber,
      "Total: $" + total.toFixed(2) + " " + currency,
      "Customer: " + name,
      "Customer email: " + email,
      "Items: " + items,
      "Payment status: CANCELLED / EXPIRED",
      "BTCPay invoice: " + invoiceId
    ];
  } else if (reviewNeeded) {
    alertType = "review";
    alertSubject = "Payment needs review — NSL order " + orderNumber;
    alertDetails = [
      "Event: Payment requires manual review",
      "Order: " + orderNumber,
      "Total: $" + total.toFixed(2) + " " + currency,
      "Customer: " + name,
      "Customer email: " + email,
      "Items: " + items,
      "Invoice status: " + invoiceStatus,
      "Additional status: " + (additionalStatus || "none"),
      "Persisted order status: " + persistedStatus,
      terminalConflict ? "WARNING: BTCPay state conflicts with the terminal order state; do not fulfill automatically." : "",
      "BTCPay invoice: " + invoiceId
    ];
  }

  if (alertType) {
    let claimed = false;
    try {
      claimed = await claimOrderAlert(env, invoiceId, alertType);
    } catch (error) {
      console.error("Order alert deduplication failed:", error && error.message || String(error));
      return response(502, "Order alert reservation failed");
    }
    if (claimed) {
      const delivery = await sendOwnerAlert(env, alertSubject, alertDetails);
      if (!delivery.telegramSent) {
        try {
          await releaseOrderAlert(env, invoiceId, alertType);
        } catch (error) {
          console.error("Failed to release Telegram alert reservation:", error && error.message || String(error));
        }
        return response(502, "Telegram alert delivery failed; BTCPay may retry");
      }
    } else {
      console.log("Duplicate order alert suppressed:", alertType, invoiceId);
    }
  }
  return response(200, "Order updated");
}
