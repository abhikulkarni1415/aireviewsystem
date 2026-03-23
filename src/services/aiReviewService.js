import { doc, getDoc } from "firebase/firestore";
import { db, isFirebaseEnabled } from "./firebase";

const rawAiProvider = String(import.meta.env.VITE_AI_PROVIDER || "demo")
  .toLowerCase()
  .trim();
const envAiProvider = rawAiProvider === "gorq" ? "groq" : rawAiProvider;
const envAiApiKey = String(import.meta.env.VITE_AI_API_KEY || "");
const envAiModel = String(import.meta.env.VITE_AI_MODEL || "").trim();

let runtimeConfigCache = null;
let runtimeConfigFetchedAt = 0;
const runtimeConfigTtlMs = 45 * 1000;

function normalizeRuntimeProvider(providerValue) {
  const normalized = String(providerValue || "").trim().toLowerCase();
  if (!normalized) {
    return envAiProvider;
  }

  return normalized === "gorq" ? "groq" : normalized;
}

async function resolveRuntimeAiConfig() {
  const now = Date.now();
  if (runtimeConfigCache && now - runtimeConfigFetchedAt < runtimeConfigTtlMs) {
    return runtimeConfigCache;
  }

  const fallbackConfig = {
    provider: envAiProvider,
    apiKey: envAiApiKey,
    model: envAiModel,
  };

  if (!isFirebaseEnabled || !db) {
    runtimeConfigCache = fallbackConfig;
    runtimeConfigFetchedAt = now;
    return fallbackConfig;
  }

  try {
    const snapshot = await getDoc(doc(db, "appSettings", "runtime"));
    const settingData = snapshot.exists() ? snapshot.data() : null;

    const nextConfig = {
      provider: normalizeRuntimeProvider(settingData?.aiProvider),
      apiKey: String(settingData?.aiApiKey || envAiApiKey || ""),
      model: String(settingData?.aiModel || envAiModel || "").trim(),
    };

    runtimeConfigCache = nextConfig;
    runtimeConfigFetchedAt = now;
    return nextConfig;
  } catch (error) {
    runtimeConfigCache = fallbackConfig;
    runtimeConfigFetchedAt = now;
    return fallbackConfig;
  }
}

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

  const head = productList.slice(0, -1).join(", ");
  const last = productList[productList.length - 1];
  return `${head}, and ${last}`;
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
  const productSentence = productsAsText(businessProfile?.productList);
  const customerIntro = customerName ? `${customerName}: ` : "";
  const noteSnippet = extraNotes ? ` ${extraNotes.trim()}.` : "";

  return `${customerIntro}${businessName} was ${tone.adjective}. Great team for ${productSentence}. ${tone.recommendation} this place.${noteSnippet}`;
}

function sanitizeGeneratedReview(text) {
  if (typeof text !== "string") {
    return "";
  }

  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
}

function createPrompt({ rating, isSatisfied, businessProfile, customerName, extraNotes }) {
  const businessName = businessProfile?.businessName || "Business";
  const businessDescription = businessProfile?.businessDescription || "";
  const location = businessProfile?.businessLocation || "";
  const products = Array.isArray(businessProfile?.productList)
    ? businessProfile.productList.join(", ")
    : "";

    let toneInstruction = "";
    if (isSatisfied === false) {
      toneInstruction = "IMPORTANT: Customer explicitly said they are NOT satisfied. Write a negative review expressing dissatisfaction while remaining fair.";
    } else if (isSatisfied === true) {
      toneInstruction = "IMPORTANT: Customer explicitly said they WERE satisfied. Write a positive review reflecting their satisfaction.";
    } else {
      toneInstruction = "Use the rating as the primary tone guide. Rating is " + rating + "/5.";
    }

    return `Write one Google review comment in plain English.
  ${toneInstruction}

  Business Name: ${businessName}
  Business Description: ${businessDescription}
  Location: ${location}
  Products: ${products}
  Rating: ${rating}/5
  Customer Name: ${customerName || "Not provided"}
  Extra Notes: ${extraNotes || "None"}
  Constraints: 12-28 words, short and sweet, use very simple layman language ("lemon language" style), authentic tone, no hashtags, no emojis.
  Output format: return only plain review sentence(s). Do not return React, JSX, HTML, JSON, markdown, labels, or code fences.`;
}

function canCallProvider(runtimeConfig) {
  const runtimeApiKey = String(runtimeConfig?.apiKey || "");
  const runtimeProvider = String(runtimeConfig?.provider || "");
  const isTemporaryKey = runtimeApiKey.length === 0 || runtimeApiKey.startsWith("TEMP_");
  if (isTemporaryKey || runtimeProvider === "demo") {
    return false;
  }

  return ["openai", "groq"].includes(runtimeProvider);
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

async function tryProviderGeneration(prompt, runtimeConfig) {
  if (!canCallProvider(runtimeConfig)) {
    return null;
  }

  const runtimeProvider = runtimeConfig.provider;
  const runtimeApiKey = runtimeConfig.apiKey;
  const runtimeModel = runtimeConfig.model;

  const requestConfig =
    runtimeProvider === "groq"
      ? {
          endpoint: "https://api.groq.com/openai/v1/chat/completions",
          model: runtimeModel || "llama-3.1-8b-instant",
        }
      : {
          endpoint: "https://api.openai.com/v1/chat/completions",
          model: runtimeModel || "gpt-4o-mini",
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
        Authorization: `Bearer ${runtimeApiKey}`,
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
      throw new Error(`${runtimeProvider.toUpperCase()} request failed (${response.status}): ${providerError}`);
    }

    const payload = await response.json();
    const text = payload?.choices?.[0]?.message?.content;

    if (typeof text === "string" && text.trim()) {
      const cleanedText = sanitizeGeneratedReview(text);
      if (cleanedText) {
        return cleanedText;
      }
    }

    throw new Error(`${runtimeProvider.toUpperCase()} response did not include review text.`);
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(`${runtimeProvider.toUpperCase()} request timed out.`);
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function generateAiReviewSuggestion({
  rating,
  isSatisfied,
  businessProfile,
  customerName,
  extraNotes,
}) {
  const safeRating = Math.max(1, Math.min(5, Number(rating) || 5));
  const prompt = createPrompt({
    rating: safeRating,
    isSatisfied,
    businessProfile,
    customerName,
    extraNotes,
  });

  let fallbackReason = "";
  let runtimeConfig = {
    provider: envAiProvider,
    apiKey: envAiApiKey,
    model: envAiModel,
  };

  try {
    runtimeConfig = await resolveRuntimeAiConfig();
    const providerReview = await tryProviderGeneration(prompt, runtimeConfig);
    if (providerReview) {
      return {
        text: providerReview,
        provider: runtimeConfig.provider,
      };
    }
  } catch (error) {
    fallbackReason =
      error instanceof Error && error.message
        ? error.message
        : "AI provider is currently unavailable.";
  }

  if (canCallProvider(runtimeConfig) && !fallbackReason) {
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
