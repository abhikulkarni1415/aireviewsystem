/**
 * AI review generation is proxied through the backend server so that the
 * AI API key is never exposed to the browser.
 * In development the Vite proxy forwards /api requests to localhost:3001.
 * In production set VITE_BACKEND_URL to the deployed backend origin.
 */
import { generateSeoKeywords } from "./seoKeywordService";

const BACKEND_URL = String(import.meta.env.VITE_BACKEND_URL || "").replace(/\/$/, "");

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
  Constraints: 15-28 words, short and sweet, use very simple layman language ("lemon language" style), authentic tone, no hashtags, emojis with proper meaning.
  Output format: return only plain review sentence(s). Do not return React, JSX, HTML, JSON, markdown, labels, or code fences.`;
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
        topKeywords: seoData.topKeywords,
      }),
    });

    if (response.ok) {
      const data = await response.json();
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
    }
  } catch (_) {
    // Network error — fall through to local fallback below.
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
