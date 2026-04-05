/**
 * Backend SEO keyword service (Node.js version)
 * Mirrors the frontend implementation for consistency
 */

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for", "of", "with", "is", "was", "are", "be", "been",
  "have", "has", "had", "do", "does", "did", "will", "would", "could", "should", "may", "might", "must", "can",
  "i", "you", "he", "she", "it", "we", "they", "this", "that", "these", "those", "what", "which", "who", "when", "where", "why", "how",
  "very", "so", "as", "just", "only", "its", "my", "your", "his", "her", "our", "their", "from", "about", "by", "up", "down", "out", "if"
]);

const SECTION_WEIGHTS = {
  extraNotes: 2.5,
  businessName: 2.0,
  productList: 2.0,
  businessDescription: 1.5,
  location: 1.5,
  rating: 1.0,
};

function tokenizeText(text) {
  if (!text || typeof text !== "string") return [];
  
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

function calculateKeywordScores(tokens, weight = 1) {
  const scores = {};
  tokens.forEach((token) => {
    scores[token] = (scores[token] || 0) + weight;
  });
  return scores;
}

function mergeKeywordScores(...scoreObjects) {
  const merged = {};
  scoreObjects.forEach((obj) => {
    Object.entries(obj).forEach(([keyword, score]) => {
      merged[keyword] = (merged[keyword] || 0) + score;
    });
  });
  return merged;
}

function extractPhrases(text, minWords = 2, maxWords = 3) {
  if (!text || typeof text !== "string") return [];
  
  const tokens = tokenizeText(text);
  const phrases = [];
  
  for (let i = 0; i < tokens.length - minWords + 1; i++) {
    for (let len = minWords; len <= Math.min(maxWords, tokens.length - i); len++) {
      const phrase = tokens.slice(i, i + len).join(" ");
      if (!phrase.split(" ").every((w) => STOP_WORDS.has(w))) {
        phrases.push(phrase);
      }
    }
  }
  
  return phrases;
}

export function generateSeoKeywords(data = {}) {
  const { rating, businessProfile = {}, extraNotes = "", customerName = "" } = data;
  
  const allScores = {};
  
  if (extraNotes) {
    const tokens = tokenizeText(extraNotes);
    const phrases = extractPhrases(extraNotes, 2, 3);
    const scores = calculateKeywordScores([...tokens, ...phrases], SECTION_WEIGHTS.extraNotes);
    Object.assign(allScores, mergeKeywordScores(allScores, scores));
  }
  
  if (businessProfile.businessName) {
    const tokens = tokenizeText(businessProfile.businessName);
    const scores = calculateKeywordScores(tokens, SECTION_WEIGHTS.businessName);
    Object.assign(allScores, mergeKeywordScores(allScores, scores));
  }
  
  if (Array.isArray(businessProfile.productList) && businessProfile.productList.length > 0) {
    businessProfile.productList.forEach((product) => {
      const tokens = tokenizeText(product);
      const scores = calculateKeywordScores(tokens, SECTION_WEIGHTS.productList);
      Object.assign(allScores, mergeKeywordScores(allScores, scores));
    });
  }
  
  if (businessProfile.businessDescription) {
    const tokens = tokenizeText(businessProfile.businessDescription);
    const phrases = extractPhrases(businessProfile.businessDescription, 2, 2);
    const scores = calculateKeywordScores([...tokens, ...phrases], SECTION_WEIGHTS.businessDescription);
    Object.assign(allScores, mergeKeywordScores(allScores, scores));
  }
  
  if (businessProfile.businessLocation) {
    const tokens = tokenizeText(businessProfile.businessLocation);
    const scores = calculateKeywordScores(tokens, SECTION_WEIGHTS.location);
    Object.assign(allScores, mergeKeywordScores(allScores, scores));
  }
  
  const ratingKeyword = rating >= 4 ? "best" : rating === 3 ? "good" : "service";
  allScores[ratingKeyword] = (allScores[ratingKeyword] || 0) + SECTION_WEIGHTS.rating;
  
  const sortedKeywords = Object.entries(allScores)
    .sort(([, scoreA], [, scoreB]) => scoreB - scoreA)
    .map(([keyword]) => keyword);
  
  const topKeywords = sortedKeywords.slice(0, 7);
  const allKeywords = [...new Set(sortedKeywords)];
  
  return {
    keywords: allKeywords,
    topKeywords,
    keywordScores: allScores,
  };
}

export function createSeoOptimizedPrompt({ rating, isSatisfied, businessProfile = {}, customerName = "", extraNotes = "" }, topKeywords = []) {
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
  
  let keywordInstruction = "";
  if (topKeywords && topKeywords.length > 0) {
    const topKeywordsList = topKeywords.slice(0, 5).join(", ");
    keywordInstruction = `\n\nSEO OPTIMIZATION: Naturally incorporate 2-3 of these key terms when possible: ${topKeywordsList}. Make it sound authentic and natural - do NOT force keywords or make the review awkward.`;
  }

  return `Write one Google review comment in plain English.
${toneInstruction}

Business Name: ${businessName}
Business Description: ${businessDescription}
Location: ${location}
Products: ${products}
Rating: ${rating}/5
Customer Name: ${safeCustomerName}
Extra Notes: ${safeExtraNotes}
Constraints: 12-28 words, short and sweet, use very simple layman language ("lemon language" style), authentic tone, no hashtags, no emojis. If extra notes are provided, blend them naturally into the sentence instead of simply appending them at the end.${keywordInstruction}
Output format: return only plain review sentence(s). Do not return React, JSX, HTML, JSON, markdown, labels, or code fences.`;
}
