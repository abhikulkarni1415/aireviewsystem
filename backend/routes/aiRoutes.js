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
const MAX_UNIQUE_ATTEMPTS = 3;
const RECENT_REVIEWS_LIMIT = 40;
const RECENT_REVIEWS_TTL_MS = 6 * 60 * 60 * 1000;
const recentReviewsByContext = new Map();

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

function sanitizeReview(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
}

function normalizeReviewKey(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pruneRecentReviewContexts() {
  const now = Date.now();
  for (const [key, value] of recentReviewsByContext.entries()) {
    if (!value || now - Number(value.updatedAt || 0) > RECENT_REVIEWS_TTL_MS) {
      recentReviewsByContext.delete(key);
    }
  }
}

function hasRecentReviewForContext(contextKey, reviewText) {
  if (!contextKey) return false;
  pruneRecentReviewContexts();
  const bucket = recentReviewsByContext.get(contextKey);
  if (!bucket || !Array.isArray(bucket.items)) return false;

  const normalized = normalizeReviewKey(reviewText);
  if (!normalized) return false;
  return bucket.items.includes(normalized);
}

function rememberReviewForContext(contextKey, reviewText) {
  if (!contextKey) return;
  pruneRecentReviewContexts();
  const normalized = normalizeReviewKey(reviewText);
  if (!normalized) return;

  const existing = recentReviewsByContext.get(contextKey);
  const items = Array.isArray(existing?.items) ? [...existing.items] : [];
  if (!items.includes(normalized)) {
    items.push(normalized);
  }

  if (items.length > RECENT_REVIEWS_LIMIT) {
    items.splice(0, items.length - RECENT_REVIEWS_LIMIT);
  }

  recentReviewsByContext.set(contextKey, {
    items,
    updatedAt: Date.now(),
  });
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
  const {
    rating,
    isSatisfied,
    businessProfile,
    customerName,
    extraNotes,
    topKeywords,
    variationHint,
    contextKey,
  } = req.body ?? {};

  const safeRating = Math.max(1, Math.min(5, Number(rating) || 5));
  const safeContextKey = String(contextKey || "").trim().slice(0, 120);

  const buildUniqueFallback = () => {
    for (let attempt = 0; attempt < MAX_UNIQUE_ATTEMPTS * 2; attempt += 1) {
      const fallback = sanitizeReview(
        buildFallbackReview({ rating: safeRating, businessProfile, customerName, extraNotes })
      );

      if (!fallback) {
        continue;
      }

      if (!safeContextKey || !hasRecentReviewForContext(safeContextKey, fallback)) {
        rememberReviewForContext(safeContextKey, fallback);
        return fallback;
      }
    }

    const fallback = sanitizeReview(
      buildFallbackReview({ rating: safeRating, businessProfile, customerName, extraNotes })
    );
    rememberReviewForContext(safeContextKey, fallback);
    return fallback;
  };

  if (!canCallProvider()) {
    return res.json({
      text: buildUniqueFallback(),
      topKeywords: topKeywords || [],
      provider: "demo",
    });
  }

  const prompt = createSeoOptimizedPrompt(
    {
      rating: safeRating,
      isSatisfied,
      businessProfile,
      customerName,
      extraNotes,
      variationHint,
    },
    topKeywords || []
  );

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

  try {
    for (let attempt = 0; attempt < MAX_UNIQUE_ATTEMPTS; attempt += 1) {
      aiRuntimeState.lastAttemptAt = Date.now();

      const attemptPrompt =
        attempt === 0
          ? prompt
          : `${prompt}\nRetry variation token: ${Date.now()}-${Math.random()
              .toString(36)
              .slice(2, 10)}-${attempt}. Use noticeably different wording than previous attempts.`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20_000);

      try {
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
              { role: "user", content: attemptPrompt },
            ],
            temperature: 0.85,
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
        const cleaned = sanitizeReview(payload?.choices?.[0]?.message?.content);
        if (!cleaned) {
          continue;
        }

        if (safeContextKey && hasRecentReviewForContext(safeContextKey, cleaned)) {
          continue;
        }

        rememberReviewForContext(safeContextKey, cleaned);
        aiRuntimeState.lastProviderError = "";
        aiRuntimeState.lastSuccessfulAt = Date.now();
        return res.json({ text: cleaned, topKeywords: topKeywords || [], provider: AI_PROVIDER });
      } catch (attemptError) {
        clearTimeout(timeoutId);

        if (attemptError?.name === "AbortError") {
          if (attempt === MAX_UNIQUE_ATTEMPTS - 1) {
            aiRuntimeState.lastProviderError = "AI request timed out.";
            return res.status(504).json({ error: "AI request timed out." });
          }
          continue;
        }

        if (attempt === MAX_UNIQUE_ATTEMPTS - 1) {
          throw attemptError;
        }
      }
    }

    throw new Error("Could not generate a unique review text.");
  } catch (error) {
    const fallbackReason = error instanceof Error ? error.message : "AI provider unavailable.";
    aiRuntimeState.lastProviderError = fallbackReason;

    return res.json({
      text: buildUniqueFallback(),
      topKeywords: topKeywords || [],
      provider: "demo",
      fallbackReason,
    });
  }
});

export default router;
