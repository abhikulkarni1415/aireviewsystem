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

async function fetchPlaceDetails(placeId) {
  if (!MAPS_API_KEY || !placeId) {
    return { name: "", address: "" };
  }

  // Places API (New)
  try {
    const detailsResponse = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
      {
        method: "GET",
        headers: {
          "X-Goog-Api-Key": MAPS_API_KEY,
          "X-Goog-FieldMask": "displayName,formattedAddress",
        },
      }
    );
    if (detailsResponse.ok) {
      const data = await detailsResponse.json();
      return {
        name: String(data?.displayName?.text || data?.displayName || ""),
        address: String(data?.formattedAddress || ""),
      };
    }
  } catch {
    // Try legacy fallback.
  }

  // Places API (Legacy)
  try {
    const detailsUrl =
      `https://maps.googleapis.com/maps/api/place/details/json` +
      `?place_id=${encodeURIComponent(placeId)}` +
      `&fields=name,formatted_address&key=${encodeURIComponent(MAPS_API_KEY)}`;
    const detailsResponse = await fetch(detailsUrl);
    if (detailsResponse.ok) {
      const data = await detailsResponse.json();
      return {
        name: String(data?.result?.name || ""),
        address: String(data?.result?.formatted_address || ""),
      };
    }
  } catch {
    // Ignore.
  }

  return { name: "", address: "" };
}

async function resolvePlaceIdByText(textQuery) {
  if (!MAPS_API_KEY) {
    return { placeId: "", name: "", address: "" };
  }

  // 1) Places API (New)
  try {
    const newApiResponse = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": MAPS_API_KEY,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress",
      },
      body: JSON.stringify({ textQuery }),
    });

    if (newApiResponse.ok) {
      const payload = await newApiResponse.json();
      const place = payload?.places?.[0];
      const placeId = String(place?.id || "");
      if (placeId) {
        return {
          placeId,
          name: String(place?.displayName?.text || place?.displayName || ""),
          address: String(place?.formattedAddress || ""),
        };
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
      `&inputtype=textquery&fields=place_id,name,formatted_address&key=${encodeURIComponent(MAPS_API_KEY)}`;

    const findPlaceResponse = await fetch(findPlaceUrl);
    if (findPlaceResponse.ok) {
      const payload = await findPlaceResponse.json();
      const candidate = payload?.candidates?.[0];
      const placeId = String(candidate?.place_id || "");
      if (placeId) {
        return {
          placeId,
          name: String(candidate?.name || ""),
          address: String(candidate?.formatted_address || ""),
        };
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
      const result = payload?.results?.[0];
      const placeId = String(result?.place_id || "");
      if (placeId) {
        return {
          placeId,
          name: String(result?.name || ""),
          address: String(result?.formatted_address || ""),
        };
      }
    }
  } catch {
    // Final failure.
  }

  return { placeId: "", name: "", address: "" };
}

router.post("/resolve-placeid", mapsLimiter, async (req, res) => {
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
    let resolvedName = "";
    let resolvedAddress = "";

    if (placeId) {
      // Already have placeId from URL — fetch name/address via details.
      const details = await fetchPlaceDetails(placeId);
      resolvedName = details.name;
      resolvedAddress = details.address;
    }

    if (!placeId && parsed.textQuery) {
      const result = await resolvePlaceIdByText(parsed.textQuery);
      placeId = result.placeId;
      resolvedName = result.name;
      resolvedAddress = result.address;
    }

    // Fallback: compose query from business context when share URL is weak.
    if (!placeId && (businessName || businessLocation)) {
      const composedQuery = `${businessName} ${businessLocation}`.trim();
      if (composedQuery) {
        const result = await resolvePlaceIdByText(composedQuery);
        placeId = result.placeId;
        resolvedName = result.name;
        resolvedAddress = result.address;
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

    return res.json({
      placeId,
      writeReviewUrl,
      businessName: resolvedName,
      businessLocation: resolvedAddress,
    });
  } catch (error) {
    return res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to resolve place ID.",
    });
  }
});

export default router;