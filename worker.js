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

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Permanent redirects for retired research URLs reported by Search Console.
    const legacyRedirects = {
      "/research/studies/retatrutide-phase-2.html": "/compounds/retatrutide/",
      "/research/articles/receptors-and-pathways.html": "/research/articles/incretin-receptors.html"
    };
    const redirectTarget = legacyRedirects[url.pathname];
    if (redirectTarget) {
      return Response.redirect(new URL(redirectTarget, url.origin), 301);
    }

    // Preview uses its own Supabase project and never creates or processes live BTCPay invoices.
    if (env.NSL_ENV === "preview" && url.pathname === "/js/supabase-config.js") {
      if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
        return new Response("Preview Supabase configuration is incomplete", {
          status: 503,
          headers: { "cache-control": "no-store" }
        });
      }
      const config = {
        url: String(env.SUPABASE_URL).replace(/\/$/, ""),
        publishableKey: String(env.SUPABASE_PUBLISHABLE_KEY)
      };
      return new Response("window.NEXUS_SUPABASE_CONFIG = " + JSON.stringify(config) + ";", {
        headers: {
          "content-type": "application/javascript; charset=utf-8",
          "cache-control": "no-store"
        }
      });
    }

    if (url.pathname === "/api/checkout") {
      if (env.NSL_ENV === "preview") return json({ error: "preview_checkout_disabled" }, 503);
      if (request.method === "GET") return onRequestGet({ request, env });
      if (request.method === "POST") return onRequestPost({ request, env });
      return new Response("Method not allowed", { status: 405 });
    }
    if (url.pathname === "/api/telegram/support") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      return onTelegramSupport({ request, env });
    }
    if (url.pathname === "/api/btcpay/webhook") {
      if (env.NSL_ENV === "preview") return new Response("Preview webhook disabled", { status: 503 });
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      return onBtcpayWebhook({ request, env });
    }
    const assetResponse = await env.ASSETS.fetch(request);
    const assetHeaders = new Headers(assetResponse.headers);
    if ((request.method === "GET" || request.method === "HEAD") &&
        (assetHeaders.get("content-type") || "").includes("text/html")) {
      // Keep HTML pages current after production releases; static assets remain cacheable.
      assetHeaders.set("Cache-Control", "no-cache, max-age=0, must-revalidate");
      assetHeaders.set("CDN-Cache-Control", "no-store");
    }
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers: assetHeaders
    });
  }
};

export default {
  async fetch(request, env) {
    return withSecurityHeaders(await worker.fetch(request, env));
  }
};
