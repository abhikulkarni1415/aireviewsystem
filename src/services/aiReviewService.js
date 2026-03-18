const rawAiProvider = String(import.meta.env.VITE_AI_PROVIDER || "demo")
  .toLowerCase()
  .trim();
const aiProvider = rawAiProvider === "gorq" ? "groq" : rawAiProvider;
const aiApiKey = String(import.meta.env.VITE_AI_API_KEY || "");
const aiModel = String(import.meta.env.VITE_AI_MODEL || "").trim();

function productsAsText(productList) {
  if (!Array.isArray(productList) || productList.length === 0) {
    return "products and services";
  }

  if (productList.length === 1) {
    return productList[0];
  }

  if (productList.length === 2) {
    return `${productList[0]} and ${productList[1]}`;
  }

  return `${productList.slice(0, -1).join(", ")}, and ${productList[productList.length - 1]}`;
}

function toneFromRating(rating) {
  if (rating >= 5) {
    return {
      adjective: "amazing",
      outcome: "exceeded my expectations",
      recommendation: "highly recommend",
    };
  }

  if (rating >= 4) {
    return {
      adjective: "very good",
      outcome: "was a great experience",
      recommendation: "recommend",
    };
  }

  if (rating >= 3) {
    return {
      adjective: "good",
      outcome: "met my expectations",
      recommendation: "would recommend",
    };
  }

  if (rating >= 2) {
    return {
      adjective: "decent",
      outcome: "had a few issues but still okay",
      recommendation: "might still recommend",
    };
  }

  return {
    adjective: "mixed",
    outcome: "had noticeable issues",
    recommendation: "recommend with caution",
  };
}

function buildFallbackReview({ rating, businessProfile, customerName, extraNotes }) {
  const tone = toneFromRating(rating);
  const businessName = businessProfile?.businessName || "this business";
  const location = businessProfile?.businessLocation || "the location";
  const productSentence = productsAsText(businessProfile?.productList);
  const customerIntro = customerName ? `I am ${customerName}, and ` : "";

  const noteSnippet = extraNotes
    ? ` The part I noticed most was: ${extraNotes.trim()}.`
    : "";

  return `${customerIntro}my visit to ${businessName} in ${location} was ${tone.adjective}. The team around ${productSentence} was friendly, and the overall service ${tone.outcome}.${noteSnippet} I ${tone.recommend} ${businessName} to anyone looking for quality in this category.`;
}

function createPrompt({ rating, businessProfile, customerName, extraNotes }) {
  const businessName = businessProfile?.businessName || "Business";
  const businessDescription = businessProfile?.businessDescription || "";
  const location = businessProfile?.businessLocation || "";
  const products = Array.isArray(businessProfile?.productList)
    ? businessProfile.productList.join(", ")
    : "";

  return `Write one Google review comment in plain English.\nBusiness Name: ${businessName}\nBusiness Description: ${businessDescription}\nLocation: ${location}\nProducts: ${products}\nRating: ${rating}\nCustomer Name: ${customerName || "Not provided"}\nExtra Notes: ${extraNotes || "None"}\nConstraints: 60-110 words, authentic tone, no hashtags, no emojis.`;
}

function canCallProvider() {
  const isTemporaryKey = aiApiKey.length === 0 || aiApiKey.startsWith("TEMP_");
  if (isTemporaryKey || aiProvider === "demo") {
    return false;
  }

  return ["openai", "groq"].includes(aiProvider);
}

async function parseProviderError(response) {
  const contentType = String(response.headers.get("content-type") || "").toLowerCase();

  if (contentType.includes("application/json")) {
    try {
      const payload = await response.json();
      const jsonMessage = payload?.error?.message || payload?.message;
      if (typeof jsonMessage === "string" && jsonMessage.trim()) {
        return jsonMessage.trim();
      }
    } catch (error) {
      // Fall through to text parser.
    }
  }

  try {
    const text = (await response.text()).trim();
    if (!text) {
      return "Unknown provider error.";
    }

    return text.slice(0, 240);
  } catch (error) {
    return "Unknown provider error.";
  }
}

async function tryProviderGeneration(prompt) {
  if (!canCallProvider()) {
    return null;
  }

  const requestConfig =
    aiProvider === "groq"
      ? {
          endpoint: "https://api.groq.com/openai/v1/chat/completions",
          model: aiModel || "llama-3.1-8b-instant",
        }
      : {
          endpoint: "https://api.openai.com/v1/chat/completions",
          model: aiModel || "gpt-4o-mini",
        };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, 20000);

  try {
    const response = await fetch(requestConfig.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${aiApiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: requestConfig.model,
        messages: [
          {
            role: "system",
            content: "You are an assistant that writes concise Google review comments.",
          },
          {
            role: "user",
            content: prompt,
          },
        ],
        temperature: 0.75,
      }),
    });

    if (!response.ok) {
      const providerError = await parseProviderError(response);
      throw new Error(`${aiProvider.toUpperCase()} request failed (${response.status}): ${providerError}`);
    }

    const payload = await response.json();
    const text = payload?.choices?.[0]?.message?.content;

    if (typeof text === "string" && text.trim()) {
      return text.trim();
    }

    throw new Error(`${aiProvider.toUpperCase()} response did not include review text.`);
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(`${aiProvider.toUpperCase()} request timed out.`);
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function generateAiReviewSuggestion({
  rating,
  businessProfile,
  customerName,
  extraNotes,
}) {
  const safeRating = Math.max(1, Math.min(5, Number(rating) || 5));
  const prompt = createPrompt({
    rating: safeRating,
    businessProfile,
    customerName,
    extraNotes,
  });

  let fallbackReason = "";

  try {
    const providerReview = await tryProviderGeneration(prompt);
    if (providerReview) {
      return {
        text: providerReview,
        provider: aiProvider,
      };
    }
  } catch (error) {
    fallbackReason =
      error instanceof Error && error.message
        ? error.message
        : "AI provider is currently unavailable.";
  }

  if (canCallProvider() && !fallbackReason) {
    fallbackReason = "AI provider did not return a review suggestion.";
  }

  return {
    text: buildFallbackReview({
      rating: safeRating,
      businessProfile,
      customerName,
      extraNotes,
    }),
    provider: "demo",
    fallbackReason,
  };
}
