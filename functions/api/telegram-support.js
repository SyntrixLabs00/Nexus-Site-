const SUPPORT_URL = "https://nexussequencelabs.com/contact/";
const PAYMENT_URL = "https://nexussequencelabs.com/payment/";
const SHIPPING_URL = "https://nexussequencelabs.com/shipping/";
const TERMS_URL = "https://nexussequencelabs.com/terms/";
const PRIVACY_URL = "https://nexussequencelabs.com/privacy/";
const COMPLIANCE_URL = "https://nexussequencelabs.com/compliance/";
const SUPPORT_INBOX_CHAT_ID = "-5541153036";
const SUPPORT_PROMPT_MARKER = "Nexus Sequence Labs Support";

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
      return "SHIPPING\n\nFree shipping is available on orders over $150. For current shipping details and order questions, see the shipping page.\n\n" + SHIPPING_URL;
    case "policies":
      return "NEXUS POLICIES\n\nTerms: " + TERMS_URL + "\nPrivacy: " + PRIVACY_URL + "\nResearch-use and compliance information: " + COMPLIANCE_URL;
    case "human":
      return SUPPORT_PROMPT_MARKER + "\nNEED A PERSON?\n\nYou're now connected to the Nexus support inbox. Reply to this message with your question and our team will respond here. Include your order reference if relevant. Never send wallet recovery phrases, private keys, or passwords.";
    default:
      return "I can help with website navigation, BTC/Monero checkout, shipping, and store policies. Choose a topic below, or contact our team here: " + SUPPORT_URL;
  }
}

async function sendTelegram(env, chatId, text, replyMarkup, extra = {}) {
  const response = await fetch("https://api.telegram.org/bot" + env.TELEGRAM_SUPPORT_BOT_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      ...extra
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error("Telegram sendMessage failed");
  const result = await response.json();
  if (!result.ok) throw new Error("Telegram API rejected sendMessage");
  return result.result;
}

function supportPromptMarkup() {
  return { force_reply: true, selective: true, input_field_placeholder: "Type your message to Nexus Support…" };
}

async function isSupportAdministrator(env, userId) {
  if (!userId || !env.TELEGRAM_SUPPORT_BOT_TOKEN) return false;
  try {
    const response = await fetch(
      "https://api.telegram.org/bot" + env.TELEGRAM_SUPPORT_BOT_TOKEN + "/getChatMember",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: SUPPORT_INBOX_CHAT_ID, user_id: userId }),
        signal: AbortSignal.timeout(10000)
      }
    );
    if (!response.ok) return false;
    const payload = await response.json();
    if (!payload || payload.ok !== true || !payload.result) return false;
    return payload.result.status === "creator" || payload.result.status === "administrator";
  } catch {
    return false;
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.TELEGRAM_SUPPORT_BOT_TOKEN || !env.TELEGRAM_SUPPORT_WEBHOOK_SECRET) {
    return new Response("Telegram support is not configured", { status: 503 });
  }

  const suppliedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (!suppliedSecret || suppliedSecret !== env.TELEGRAM_SUPPORT_WEBHOOK_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > 65536) return new Response("Payload too large", { status: 413 });
  let update;
  let raw;
  try {
    raw = await request.text();
    if (raw.length > 65536) return new Response("Payload too large", { status: 413 });
    update = JSON.parse(raw);
    if (!update || typeof update !== "object") return new Response("Bad request", { status: 400 });
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const message = update.message;
  const callback = update.callback_query;
  const chatId = message?.chat?.id ?? callback?.message?.chat?.id;
  if (!chatId) return Response.json({ ok: true });

  // Staff replies to a ticket (or to a prior bot reply) are delivered to that customer.
  if (message?.chat?.id === Number(SUPPORT_INBOX_CHAT_ID)) {
    if (message.from?.is_bot || !message.reply_to_message) return Response.json({ ok: true });
    // Only Telegram group owners/admins may send customer-facing replies.
    // Fail closed if Telegram cannot verify the sender's current membership.
    if (!await isSupportAdministrator(env, message.from?.id)) {
      console.warn("Ignored support-inbox reply from a non-administrator or unverifiable sender");
      return Response.json({ ok: true });
    }
    const ticketText = String(message.reply_to_message.text || message.reply_to_message.caption || "");
    const customerId = ticketText.match(/Customer chat ID:\s*(-?\d+)/)?.[1];
    if (!customerId || !String(message.text || "").trim()) return Response.json({ ok: true });
    const customerReply = SUPPORT_PROMPT_MARKER + "\nNexus Sequence Labs Support:\n" + String(message.text).trim().slice(0, 3500) + "\n\nReply to this message to continue the conversation.";
    try {
      await sendTelegram(env, customerId, customerReply, supportPromptMarkup());
    } catch {
      // Keep the webhook response generic; no credentials or upstream details are exposed.
      return new Response("Temporary delivery issue", { status: 502 });
    }
    return Response.json({ ok: true });
  }

  // Customer replies to the bot's force-reply prompt to open or continue a human support conversation.
  if (message?.chat?.type === "private" && message.from?.is_bot !== true) {
    const repliedTo = String(message.reply_to_message?.text || "");
    if (repliedTo.includes(SUPPORT_PROMPT_MARKER)) {
      const customerText = String(message.text || "").trim().slice(0, 3500);
      if (!customerText) return Response.json({ ok: true });
      const customerName = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") || "Telegram customer";
      const username = message.from?.username ? " (@" + message.from.username + ")" : "";
      const ticket = "NEXUS SUPPORT TICKET\nCustomer chat ID: " + chatId + "\nCustomer: " + customerName + username + "\n\n" + customerText + "\n\nReply directly to this message to respond to the customer.";
      try {
        await sendTelegram(env, SUPPORT_INBOX_CHAT_ID, ticket);
        const acknowledgement = SUPPORT_PROMPT_MARKER + "\nThanks — your message has been sent to the Nexus support team. Reply to this message if you need to add anything.";
        await sendTelegram(env, chatId, acknowledgement, supportPromptMarkup());
      } catch {
        return new Response("Temporary delivery issue", { status: 502 });
      }
      return Response.json({ ok: true });
    }
  }

  let topic = "menu";
  if (callback) {
    topic = callback.data || "menu";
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
    await sendTelegram(env, chatId, reply, topic === "menu" ? menu() : (topic === "human" ? supportPromptMarkup() : menu()));
  } catch {
    return new Response("Temporary delivery issue", { status: 502 });
  }

  return Response.json({ ok: true });
}
