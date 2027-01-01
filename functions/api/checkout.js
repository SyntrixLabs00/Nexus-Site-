import { dollars, quote } from "./order.js";
import { sendOwnerAlert } from "./order-alerts.js";
import { readPersistedOrderStatus } from "./order-state.js";

const BTCPAY = "https://btcpay.nexussequencelabs.com";

const STATES = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana",
  ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada",
  NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
  WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  AA: "Armed Forces Americas", AE: "Armed Forces Europe", AP: "Armed Forces Pacific",
  AS: "American Samoa", GU: "Guam", MP: "Northern Mariana Islands", PR: "Puerto Rico",
  VI: "U.S. Virgin Islands"
};

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function configured(env) {
  // Do not advertise checkout as available unless invoice creation, webhook
  // verification, order persistence, and abuse limiting are all configured.
  return !!(
    env.BTCPAY_STORE_ID &&
    env.BTCPAY_API_KEY &&
    env.BTCPAY_WEBHOOK_SECRET &&
    env.SUPABASE_URL &&
    env.SUPABASE_SERVICE_ROLE_KEY &&
    env.CHECKOUT_LIMITER &&
    typeof env.CHECKOUT_LIMITER.limit === "function"
  );
}

// Enable only after the Monero plugin, node, wallet, and store payment method
// are configured and confirmed healthy in BTCPay Server.
function moneroConfigured(env) {
  return String(env.BTCPAY_XMR_ENABLED || "").toLowerCase() === "true";
}

const ALLOWED_CHECKOUT_ORIGINS = new Set([
  "https://nexussequencelabs.com",
  "https://www.nexussequencelabs.com"
]);

function allowed(request) {
  // Require both the browser Origin and the actual request host to be canonical.
  // This prevents direct calls through the public workers.dev hostname even if
  // a non-browser client forges an approved Origin header.
  const origin = request.headers.get("origin") || "";
  let requestOrigin = "";
  try {
    requestOrigin = new URL(request.url).origin;
  } catch (e) {
    return false;
  }
  return ALLOWED_CHECKOUT_ORIGINS.has(origin) && origin === requestOrigin;
}

function stateCode(value) {
  const t = String(value || "").trim().replace(/\./g, "");
  if (/^[A-Za-z]{2}$/.test(t) && STATES[t.toUpperCase()]) return t.toUpperCase();
  const lower = t.toLowerCase();
  return Object.keys(STATES).find(function (code) { return STATES[code].toLowerCase() === lower; }) || "";
}

function clean(value, min, max) {
  const text = String(value || "").trim();
  if (text.length < min || text.length > max || /[<>\u0000-\u001F\u007F]/.test(text)) return "";
  return text;
}

function customer(body) {
  const name = clean(body.name, 2, 80);
  const email = clean(body.email, 6, 80);
  const addr = clean(body.addr, 5, 120);
  const city = clean(body.city, 2, 60);
  const state = stateCode(body.state);
  const zip = String(body.zip || "").trim();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (!addr || !/\d/.test(addr) || !city || !state) return null;
  if (!/^\d{5}(-\d{4})?$/.test(zip)) return null;
  return { name: name, email: email, addr: addr, city: city, state: state, zip: zip };
}

function checkoutLink(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "btcpay.nexussequencelabs.com" ? u.toString() : "";
  } catch (e) {
    return "";
  }
}

export async function onRequestGet(context) {
  return json({ enabled: configured(context.env), moneroEnabled: configured(context.env) && moneroConfigured(context.env) }, 200);
}

export async function onRequestPost(context) {
  if (!allowed(context.request)) return json({ error: "checkout_failed" }, 403);
  if (!configured(context.env)) return json({ error: "not_configured" }, 503);

  // Cloudflare sets CF-Connecting-IP at the edge. This is a short-window
  // abuse brake; Cloudflare's built-in limiter is approximate and per location.
  const clientIp = context.request.headers.get("CF-Connecting-IP");
  if (!clientIp) return json({ error: "checkout_unavailable" }, 503);
  try {
    const limit = await context.env.CHECKOUT_LIMITER.limit({ key: clientIp });
    if (!limit.success) return json({ error: "rate_limited" }, 429);
  } catch (error) {
    // Fail closed if the limiter binding is unavailable or errors.
    console.error("Checkout rate limiter unavailable:", error && error.message || String(error));
    return json({ error: "checkout_unavailable" }, 503);
  }

  const declaredLength = Number(context.request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > 16384) return json({ error: "bad_cart" }, 413);
  let body;
  try {
    const raw = await context.request.text();
    if (raw.length > 16384) return json({ error: "bad_cart" }, 413);
    body = JSON.parse(raw);
  } catch (e) { return json({ error: "bad_cart" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "bad_cart" }, 400);

  if (body.ruo !== true) return json({ error: "research_ack_required" }, 400);

  const priced = quote(body.items, body.code, new Date());
  if (!priced.ok) return json({ error: priced.error }, 400);
  const who = customer(body);
  if (!who) return json({ error: "bad_address" }, 400);

  // Verify order persistence is configured before creating an external payment invoice.
  const supabaseUrl = String(context.env.SUPABASE_URL || "").replace(/\/$/, "");
  const serviceKey = String(context.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceKey) return json({ error: "not_configured" }, 503);
  try {
    const parsedSupabaseUrl = new URL(supabaseUrl);
    if (parsedSupabaseUrl.protocol !== "https:" || parsedSupabaseUrl.username || parsedSupabaseUrl.password || parsedSupabaseUrl.search || parsedSupabaseUrl.hash) return json({ error: "not_configured" }, 503);
  } catch (e) {
    return json({ error: "not_configured" }, 503);
  }

  const store = String(context.env.BTCPAY_STORE_ID).trim();
  if (!/^[A-Za-z0-9]+$/.test(store)) return json({ error: "not_configured" }, 503);

  const orderId = "nsl-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  const itemDesc = priced.lines.map(function (line) {
    return line.qty + " x " + line.name + " " + line.size;
  }).join(", ");

  const payload = {
    amount: dollars(priced.total),
    currency: "USD",
    metadata: {
      orderId: orderId,
      itemDesc: itemDesc.slice(0, 400),
      buyerName: who.name,
      buyerEmail: who.email,
      buyerAddress1: who.addr,
      buyerCity: who.city,
      buyerState: who.state,
      buyerZip: who.zip,
      buyerCountry: "US"
    },
    checkout: {
      redirectURL: "https://nexussequencelabs.com/shop/received/",
      expirationMinutes: 60,
      paymentMethods: moneroConfigured(context.env) ? ["BTC-CHAIN", "XMR-CHAIN"] : ["BTC-CHAIN"]
    }
  };

  let result;
  try {
    const response = await fetch(BTCPAY + "/api/v1/stores/" + encodeURIComponent(store) + "/invoices", {
      method: "POST",
      headers: {
        "authorization": "token " + String(context.env.BTCPAY_API_KEY).trim(),
        "content-type": "application/json",
        "accept": "application/json"
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) return json({ error: "checkout_failed" }, 502);
    result = await response.json();
  } catch (e) {
    return json({ error: "checkout_failed" }, 502);
  }

  const link = checkoutLink(result && result.checkoutLink);
  const invoiceId = String(result && result.id || "").trim();
  if (!link || !invoiceId || invoiceId.length > 120) return json({ error: "checkout_failed" }, 502);

  const shippingAddress = [who.addr, who.city, who.state + " " + who.zip, "US"].join(", ");

  let orderPersisted = false;
  try {
    const saved = await fetch(supabaseUrl + "/rest/v1/rpc/apply_btcpay_invoice_event", {
      method: "POST",
      headers: {
        "apikey": serviceKey,
        "authorization": "Bearer " + serviceKey,
        "content-type": "application/json",
        "accept": "application/json"
      },
      body: JSON.stringify({
        p_order_number: orderId,
        p_invoice_id: invoiceId,
        p_order_total: dollars(priced.total),
        p_currency: "USD",
        p_order_status: "pending",
        p_buyer_email: who.email,
        p_buyer_name: who.name,
        p_shipping_address: shippingAddress,
        p_items_summary: itemDesc.slice(0, 1000)
      }),
      signal: AbortSignal.timeout(10000)
    });
    orderPersisted = saved.ok;
  } catch (error) {
    console.error("Order persistence request failed:", error && error.message || String(error));
  }

  // A timed-out RPC may still have committed. Confirm by invoice ID before
  // treating the order as lost or asking the customer to retry checkout.
  if (!orderPersisted) {
    try {
      await readPersistedOrderStatus(context.env, invoiceId);
      orderPersisted = true;
    } catch (error) {
      console.error("Order persistence could not be confirmed:", error && error.message || String(error));
    }
  }

  if (!orderPersisted) {
    await sendOwnerAlert(context.env, "URGENT — unlinked BTCPay invoice " + orderId, [
      "Event: BTCPay invoice was created but the Nexus order record could not be confirmed.",
      "Order reference: " + orderId,
      "Total: $" + dollars(priced.total) + " USD",
      "Customer: " + who.name,
      "Customer email: " + who.email,
      "Items: " + itemDesc,
      "Invoice requires manual reconciliation. Do not fulfill unless the order and payment are verified.",
      "BTCPay invoice: " + invoiceId
    ]);
    return json({ error: "order_record_failed" }, 502);
  }

  let persistedStatus = "unknown";
  try {
    persistedStatus = await readPersistedOrderStatus(context.env, invoiceId);
  } catch (error) {
    console.error("New order status verification failed:", error && error.message || String(error));
  }

  const statusLabel = persistedStatus === "paid" ? "PAID — verify fulfillment"
    : persistedStatus === "cancelled" ? "CANCELLED / EXPIRED — verify payment history"
    : persistedStatus === "pending" ? "Awaiting payment"
    : "STATUS COULD NOT BE VERIFIED — manual review required";

  await sendOwnerAlert(context.env, "New NSL order " + orderId, [
    "Event: New order created",
    "Order: " + orderId,
    "Total: $" + dollars(priced.total) + " USD",
    "Customer: " + who.name,
    "Customer email: " + who.email,
    "Items: " + itemDesc,
    "Payment status: " + statusLabel,
    "BTCPay invoice: " + invoiceId
  ]);

  return json({ checkoutLink: link, total: dollars(priced.total), orderNumber: orderId }, 200);
}
