/**
 * AI review generation is proxied through the backend server so that the
 * AI API key is never exposed to the browser.
 * In development the Vite proxy forwards /api requests to localhost:3001.
 * In production set VITE_BACKEND_URL to the deployed backend origin.
 */
import { generateSeoKeywords } from "./seoKeywordService";

const RAW_BACKEND_URL = String(import.meta.env.VITE_BACKEND_URL || "").trim();
const SHOULD_USE_PROXY =
  typeof window !== "undefined" &&
  window.location.protocol === "https:" &&
  RAW_BACKEND_URL.startsWith("http://");
const BACKEND_URL = SHOULD_USE_PROXY ? "" : RAW_BACKEND_URL.replace(/\/$/, "");
const IS_PRODUCTION = Boolean(import.meta.env.PROD);

export async function getAiServiceHealth() {
  if (!BACKEND_URL && !SHOULD_USE_PROXY) {
    return {
      reachable: false,
      configured: false,
      provider: "unknown",
      message: "VITE_BACKEND_URL is missing.",
    };
  }

  try {
    const response = await fetch(`${BACKEND_URL}/api/ai/health`);
    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      throw new Error("AI health endpoint returned non-JSON response.");
    }

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload?.error || `AI health request failed (${response.status}).`);
    }

    return {
      reachable: true,
      configured: Boolean(payload?.ai?.configured),
      provider: String(payload?.ai?.provider || "unknown"),
      model: String(payload?.ai?.model || ""),
      keyStatus: String(payload?.ai?.keyStatus || "unknown"),
      lastProviderError: String(payload?.ai?.lastProviderError || ""),
      lastSuccessfulAt: Number(payload?.ai?.lastSuccessfulAt || 0),
      raw: payload,
    };
  } catch (error) {
    return {
      reachable: false,
      configured: false,
      provider: "unknown",
      message: error instanceof Error ? error.message : "AI health check failed.",
    };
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

function normalizeExtraNotes(extraNotes) {
  return String(extraNotes || "")
    .replace(/\s+/g, " ")
    .replace(/[.!?]+$/g, "")
    .trim()
    .slice(0, 140);
}

function pickVariation(options = []) {
  if (!Array.isArray(options) || options.length === 0) {
    return "";
  }

  return options[Math.floor(Math.random() * options.length)] || options[0];
}

function buildFallbackReview({ rating, businessProfile, customerName, extraNotes }) {
  const tone = toneFromRating(rating);
  const businessName = businessProfile?.businessName || "this business";
  const productSentence = productsAsText(businessProfile?.productList);
  const customerIntro = customerName ? `${customerName}: ` : "";
  const normalizedNotes = normalizeExtraNotes(extraNotes);

  if (normalizedNotes) {
    if (rating >= 4) {
      const leadIn = pickVariation([
        "Honestly loved",
        "What I really liked was",
        "Super happy with",
      ]);
      const closing = pickVariation([
        "Would totally recommend 😊",
        "Would come again for sure 👍",
        "Definitely recommend this place",
      ]);
      return `${customerIntro}${businessName} was ${tone.adjective}. ${leadIn} ${normalizedNotes}. ${closing}`;
    }

    if (rating >= 3) {
      const leadIn = pickVariation([
        "It was nice that",
        "One good part was",
        "I liked that",
      ]);
      const closing = pickVariation([
        "Still worth trying",
        "Not bad overall",
        "I would still suggest it",
      ]);
      return `${customerIntro}${businessName} was ${tone.adjective} overall. ${leadIn} ${normalizedNotes}. ${closing}`;
    }

    const concernLead = pickVariation([
      "One concern was",
      "The main issue was",
      "A challenge for me was",
    ]);
    return `${customerIntro}${businessName} had a ${tone.adjective} experience overall. ${concernLead} ${normalizedNotes}.`;
  }

  return `${customerIntro}${pickVariation([
    `${businessName} was ${tone.adjective}. People were polite and helpful. Great for ${productSentence}.`,
    `Had a ${tone.adjective} experience at ${businessName}. Service felt smooth and friendly.`,
    `${businessName} ${tone.outcome}. Good spot for ${productSentence}.`,
  ])}`;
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

function createPrompt({ rating, isSatisfied, businessProfile, customerName, extraNotes, variationHint }) {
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

    return `Generate a Google review comment for this business.
  ${toneInstruction}

  Business Name: ${businessName}
  Business Description: ${businessDescription}
  Location: ${location} (do NOT mention pincode, or numbers from location)
  Products/Services: ${products}
  Rating: ${rating}/5
  Customer Name: ${customerName || "Not provided"}
  Extra Notes: ${extraNotes || "None"}
  Variation Hint: ${variationHint || "Use a fresh wording style"}

  Instructions:
  - Keep it between 15–28 words only
  - Use very simple, everyday spoken English (like how normal people talk)
  - Make it feel genuine and personal, not robotic or promotional
  - Avoid repeating business name more than once
  - Do NOT mention pincode, or numeric location info
  - Add 1–2 relevant emojis only if they feel natural (e.g. 😊👍🔥)
  - Keep tone casual, slightly imperfect if needed (human-like)

  Output:
  Return only the review sentence. No labels, no formatting, no extra text.`;
}

/**
 * Call the backend to generate a review with SEO keywords.
 * Returns { text, keywords, topKeywords, provider, fallbackReason? }
 */
export async function generateAiReviewSuggestion({
  rating,
  isSatisfied,
  businessProfile,
  customerName,
  extraNotes,
  contextKey,
  variationHint,
}) {
  const safeRating = Math.max(1, Math.min(5, Number(rating) || 5));

  // Extract SEO keywords from the review data
  const seoData = generateSeoKeywords({
    rating: safeRating,
    businessProfile,
    extraNotes,
    customerName,
  });

  try {
    const response = await fetch(`${BACKEND_URL}/api/ai/generate-review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rating: safeRating,
        isSatisfied,
        businessProfile,
        customerName,
        extraNotes,
        contextKey,
        variationHint,
        topKeywords: seoData.topKeywords,
      }),
    });

    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      throw new Error("AI backend returned a non-JSON response. Check VITE_BACKEND_URL and Netlify API routing.");
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data?.error || `AI request failed (${response.status}).`);
    }

    if (data?.text) {
      return {
        text: data.text,
        keywords: seoData.keywords,
        topKeywords: seoData.topKeywords,
        keywordScores: seoData.keywordScores,
        provider: data.provider || "backend",
        ...(data.fallbackReason ? { fallbackReason: data.fallbackReason } : {}),
      };
    }

    throw new Error("AI backend response is missing review text.");
  } catch (_) {
    if (IS_PRODUCTION) {
      throw new Error(
        "AI service is not reachable in production. Set VITE_BACKEND_URL to your deployed backend and allow your Netlify origin in backend CORS."
      );
    }

    // Development fallback when backend is unavailable.
  }

  return {
    text: buildFallbackReview({
      rating: safeRating,
      businessProfile,
      customerName,
      extraNotes,
    }),
    keywords: seoData.keywords,
    topKeywords: seoData.topKeywords,
    keywordScores: seoData.keywordScores,
    provider: "demo",
    fallbackReason: "Backend service unreachable. Using offline fallback.",
  };
}
