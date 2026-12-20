const SUPPORT_URL = "https://nexussequencelabs.com/contact/";
const PAYMENT_URL = "https://nexussequencelabs.com/payment/";
const SHIPPING_URL = "https://nexussequencelabs.com/shipping/";
const TERMS_URL = "https://nexussequencelabs.com/terms/";
const PRIVACY_URL = "https://nexussequencelabs.com/privacy/";
const COMPLIANCE_URL = "https://nexussequencelabs.com/compliance/";

function menu() {
  return {
    inline_keyboard: [
      [
        { text: "Payments · BTC / Monero", callback_data: "payments" },
        { text: "Shipping", callback_data: "shipping" }
      ],
      [
        { text: "Policies", callback_data: "policies" },
        { text: "Contact a person", callback_data: "human" }
      ]
    ]
  };
}

function answerFor(topic) {
  switch (topic) {
    case "payments":
      return "PAYMENTS\n\nNexus checkout supports Bitcoin (BTC) and Monero (XMR) where enabled. Start from the website checkout and follow the invoice instructions shown for your order.\n\nIf an invoice shows pending, allow the network and invoice processor time to update. If you believe you paid but the order still appears pending, do not pay a second time—contact support with your order reference and transaction details. Never share wallet seed phrases, private keys, or passwords.\n\nPayment guide: " + PAYMENT_URL;
    case "shipping":
      return "SHIPPING\n\nFree shipping is available on orders over $250. For current shipping details and order questions, see the shipping page.\n\n" + SHIPPING_URL;
    case "policies":
      return "NEXUS POLICIES\n\nTerms: " + TERMS_URL + "\nPrivacy: " + PRIVACY_URL + "\nResearch-use and compliance information: " + COMPLIANCE_URL;
    case "human":
      return "NEED A PERSON?\n\nOur support team can help with website, checkout, payment-status, and order questions. Please use the contact page and include your order reference if you have one. Do not send wallet recovery phrases, private keys, or passwords.\n\n" + SUPPORT_URL;
    default:
      return "I can help with website navigation, BTC/Monero checkout, shipping, and store policies. Choose a topic below, or contact our team here: " + SUPPORT_URL;
  }
}

async function sendTelegram(env, chatId, text, replyMarkup) {
  const response = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_SUPPORT_BOT_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {})
    })
  });
  if (!response.ok) throw new Error("Telegram sendMessage failed");
  const result = await response.json();
  if (!result.ok) throw new Error("Telegram API rejected sendMessage");
}

export async function onRequestPost({ request, env }) {
  if (!env.TELEGRAM_SUPPORT_BOT_TOKEN || !env.TELEGRAM_SUPPORT_WEBHOOK_SECRET) {
    return new Response("Telegram support is not configured", { status: 503 });
  }

  const suppliedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (!suppliedSecret || suppliedSecret !== env.TELEGRAM_SUPPORT_WEBHOOK_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const message = update.message;
  const callback = update.callback_query;
  const chatId = message?.chat?.id ?? callback?.message?.chat?.id;
  // Temporary setup command for retrieving the private Support Inbox group ID.
  if (message?.chat?.type !== "private" && /^\/groupid(?:@\w+)?$/i.test(String(message?.text || "").trim())) {
    try {
      await sendTelegram(env, chatId, "Nexus Support Inbox chat ID: " + chatId);
    } catch {
      return new Response("Temporary delivery issue", { status: 502 });
    }
    return Response.json({ ok: true });
  }

  if (!chatId) return Response.json({ ok: true });

  let topic = "menu";
  if (callback) {
    topic = callback.data || "menu";
    // Acknowledge the button press so Telegram stops showing its loading indicator.
    await fetch("https://api.telegram.org/bot" + env.TELEGRAM_SUPPORT_BOT_TOKEN + "/answerCallbackQuery", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ callback_query_id: callback.id })
    }).catch(() => {});
  } else {
    const text = String(message?.text || "").trim().toLowerCase();
    if (text === "/start" || text === "/help" || text === "menu" || text === "start") {
      topic = "menu";
    } else if (/payment|bitcoin|\bbtc\b|monero|\bxmr\b|invoice|pending/.test(text)) {
      topic = "payments";
    } else if (/ship|shipping|delivery|tracking/.test(text)) {
      topic = "shipping";
    } else if (/policy|policies|terms|privacy|compliance/.test(text)) {
      topic = "policies";
    } else if (/human|person|agent|support|someone/.test(text)) {
      topic = "human";
    }
  }

  const reply = topic === "menu"
    ? "Welcome to Nexus Sequence Labs Support. What can we help you with today?"
    : answerFor(topic);

  try {
    await sendTelegram(env, chatId, reply, topic === "menu" ? menu() : menu());
  } catch {
    // Do not expose tokens or upstream response details in logs or webhook responses.
    return new Response("Temporary delivery issue", { status: 502 });
  }

  return Response.json({ ok: true });
}
