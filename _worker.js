import { onRequestGet as checkoutGet, onRequestPost as checkoutPost } from "./functions/api/checkout.js";
import { onRequestPost as btcpayWebhookPost } from "./functions/api/btcpay-webhook.js";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, no-cache, must-revalidate, private",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer"
};

function json(data, status) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: JSON_HEADERS });
}

async function supabaseJson(url, key, bearer) {
  const response = await fetch(url, {
    headers: {
      "apikey": key,
      "authorization": "Bearer " + bearer,
      "accept": "application/json"
    }
  });
  if (!response.ok) throw new Error("Protected data request failed");
  return response.json();
}


async function verifiedAdmin(request, env) {
  const auth = request.headers.get("authorization") || "";
  const match = auth.match(new RegExp("^Bearer\\\\s+(.+)$", "i"));
  if (!match) return { error: json({ error: "Sign-in required." }, 401) };
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) return { error: json({ error: "Admin service is not configured yet." }, 503) };
  const base = env.SUPABASE_URL.replace(/\\/$/, "");
  let user;
  try { user = await supabaseJson(base + "/auth/v1/user", env.SUPABASE_PUBLISHABLE_KEY, match[1]); }
  catch (e) { return { error: json({ error: "Your session could not be verified. Please sign in again." }, 401) }; }
  if (!user || !user.id || !user.app_metadata || user.app_metadata.role !== "admin") return { error: json({ error: "Administrator permission required." }, 403) };
  return { base, serviceKey: env.SUPABASE_SERVICE_ROLE_KEY, user };
}

async function adminFulfillment(request, env) {
  const auth = await verifiedAdmin(request, env);
  if (auth.error) return auth.error;
  const headers = { apikey: auth.serviceKey, "content-type": "application/json", accept: "application/json" };
  if (request.method === "GET") {
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "A valid order ID is required." }, 400);
    const r = await fetch(auth.base + "/rest/v1/order_fulfillment_events?select=id,event_type,old_values,new_values,created_at,admin_user_id&order_id=eq." + encodeURIComponent(id) + "&order=created_at.desc&limit=50", { headers });
    if (!r.ok) return json({ error: "Fulfillment history could not be loaded." }, 502);
    return json({ events: await r.json() });
  }
  if (request.method === "POST") {
    let body;
    try { body = await request.json(); } catch (e) { return json({ error: "Invalid request body." }, 400); }
    const id = String(body.order_id || ""), status = String(body.fulfillment_status || "");
    const allowed = ["not_started", "processing", "shipped", "completed", "on_hold"];
    if (!/^[0-9a-f-]{36}$/i.test(id) || !allowed.includes(status)) return json({ error: "Invalid order or fulfillment status." }, 400);
    const carrier = String(body.shipping_carrier || ""), tracking = String(body.tracking_number || ""), notes = String(body.internal_notes || "");
    if (carrier.length > 120 || tracking.length > 160 || notes.length > 3000) return json({ error: "One or more fields exceed the allowed length." }, 400);
    const r = await fetch(auth.base + "/rest/v1/rpc/update_order_fulfillment", {
      method: "POST", headers,
      body: JSON.stringify({ p_order_id: id, p_admin_user_id: auth.user.id, p_fulfillment_status: status, p_shipping_carrier: carrier, p_tracking_number: tracking, p_internal_notes: notes })
    });
    if (!r.ok) return json({ error: "Fulfillment changes could not be saved. Confirm the DEV database migration has been applied." }, 502);
    return json({ order: await r.json() });
  }
  return json({ error: "Method not allowed." }, 405);
}
\nasync function adminData(request, env) {
  if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);
  const auth = request.headers.get("authorization") || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return json({ error: "Sign-in required." }, 401);
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: "Admin service is not configured yet." }, 503);
  }

  const base = env.SUPABASE_URL.replace(/\/$/, "");
  let user;
  try {
    user = await supabaseJson(base + "/auth/v1/user", env.SUPABASE_PUBLISHABLE_KEY, match[1]);
  } catch (e) {
    return json({ error: "Your session could not be verified. Please sign in again." }, 401);
  }

  // Administrator privilege must live in Supabase app_metadata, which customers cannot edit.
  if (!user || !user.id || !user.app_metadata || user.app_metadata.role !== "admin") {
    return json({ error: "Administrator permission required." }, 403);
  }

  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  // Supabase's new sb_secret_ keys are opaque API keys, not JWTs.
  // Send them only in the apikey header; do not use them as Bearer tokens.
  const headers = {
    "apikey": serviceKey,
    "accept": "application/json"
  };
  async function get(path) {
    const r = await fetch(base + path, { headers });
    if (!r.ok) throw new Error("Admin data query failed");
    return r.json();
  }

  try {
    const results = await Promise.all([
      get("/auth/v1/admin/users?page=1&per_page=100"),
      get("/rest/v1/customer_profiles?select=id,full_name,created_at,updated_at&order=created_at.desc&limit=100"),
      get("/rest/v1/customer_orders?select=id,customer_id,order_number,order_total,currency,order_status,fulfillment_status,shipping_carrier,tracking_number,internal_notes,updated_at,created_at,buyer_email,buyer_name,items_summary,shipping_address,btcpay_invoice_id&order=created_at.desc&limit=500"),
      get("/rest/v1/customer_rewards?select=id,customer_id,reward_type,reward_value,reward_status,issued_at,expires_at&order=issued_at.desc&limit=500"),
      get("/rest/v1/marketing_consent_events?select=id,customer_id,opted_in,consent_source,consent_text_version,recorded_at&order=recorded_at.desc&limit=1000")
    ]);
    const authUsers = Array.isArray(results[0].users) ? results[0].users : [];
    return json({
      users: authUsers.map(u => ({
        id: u.id,
        email: u.email || null,
        created_at: u.created_at || null,
        email_confirmed_at: u.email_confirmed_at || null,
        user_metadata: { full_name: u.user_metadata && u.user_metadata.full_name || null }
      })),
      profiles: results[1],
      orders: results[2],
      rewards: results[3],
      consents: results[4],
      limits: { customers: 100, orders: 500, rewards: 500, consentEvents: 1000 }
    });
  } catch (e) {
    return json({ error: "Customer records could not be loaded. Check the server configuration and database permissions." }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/btcpay/webhook") {
      if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
      return btcpayWebhookPost({ request, env });
    }
    if (url.pathname === "/api/checkout") {
      const context = { request, env };
      if (request.method === "GET") return checkoutGet(context);
      if (request.method === "POST") return checkoutPost(context);
      return json({ error: "Method not allowed." }, 405);
    }
    if (url.pathname === "/api/admin/data") return adminData(request, env);\n    if (url.pathname === "/api/admin/order-fulfillment") return adminFulfillment(request, env);
    if (url.pathname.startsWith("/api/admin/")) return json({ error: "Not found." }, 404);
    return env.ASSETS.fetch(request);
  }
};
