import { onRequestGet, onRequestPost } from "./functions/api/checkout.js";
import { onRequestPost as onBtcpayWebhook } from "./functions/api/btcpay-webhook.js";
import { onRequestPost as onTelegramSupport } from "./functions/api/telegram-support.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

// Apply the same baseline protections to static files, API responses, and errors.
function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("Strict-Transport-Security", "max-age=31536000");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Preview uses its own Supabase project and never creates or processes live BTCPay invoices.
    if (env.NSL_ENV === "preview" && url.pathname === "/js/supabase-config.js") {
      if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
        return withSecurityHeaders(new Response("Preview Supabase configuration is incomplete", {
          status: 503,
          headers: { "cache-control": "no-store" }
        }));
      }
      const config = {
        url: String(env.SUPABASE_URL).replace(/\/$/, ""),
        publishableKey: String(env.SUPABASE_PUBLISHABLE_KEY)
      };
      return withSecurityHeaders(new Response("window.NEXUS_SUPABASE_CONFIG = " + JSON.stringify(config) + ";", {
        headers: {
          "content-type": "application/javascript; charset=utf-8",
          "cache-control": "no-store"
        }
      }));
    }

    if (url.pathname === "/api/checkout") {
      if (env.NSL_ENV === "preview") return withSecurityHeaders(json({ error: "preview_checkout_disabled" }, 503));
      if (request.method === "GET") return withSecurityHeaders(await onRequestGet({ request, env }));
      if (request.method === "POST") return withSecurityHeaders(await onRequestPost({ request, env }));
      return withSecurityHeaders(new Response("Method not allowed", { status: 405 }));
    }
    if (url.pathname === "/api/telegram/support") {
      if (request.method !== "POST") return withSecurityHeaders(new Response("Method not allowed", { status: 405 }));
      return withSecurityHeaders(await onTelegramSupport({ request, env }));
    }
    if (url.pathname === "/api/btcpay/webhook") {
      if (env.NSL_ENV === "preview") return withSecurityHeaders(new Response("Preview webhook disabled", { status: 503 }));
      if (request.method !== "POST") return withSecurityHeaders(new Response("Method not allowed", { status: 405 }));
      return withSecurityHeaders(await onBtcpayWebhook({ request, env }));
    }
    return withSecurityHeaders(await env.ASSETS.fetch(request));
  }
};
