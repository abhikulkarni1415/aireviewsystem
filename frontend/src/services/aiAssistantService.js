const RAW_BACKEND_URL = String(import.meta.env.VITE_BACKEND_URL || "").trim();
const SHOULD_USE_PROXY =
  typeof window !== "undefined" &&
  window.location.protocol === "https:" &&
  RAW_BACKEND_URL.startsWith("http://");
const BACKEND_URL = SHOULD_USE_PROXY ? "" : RAW_BACKEND_URL.replace(/\/$/, "");

function buildFallbackAnswer(message) {
  const question = String(message || "").toLowerCase();

  const mission =
    "WordOnMap helps local businesses collect more real Google reviews using a simple QR journey and guided review flow.";
  const profit =
    "Better reviews usually mean stronger trust, more map visibility, and more calls or walk-ins. This can directly improve monthly revenue.";
  const purchase =
    "Buying a plan gives you a repeatable system, not guesswork: QR setup, review flow, and AI support to help customers write faster.";

  if (question.includes("motive") || question.includes("mission")) {
    return `${mission} ${profit}`;
  }

  if (question.includes("profit") || question.includes("benefit") || question.includes("roi")) {
    return `${profit} ${purchase}`;
  }

  return `${mission} ${profit} ${purchase}`;
}

export async function askBusinessAssistant(message) {
  const safeMessage = String(message || "").trim();
  if (!safeMessage) {
    throw new Error("Please enter a message.");
  }

  try {
    const response = await fetch(`${BACKEND_URL}/api/ai/chat-assistant`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message: safeMessage }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data?.error || "Unable to get assistant reply right now.");
    }

    return {
      text: String(data?.text || "").trim() || buildFallbackAnswer(safeMessage),
      provider: data?.provider || "backend",
    };
  } catch (_) {
    return {
      text: buildFallbackAnswer(safeMessage),
      provider: "demo",
    };
  }
}
