import { dollars, quote } from "./order.js";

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
  return !!(env.BTCPAY_STORE_ID && env.BTCPAY_API_KEY);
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

function allowed(request) {
  const origin = request.headers.get("origin") || "";
  if (!origin) return true;
  let host = "";
  try { host = new URL(origin).hostname; } catch (e) { return false; }
  if (host === "nexussequencelabs.com" || host === "www.nexussequencelabs.com") return true;
  return (host.endsWith(".pages.dev") || host.endsWith(".workers.dev")) && host.toLowerCase().indexOf("nexus") !== -1;
}

function stateCode(value) {
  const t = String(value || "").trim().replace(/\./g, "");
  if (/^[A-Za-z]{2}$/.test(t) && STATES[t.toUpperCase()]) return t.toUpperCase();
  const lower = t.toLowerCase();
  return Object.keys(STATES).find(function (code) { return STATES[code].toLowerCase() === lower; }) || "";
}

function clean(value, min, max) {
  const text = String(value || "").trim();
  if (text.length < min || text.length > max || /[<>]/.test(text)) return "";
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
  return json({ enabled: configured(context.env) }, 200);
}

export async function onRequestPost(context) {
  if (!allowed(context.request)) return json({ error: "checkout_failed" }, 403);
  if (!configured(context.env)) return json({ error: "not_configured" }, 503);
  const environment = paymentEnvironment(context.request, context.env);
  if (!environment) return json({ error: "environment_not_configured" }, 503);

  let body;
  try { body = await context.request.json(); } catch (e) { return json({ error: "bad_cart" }, 400); }
  if (!body || typeof body !== "object") return json({ error: "bad_cart" }, 400);

  const priced = quote(body.items, body.code, new Date());
  if (!priced.ok) return json({ error: priced.error }, 400);
  const who = customer(body);
  if (!who) return json({ error: "bad_address" }, 400);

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
      environment: environment,
      orderId: orderId,
      itemDesc: itemDesc.slice(0, 400),
      productSubtotal: dollars(priced.sub),
      discount: dollars(priced.discount),
      shippingAndHandling: dollars(priced.ship + priced.hand),
      orderTotal: dollars(priced.total),
      buyerName: who.name,
      buyerEmail: who.email,
      buyerAddress1: who.addr,
      buyerCity: who.city,
      buyerState: who.state,
      buyerZip: who.zip,
      buyerCountry: "US"
    },
    checkout: {
      redirectURL: new URL(context.request.url).origin + "/shop/received/",
      expirationMinutes: 60,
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
    if (!response.ok) {
      const raw = await response.text().catch(function () { return ""; });
      console.error("BTCPay invoice request failed", response.status, raw.slice(0, 1200));
      let detail = "BTCPay rejected the invoice request.";
      try {
        const parsed = JSON.parse(raw);
        detail = String(parsed.message || parsed.error || parsed.detail || detail);
      } catch (e) {}
      detail = detail.replace(/[<>\r\n]/g, " ").replace(/(?:token|authorization|api[_ -]?key)\s*[:=]?\s*\S+/ig, "[redacted]").slice(0, 220);
      return json({ error: "btcpay_rejected", status: response.status, detail: detail }, 502);
    }
    result = await response.json();
  } catch (e) {
    const message = String(e && e.message ? e.message : "unknown").replace(/[<>\r\n]/g, " ").slice(0, 180);
    console.error("BTCPay invoice request exception", message);
    return json({ error: "checkout_exception", detail: message }, 502);
  }

  const link = checkoutLink(result && result.checkoutLink);
  if (!link) {
    console.error("BTCPay invoice response missing valid checkoutLink", JSON.stringify(result || {}).slice(0, 1200));
    return json({ error: "invalid_btcpay_response" }, 502);
  }
  return json({ checkoutLink: link, total: dollars(priced.total) }, 200);
}
