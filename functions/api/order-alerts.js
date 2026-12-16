const OWNER_EMAIL = "admin@nexussequencelabs.com";
const SENDER_EMAIL = "orders@nexussequencelabs.com";

export async function sendOwnerAlert(env, subject, details) {
  if (!env.EMAIL || typeof env.EMAIL.send !== "function") {
    console.error("Order alert email binding is not configured");
    return false;
  }
  const text = [
    "Nexus Sequence Labs — Order Alert",
    "",
    ...details,
    "",
    "This is an automated administrative notification."
  ].join("\n");
  try {
    const result = await env.EMAIL.send({
      to: OWNER_EMAIL,
      from: { email: SENDER_EMAIL, name: "Nexus Sequence Labs Orders" },
      subject: subject,
      text: text
    });
    console.log("Order alert email accepted:", result && result.messageId || "message sent");
    return true;
  } catch (error) {
    console.error("Order alert email failed:", error && error.code || "", error && error.message || String(error));
    return false;
  }
}
