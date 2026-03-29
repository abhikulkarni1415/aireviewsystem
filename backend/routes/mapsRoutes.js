import { Router } from "express";
import rateLimit from "express-rate-limit";

const router = Router();

const MAPS_API_KEY = String(
  process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || ""
).trim();

const mapsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Place lookup limit reached. Please try again in a minute." },
});

function extractPlaceIdFromText(value) {
  const match = String(value || "").match(/ChI[A-Za-z0-9_-]{8,}/);
  return match ? match[0] : "";
}

function decodeSegment(value) {
  const plusAsSpace = String(value || "").replace(/\+/g, " ");
  try {
    return decodeURIComponent(plusAsSpace);
  } catch {
    return plusAsSpace;
  }
}

function isGoogleMapsHost(hostname) {
  return (
    hostname === "maps.app.goo.gl" ||
    hostname === "goo.gl" ||
    /(^|\.)google\.[a-z.]+$/i.test(hostname)
  );
}

function parseShareUrl(rawInput) {
  const directPlaceId = extractPlaceIdFromText(rawInput);
  if (directPlaceId) {
    return { placeId: directPlaceId };
  }

  const inputWithProtocol = /^https?:\/\//i.test(rawInput)
    ? rawInput
    : `https://${rawInput}`;

  let url;
  try {
    url = new URL(inputWithProtocol);
  } catch {
    return { error: "Paste a valid Google Maps share URL." };
  }

  if (!isGoogleMapsHost(url.hostname.toLowerCase())) {
    return { error: "Use a Google Maps share URL." };
  }

  const queryPlaceId =
    url.searchParams.get("query_place_id") || url.searchParams.get("place_id");
  const queryPlaceIdMatch = queryPlaceId ? extractPlaceIdFromText(queryPlaceId) : "";
  if (queryPlaceIdMatch) {
    return { placeId: queryPlaceIdMatch };
  }

  const queryText = url.searchParams.get("q") || url.searchParams.get("query");
  if (queryText) {
    const placeIdFromQuery = extractPlaceIdFromText(queryText);
    if (placeIdFromQuery) {
      return { placeId: placeIdFromQuery };
    }

    const cleanedQuery = queryText.replace(/^place_id:/i, "").trim();
    if (cleanedQuery) {
      return { textQuery: decodeSegment(cleanedQuery) };
    }
  }

  const dataValue = url.searchParams.get("data");
  const placeIdFromData = dataValue ? extractPlaceIdFromText(dataValue) : "";
  if (placeIdFromData) {
    return { placeId: placeIdFromData };
  }

  const pathSegments = url.pathname
    .split("/")
    .filter(Boolean)
    .map((segment) => decodeSegment(segment));
  const placeIndex = pathSegments.indexOf("place");
  if (placeIndex >= 0 && pathSegments[placeIndex + 1]) {
    return { textQuery: pathSegments[placeIndex + 1] };
  }

  const searchIndex = pathSegments.indexOf("search");
  if (searchIndex >= 0 && pathSegments[searchIndex + 1]) {
    return { textQuery: pathSegments[searchIndex + 1] };
  }

  const coordsMatch = url.href.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (coordsMatch) {
    return { textQuery: `${coordsMatch[1]},${coordsMatch[2]}` };
  }

  if (url.hostname.toLowerCase() === "maps.app.goo.gl") {
    return {
      error:
        "Short link detected. Open it once and paste the expanded URL from your browser address bar.",
    };
  }

  return { error: "Could not extract place details from this URL." };
}

async function expandShortGoogleMapsUrl(rawInput) {
  const inputWithProtocol = /^https?:\/\//i.test(rawInput)
    ? rawInput
    : `https://${rawInput}`;

  let url;
  try {
    url = new URL(inputWithProtocol);
  } catch {
    return "";
  }

  const hostname = url.hostname.toLowerCase();
  const isShortHost = hostname === "maps.app.goo.gl" || hostname === "goo.gl";
  if (!isShortHost) {
    return "";
  }

  try {
    const response = await fetch(url.toString(), {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0",
      },
    });

    const finalUrl = String(response?.url || "");
    return finalUrl && finalUrl !== url.toString() ? finalUrl : "";
  } catch {
    return "";
  }
}

async function resolvePlaceIdByText(textQuery) {
  if (!MAPS_API_KEY) {
    return "";
  }

  // 1) Places API (New)
  try {
    const newApiResponse = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": MAPS_API_KEY,
        "X-Goog-FieldMask": "places.id",
      },
      body: JSON.stringify({ textQuery }),
    });

    if (newApiResponse.ok) {
      const payload = await newApiResponse.json();
      const placeId = String(payload?.places?.[0]?.id || "");
      if (placeId) {
        return placeId;
      }
    }
  } catch {
    // Try legacy fallbacks below.
  }

  // 2) Places API (Legacy) - Find Place From Text
  try {
    const findPlaceUrl =
      `https://maps.googleapis.com/maps/api/place/findplacefromtext/json` +
      `?input=${encodeURIComponent(textQuery)}` +
      `&inputtype=textquery&fields=place_id&key=${encodeURIComponent(MAPS_API_KEY)}`;

    const findPlaceResponse = await fetch(findPlaceUrl);
    if (findPlaceResponse.ok) {
      const payload = await findPlaceResponse.json();
      const placeId = String(payload?.candidates?.[0]?.place_id || "");
      if (placeId) {
        return placeId;
      }
    }
  } catch {
    // Try final fallback.
  }

  // 3) Places API (Legacy) - Text Search
  try {
    const textSearchUrl =
      `https://maps.googleapis.com/maps/api/place/textsearch/json` +
      `?query=${encodeURIComponent(textQuery)}` +
      `&key=${encodeURIComponent(MAPS_API_KEY)}`;

    const textSearchResponse = await fetch(textSearchUrl);
    if (textSearchResponse.ok) {
      const payload = await textSearchResponse.json();
      const placeId = String(payload?.results?.[0]?.place_id || "");
      if (placeId) {
        return placeId;
      }
    }
  } catch {
    // Final failure.
  }

  return "";
}

router.post("/resolve-placeid", mapsLimiter, async (req, res) => {
    debugger;
  const googleMapsUrl = String(req.body?.googleMapsUrl || "").trim();
  const businessName = String(req.body?.businessName || "").trim();
  const businessLocation = String(req.body?.businessLocation || "").trim();

  if (!googleMapsUrl) {
    return res.status(400).json({ error: "googleMapsUrl is required." });
  }

  try {
    let parsed = parseShareUrl(googleMapsUrl);
    let parseError = String(parsed?.error || "");
    if (parsed.error) {
      const expandedUrl = await expandShortGoogleMapsUrl(googleMapsUrl);
      if (expandedUrl) {
        parsed = parseShareUrl(expandedUrl);
        parseError = String(parsed?.error || parseError);
      }
    }

    let placeId = String(parsed.placeId || "");
    if (!placeId && parsed.textQuery) {
      placeId = await resolvePlaceIdByText(parsed.textQuery);
    }

    // Fallback: compose query from business context when share URL is weak.
    if (!placeId && (businessName || businessLocation)) {
      const composedQuery = `${businessName} ${businessLocation}`.trim();
      if (composedQuery) {
        placeId = await resolvePlaceIdByText(composedQuery);
      }
    }

    if (!placeId && !MAPS_API_KEY) {
      return res.status(424).json({
        error:
          "Google Maps API key is missing on backend. Set GOOGLE_MAPS_API_KEY in backend/.env to resolve place IDs from text URLs.",
      });
    }

    if (!placeId) {
      return res.status(404).json({
        error: parseError || "Could not resolve place ID from this URL.",
      });
    }

    const writeReviewUrl = `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;

    return res.json({ placeId, writeReviewUrl });
  } catch (error) {
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to resolve place ID.",
    });
  }
});

export default router;