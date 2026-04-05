import { Router } from "express";
import rateLimit from "express-rate-limit";
import { generateSeoKeywords, createSeoOptimizedPrompt } from "../services/seoKeywordService.js";

const router = Router();

const AI_PROVIDER = String(process.env.AI_PROVIDER || "demo").toLowerCase().trim();
const AI_API_KEY = String(process.env.AI_API_KEY || "");
const AI_MODEL = String(process.env.AI_MODEL || "").trim();
const aiRuntimeState = {
  lastProviderError: "",
  lastSuccessfulAt: 0,
  lastAttemptAt: 0,
};

/** Tighter rate limit on AI generation (20 req/min per IP). */
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "AI request limit reached. Please wait a moment and try again." },
});

// ---------------------------------------------------------------------------
// Helpers (mirror the frontend logic so fallback reviews are consistent)
// ---------------------------------------------------------------------------

function getKeyStatus() {
  if (AI_PROVIDER === "demo") return "demo-mode";
  if (!AI_API_KEY) return "missing";
  if (AI_API_KEY.startsWith("TEMP_")) return "placeholder";
  return "configured";
}

function canCallProvider() {
  const isEmpty = !AI_API_KEY;
  const isPlaceholder = AI_API_KEY.startsWith("TEMP_");
  if (isEmpty || isPlaceholder || AI_PROVIDER === "demo") return false;
  return ["openai", "groq"].includes(AI_PROVIDER);
}

router.get("/health", (_req, res) => {
  return res.json({
    status: "ok",
    timestamp: Date.now(),
    ai: {
      provider: AI_PROVIDER,
      model: AI_MODEL || (AI_PROVIDER === "groq" ? "llama-3.1-8b-instant" : "gpt-4o-mini"),
      configured: canCallProvider(),
      keyStatus: getKeyStatus(),
      lastProviderError: aiRuntimeState.lastProviderError,
      lastSuccessfulAt: aiRuntimeState.lastSuccessfulAt,
      lastAttemptAt: aiRuntimeState.lastAttemptAt,
    },
  });
});

function toneFromRating(rating) {
  if (rating >= 5) return { adjective: "amazing", outcome: "exceeded my expectations", recommendation: "highly recommend" };
  if (rating >= 4) return { adjective: "very good", outcome: "was a great experience", recommendation: "recommend" };
  if (rating >= 3) return { adjective: "good", outcome: "met my expectations", recommendation: "would recommend" };
  if (rating >= 2) return { adjective: "decent", outcome: "had a few issues but still okay", recommendation: "might still recommend" };
  return { adjective: "mixed", outcome: "had noticeable issues", recommendation: "recommend with caution" };
}

function productsAsText(productList) {
  if (!Array.isArray(productList) || productList.length === 0) return "products and services";
  if (productList.length === 1) return productList[0];
  if (productList.length === 2) return `${productList[0]} and ${productList[1]}`;
  const head = productList.slice(0, -1).join(", ");
  return `${head}, and ${productList[productList.length - 1]}`;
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
        "I especially liked",
        "What stood out most was",
        "I really appreciated",
      ]);
      const closing = pickVariation([
        "Highly recommend this place.",
        "Would happily recommend this place.",
        "Definitely worth recommending.",
      ]);
      return `${customerIntro}${businessName} was ${tone.adjective}. ${leadIn} ${normalizedNotes}. ${closing}`;
    }

    if (rating >= 3) {
      const leadIn = pickVariation([
        "I appreciated",
        "One nice touch was",
        "I liked",
      ]);
      const closing = pickVariation([
        "Would recommend this place.",
        "It is worth trying.",
        "I would still recommend it.",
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
    `${businessName} was ${tone.adjective}. Great team for ${productSentence}. ${tone.recommendation} this place.`,
    `Had a ${tone.adjective} experience with ${businessName}. Very nice for ${productSentence}. ${tone.recommendation} this place.`,
    `${businessName} ${tone.outcome}. Good option for ${productSentence}. ${tone.recommendation} this place.`,
  ])}`;
}

function sanitizeReview(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
}

function buildPrompt({ rating, isSatisfied, businessProfile, customerName, extraNotes }) {
  const businessName = String(businessProfile?.businessName || "Business").slice(0, 120);
  const businessDescription = String(businessProfile?.businessDescription || "").slice(0, 300);
  const location = String(businessProfile?.businessLocation || "").slice(0, 120);
  const products = Array.isArray(businessProfile?.productList)
    ? businessProfile.productList.map((p) => String(p).trim()).slice(0, 10).join(", ")
    : "";

  let toneInstruction = "";
  if (isSatisfied === false) {
    toneInstruction =
      "IMPORTANT: Customer explicitly said they are NOT satisfied. Write a negative review expressing dissatisfaction while remaining fair.";
  } else if (isSatisfied === true) {
    toneInstruction =
      "IMPORTANT: Customer explicitly said they WERE satisfied. Write a positive review reflecting their satisfaction.";
  } else {
    toneInstruction = `Use the rating as the primary tone guide. Rating is ${rating}/5.`;
  }

  const safeCustomerName = String(customerName || "").slice(0, 80) || "Not provided";
  const safeExtraNotes = String(extraNotes || "").slice(0, 300) || "None";

  return `Write one Google review comment in plain English.
${toneInstruction}

Business Name: ${businessName}
Business Description: ${businessDescription}
Location: ${location}
Products: ${products}
Rating: ${rating}/5
Customer Name: ${safeCustomerName}
Extra Notes: ${safeExtraNotes}
Constraints: 12-28 words, short and sweet, use very simple layman language ("lemon language" style), authentic tone, no hashtags, no emojis.
Output format: return only plain review sentence(s). Do not return React, JSX, HTML, JSON, markdown, labels, or code fences.`;
}

// ---------------------------------------------------------------------------
// POST /api/ai/generate-review
// ---------------------------------------------------------------------------
router.post("/generate-review", aiLimiter, async (req, res) => {
  const { rating, isSatisfied, businessProfile, customerName, extraNotes, topKeywords } = req.body ?? {};

  const safeRating = Math.max(1, Math.min(5, Number(rating) || 5));

  if (!canCallProvider()) {
    return res.json({
      text: buildFallbackReview({ rating: safeRating, businessProfile, customerName, extraNotes }),
      topKeywords: topKeywords || [],
      provider: "demo",
    });
  }

  // Use SEO-optimized prompt with keywords
  const prompt = createSeoOptimizedPrompt({
    rating: safeRating,
    isSatisfied,
    businessProfile,
    customerName,
    extraNotes,
  }, topKeywords || []);

  const requestConfig =
    AI_PROVIDER === "groq"
      ? {
          endpoint: "https://api.groq.com/openai/v1/chat/completions",
          model: AI_MODEL || "llama-3.1-8b-instant",
        }
      : {
          endpoint: "https://api.openai.com/v1/chat/completions",
          model: AI_MODEL || "gpt-4o-mini",
        };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20_000);

  try {
    aiRuntimeState.lastAttemptAt = Date.now();

    const response = await fetch(requestConfig.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${AI_API_KEY}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: requestConfig.model,
        messages: [
          {
            role: "system",
            content: "You are an assistant that writes concise Google review comments.",
          },
          { role: "user", content: prompt },
        ],
        temperature: 0.75,
      }),
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      let errMessage = `${AI_PROVIDER.toUpperCase()} request failed (${response.status})`;
      try {
        const contentType = String(response.headers.get("content-type") || "");
        if (contentType.includes("application/json")) {
          const errData = await response.json();
          if (errData?.error?.message) errMessage = errData.error.message;
        }
      } catch (_) {}
      throw new Error(errMessage);
    }

    const payload = await response.json();
    const text = payload?.choices?.[0]?.message?.content;

    if (typeof text === "string" && text.trim()) {
      const cleaned = sanitizeReview(text);
      if (cleaned) {
        aiRuntimeState.lastProviderError = "";
        aiRuntimeState.lastSuccessfulAt = Date.now();
        return res.json({ text: cleaned, topKeywords: topKeywords || [], provider: AI_PROVIDER });
      }
    }

    throw new Error("AI response did not include review text.");
  } catch (error) {
    clearTimeout(timeoutId);

    if (error?.name === "AbortError") {
      aiRuntimeState.lastProviderError = "AI request timed out.";
      return res.status(504).json({ error: "AI request timed out." });
    }

    const fallbackReason = error instanceof Error ? error.message : "AI provider unavailable.";
    aiRuntimeState.lastProviderError = fallbackReason;

    // Fallback to demo review so the user always gets a result
    return res.json({
      text: buildFallbackReview({ rating: safeRating, businessProfile, customerName, extraNotes }),
      topKeywords: topKeywords || [],
      provider: "demo",
      fallbackReason,
    });
  }
});

export default router;
