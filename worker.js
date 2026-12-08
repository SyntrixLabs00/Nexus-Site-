import { onRequestGet, onRequestPost } from "./functions/api/checkout.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/checkout") {
      if (request.method === "GET") return onRequestGet({ request: request, env: env });
      if (request.method === "POST") return onRequestPost({ request: request, env: env });
      return new Response("Method not allowed", { status: 405 });
    }
    return env.ASSETS.fetch(request);
  }
};
