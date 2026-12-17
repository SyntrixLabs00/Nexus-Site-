const OWNER_EMAIL = "admin@nexussequencelabs.com";
const SENDER_EMAIL = "orders@nexussequencelabs.com";

export async function releaseOrderAlert(env, invoiceId, alertType) {
  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/$/, ""));
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceKey) throw new Error("Order database is not configured");

  const params = new URLSearchParams({
    invoice_id: "eq." + invoiceId,
    alert_type: "eq." + alertType
  });
  const result = await fetch(
    supabaseUrl + "/rest/v1/order_alert_deliveries?" + params.toString(),
    {
      method: "DELETE",
      headers: {
        "apikey": serviceKey,
        "authorization": "Bearer " + serviceKey,
        "prefer": "return=minimal"
      },
      signal: AbortSignal.timeout(10000)
    }
  );
  if (!result.ok) {
    const detail = await result.text().catch(() => "");
    throw new Error("Alert reservation release failed (" + result.status + "): " + detail.slice(0, 200));
  }
}

export async function claimOrderAlert(env, invoiceId, alertType) {
  const supabaseUrl = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!supabaseUrl || !serviceKey) throw new Error("Order database is not configured");

  const result = await fetch(
    supabaseUrl + "/rest/v1/order_alert_deliveries?on_conflict=invoice_id,alert_type",
    {
      method: "POST",
      headers: {
        "apikey": serviceKey,
        "authorization": "Bearer " + serviceKey,
        "content-type": "application/json",
        "accept": "application/json",
        "prefer": "resolution=ignore-duplicates,return=representation"
      },
      body: JSON.stringify({ invoice_id: invoiceId, alert_type: alertType }),
      signal: AbortSignal.timeout(10000)
    }
  );
  if (!result.ok) {
    const detail = await result.text().catch(() => "");
    throw new Error("Alert reservation failed (" + result.status + "): " + detail.slice(0, 200));
  }
  const rows = await result.json();
  return Array.isArray(rows) && rows.length > 0;
}

async function sendTelegramAlert(env, text) {
  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = String(env.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId) {
    console.warn("Telegram order alert is not configured; email alert will still be attempted");
    return false;
  }

  const result = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: text,
      disable_web_page_preview: true
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!result.ok) {
    const detail = await result.text().catch(() => "");
    throw new Error("Telegram API returned " + result.status + ": " + detail.slice(0, 200));
  }
  const payload = await result.json();
  if (!payload || payload.ok !== true) throw new Error("Telegram did not accept the message");
  return true;
}

export async function sendOwnerAlert(env, subject, details) {
  const text = [
    "Nexus Sequence Labs — Order Alert",
    "",
    ...details,
    "",
    "This is an automated administrative notification."
  ].join("\n");

  const results = await Promise.allSettled([
    (async () => {
      if (!env.EMAIL || typeof env.EMAIL.send !== "function") {
        console.error("Order alert email binding is not configured");
        return false;
      }
      const result = await env.EMAIL.send({
        to: OWNER_EMAIL,
        from: { email: SENDER_EMAIL, name: "Nexus Sequence Labs Orders" },
        subject: subject,
        text: text
      });
      console.log("Order alert email accepted:", result && result.messageId || "message sent");
      return true;
    })(),
    sendTelegramAlert(env, subject + "\n\n" + text)
  ]);

  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Order alert delivery failed:", result.reason && result.reason.message || String(result.reason));
    }
  }
  const emailResult = results[0];
  const telegramResult = results[1];
  return {
    emailSent: emailResult.status === "fulfilled" && emailResult.value === true,
    telegramSent: telegramResult.status === "fulfilled" && telegramResult.value === true
  };
}
