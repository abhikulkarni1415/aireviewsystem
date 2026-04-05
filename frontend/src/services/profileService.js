import {
  collection,
  doc,
  deleteDoc,
  getDoc,
  getDocs,
  increment,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, isFirebaseEnabled } from "./firebase";
import { createLocalId } from "./storageService";

const RAW_BACKEND_URL = String(import.meta.env.VITE_BACKEND_URL || "").trim();
const SHOULD_USE_PROXY =
  typeof window !== "undefined" &&
  window.location.protocol === "https:" &&
  RAW_BACKEND_URL.startsWith("http://");
const BACKEND_URL = SHOULD_USE_PROXY ? "" : RAW_BACKEND_URL.replace(/\/$/, "");
const GOOGLE_MAPS_API_KEY = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();
let googleMapsScriptPromise = null;

function parseProductList(productListValue) {
  if (Array.isArray(productListValue)) {
    return productListValue.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(productListValue || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function slugify(value) {
  return String(value || "store")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 28);
}

function buildReviewSlug(businessName) {
  const basePart = slugify(businessName) || "store";
  const suffix = createLocalId("link").slice(-6);
  return `${basePart}-${suffix}`;
}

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

function parseMapsShareUrl(rawInput) {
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

  return { error: "Could not extract place details from this URL." };
}

function loadGoogleMapsScript() {
  if (typeof window === "undefined" || !GOOGLE_MAPS_API_KEY) {
    return Promise.resolve(null);
  }

  if (window.google?.maps?.importLibrary) {
    return Promise.resolve(window.google);
  }

  if (googleMapsScriptPromise) {
    return googleMapsScriptPromise;
  }

  googleMapsScriptPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[data-google-maps-loader="true"]');
    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(window.google));
      existingScript.addEventListener("error", () => reject(new Error("Google Maps script failed to load.")));
      return;
    }

    const script = document.createElement("script");
    script.src =
      `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_API_KEY)}` +
      `&libraries=places&loading=async&v=weekly`;
    script.async = true;
    script.defer = true;
    script.dataset.googleMapsLoader = "true";
    script.onload = () => resolve(window.google);
    script.onerror = () => reject(new Error("Google Maps script failed to load."));
    document.head.appendChild(script);
  });

  return googleMapsScriptPromise;
}

async function resolvePlaceIdInBrowser({ googleMapsUrl, businessName, businessLocation }) {
  const parsed = parseMapsShareUrl(googleMapsUrl);

  if (parsed.placeId) {
    // Try to enrich with name/address from Places API.
    if (GOOGLE_MAPS_API_KEY && typeof window !== "undefined") {
      try {
        await loadGoogleMapsScript();
        if (window.google?.maps?.importLibrary) {
          const { Place } = await window.google.maps.importLibrary("places");
          const place = new Place({ id: parsed.placeId });
          await place.fetchFields({ fields: ["displayName", "formattedAddress"] });
          return {
            placeId: parsed.placeId,
            resolvedBusinessName: String(place.displayName || ""),
            resolvedLocation: String(place.formattedAddress || ""),
            source: "url",
          };
        }
      } catch {
        // Fall through — return just the placeId.
      }
    }
    return { placeId: parsed.placeId, resolvedBusinessName: "", resolvedLocation: "", source: "url" };
  }

  await loadGoogleMapsScript();
  if (!window.google?.maps?.importLibrary) {
    return { placeId: "", resolvedBusinessName: "", resolvedLocation: "", error: parsed.error || "Google Maps Places library is unavailable." };
  }

  const { Place } = await window.google.maps.importLibrary("places");

  const queries = [];
  if (parsed.textQuery) {
    queries.push(parsed.textQuery);
  }
  const composedQuery = `${String(businessName || "").trim()} ${String(businessLocation || "").trim()}`.trim();
  if (composedQuery && !queries.includes(composedQuery)) {
    queries.push(composedQuery);
  }

  for (const queryText of queries) {
    const response = await Place.searchByText({
      textQuery: queryText,
      fields: ["id", "displayName", "formattedAddress"],
    });

    const firstPlace = response?.places?.[0];
    const placeId = String(firstPlace?.id || "");
    if (placeId) {
      return {
        placeId,
        resolvedBusinessName: String(firstPlace?.displayName || ""),
        resolvedLocation: String(firstPlace?.formattedAddress || ""),
        source: "browser",
      };
    }
  }

  return { placeId: "", resolvedBusinessName: "", resolvedLocation: "", error: parsed.error || "Could not resolve place ID in browser." };
}

function requireFirebase() {
  if (isFirebaseEnabled && db) {
    return;
  }

  throw new Error(
    "Firebase is not configured. Please set valid VITE_FIREBASE_* values in .env."
  );
}

function normalizeFirestoreError(error, fallbackMessage) {
  const errorCode = typeof error?.code === "string" ? error.code : "";
  const errorMessage = error instanceof Error ? error.message : "";

  if (errorMessage && errorCode) {
    return new Error(`${errorMessage} [${errorCode}]`);
  }

  if (errorMessage) {
    return new Error(errorMessage);
  }

  return new Error(fallbackMessage);
}

export function normalizeProfileInput(profileInput = {}) {
  return {
    fullName: String(profileInput.fullName || "").trim(),
    email: String(profileInput.email || "").trim(),
    phoneNumber: String(profileInput.phoneNumber || "").trim(),
    businessName: String(profileInput.businessName || "").trim(),
    businessDescription: String(profileInput.businessDescription || "").trim(),
    businessLocation: String(profileInput.businessLocation || "").trim(),
    productList: parseProductList(profileInput.productList),
  };
}

export async function saveUserProfile(uid, profileInput) {
  requireFirebase();

  const normalizedProfile = normalizeProfileInput(profileInput);

  try {
    const userRef = doc(db, "users", uid);
    const existingSnapshot = await getDoc(userRef);
    const existingData = existingSnapshot.exists() ? existingSnapshot.data() : {};

    const mergedProfile = {
      ...existingData,
      ...normalizedProfile,
      uid,
      createdAt: existingData.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    await setDoc(userRef, mergedProfile, { merge: true });

    return mergedProfile;
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to save profile in Firebase.");
  }
}

export async function getUserProfile(uid) {
  requireFirebase();

  if (!uid) {
    return null;
  }

  try {
    const snapshot = await getDoc(doc(db, "users", uid));
    if (!snapshot.exists()) {
      return null;
    }

    return snapshot.data();
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch profile from Firebase.");
  }
}

export async function createReviewLink(payload) {
  requireFirebase();

  const subscriptionEndAt = Number(payload.subscriptionEndAt || 0);
  if (!subscriptionEndAt || subscriptionEndAt <= Date.now()) {
    throw new Error("Your subscription has expired. Renew a plan to create or use QR links.");
  }

  const slug = buildReviewSlug(payload.businessName);

  // Resolve place ID on backend so review links can directly open Google write-review.
  let googlePlaceId = "";
  let googleReviewWriteUrl = "";
  let placeIdResolutionError = "";

  // Use pre-resolved place ID from caller to skip redundant resolution.
  if (payload.preResolvedPlaceId) {
    googlePlaceId = extractPlaceIdFromText(payload.preResolvedPlaceId);
  }

  if (!googlePlaceId) {
    try {
      const browserResult = await resolvePlaceIdInBrowser({
        googleMapsUrl: payload.googleMapsUrl,
        businessName: payload.businessName,
        businessLocation: payload.businessLocation,
      });
      googlePlaceId = String(browserResult?.placeId || "");
      if (!googlePlaceId && browserResult?.error) {
        placeIdResolutionError = String(browserResult.error);
      }
    } catch (error) {
      placeIdResolutionError =
        error instanceof Error
          ? error.message
          : "Unable to resolve Place ID in browser.";
    }
  }

  try {
    if (!googlePlaceId && payload.googleMapsUrl) {
      const response = await fetch(`${BACKEND_URL}/api/maps/resolve-placeid`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          googleMapsUrl: payload.googleMapsUrl,
          businessName: payload.businessName,
          businessLocation: payload.businessLocation,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        googlePlaceId = String(data?.placeId || "");
        googleReviewWriteUrl = String(data?.writeReviewUrl || "");
        if (googlePlaceId) {
          placeIdResolutionError = "";
        }
      } else {
        const errorPayload = await response.json().catch(() => ({}));
        placeIdResolutionError = String(
          errorPayload?.error || "Unable to resolve Place ID from backend resolver."
        );
      }
    }
  } catch (error) {
    placeIdResolutionError =
      error instanceof Error
        ? error.message
        : "Unable to resolve Place ID due to resolver/network issue.";
  }

  // Last-resort fallback: extract place ID directly from pasted URL.
  if (!googlePlaceId) {
    googlePlaceId = extractPlaceIdFromText(payload.googleMapsUrl);
    if (googlePlaceId) {
      placeIdResolutionError = "";
    }
  }

  // Manual fallback: allow user-entered Place ID only when auto resolution failed.
  if (!googlePlaceId) {
    googlePlaceId = extractPlaceIdFromText(payload.manualPlaceId);
    if (googlePlaceId) {
      placeIdResolutionError = "";
    }
  }

  // Hard requirement: QR links must always have a Place ID.
  if (!googlePlaceId) {
    const resolverMessage =
      placeIdResolutionError ||
      "Could not resolve Place ID automatically from the provided Google Maps URL.";
    throw new Error(`${resolverMessage} Please add Place ID manually to generate QR.`);
  }

  if (!googleReviewWriteUrl && googlePlaceId) {
    googleReviewWriteUrl =
      `https://search.google.com/local/writereview?placeid=${encodeURIComponent(googlePlaceId)}`;
  }

  const reviewLink = {
    slug,
    ownerUid: payload.ownerUid,
    businessName: payload.businessName,
    businessLocation: payload.businessLocation || "",
    businessDescription: payload.businessDescription || "",
    googleMapsUrl: payload.googleMapsUrl,
    googlePlaceId,
    googleReviewWriteUrl,
    placeIdResolutionError,
    productList: parseProductList(payload.productList),
    planId: String(payload.planId || ""),
    durationMonths: Number(payload.durationMonths || 0),
    subscriptionStartAt: Number(payload.subscriptionStartAt || 0),
    subscriptionEndAt,
    createdAt: Date.now(),
    clicks: 0,
  };

  try {
    await setDoc(doc(db, "reviewLinks", slug), reviewLink);
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to create review link in Firebase.");
  }

  return reviewLink;
}

export async function createReviewLinkAdmin(payload) {
  requireFirebase();

  const slug = buildReviewSlug(payload.businessName);

  let googlePlaceId = "";
  let googleReviewWriteUrl = "";
  let placeIdResolutionError = "";

  if (payload.preResolvedPlaceId) {
    googlePlaceId = extractPlaceIdFromText(payload.preResolvedPlaceId);
  }

  if (!googlePlaceId) {
    try {
      const browserResult = await resolvePlaceIdInBrowser({
        googleMapsUrl: payload.googleMapsUrl,
        businessName: payload.businessName,
        businessLocation: payload.businessLocation,
      });
      googlePlaceId = String(browserResult?.placeId || "");
      if (!googlePlaceId && browserResult?.error) {
        placeIdResolutionError = String(browserResult.error);
      }
    } catch (error) {
      placeIdResolutionError = error instanceof Error ? error.message : "Unable to resolve Place ID in browser.";
    }
  }

  try {
    if (!googlePlaceId && payload.googleMapsUrl) {
      const response = await fetch(`${BACKEND_URL}/api/maps/resolve-placeid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          googleMapsUrl: payload.googleMapsUrl,
          businessName: payload.businessName,
          businessLocation: payload.businessLocation,
        }),
      });
      if (response.ok) {
        const data = await response.json();
        googlePlaceId = String(data?.placeId || "");
        googleReviewWriteUrl = String(data?.writeReviewUrl || "");
        if (googlePlaceId) placeIdResolutionError = "";
      } else {
        const errorPayload = await response.json().catch(() => ({}));
        placeIdResolutionError = String(errorPayload?.error || "Unable to resolve Place ID from backend resolver.");
      }
    }
  } catch (error) {
    placeIdResolutionError = error instanceof Error ? error.message : "Unable to resolve Place ID due to resolver/network issue.";
  }

  if (!googlePlaceId) {
    googlePlaceId = extractPlaceIdFromText(payload.googleMapsUrl);
    if (googlePlaceId) placeIdResolutionError = "";
  }

  if (!googlePlaceId && payload.manualPlaceId) {
    googlePlaceId = extractPlaceIdFromText(payload.manualPlaceId);
    if (googlePlaceId) placeIdResolutionError = "";
  }

  if (!googlePlaceId) {
    const resolverMessage = placeIdResolutionError || "Could not resolve Place ID from the provided Google Maps URL.";
    throw new Error(`${resolverMessage} Please enter the Place ID manually.`);
  }

  if (!googleReviewWriteUrl && googlePlaceId) {
    googleReviewWriteUrl = `https://search.google.com/local/writereview?placeid=${encodeURIComponent(googlePlaceId)}`;
  }

  const reviewLink = {
    slug,
    ownerUid: payload.ownerUid,
    businessName: payload.businessName,
    businessLocation: payload.businessLocation || "",
    businessDescription: payload.businessDescription || "",
    googleMapsUrl: payload.googleMapsUrl,
    googlePlaceId,
    googleReviewWriteUrl,
    placeIdResolutionError,
    productList: parseProductList(payload.productList),
    planId: String(payload.planId || "admin"),
    durationMonths: Number(payload.durationMonths || 0),
    subscriptionStartAt: Number(payload.subscriptionStartAt || 0),
    subscriptionEndAt: Number(payload.subscriptionEndAt || 0),
    createdByAdmin: true,
    createdAt: Date.now(),
    clicks: 0,
  };

  try {
    await setDoc(doc(db, "reviewLinks", slug), reviewLink);
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to create review link in Firebase.");
  }

  return reviewLink;
}

export async function getReviewLinkBySlug(slug) {
  requireFirebase();

  if (!slug) {
    return null;
  }

  try {
    const snapshot = await getDoc(doc(db, "reviewLinks", slug));
    if (!snapshot.exists()) {
      return null;
    }

    return snapshot.data();
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch review link from Firebase.");
  }
}

export function isReviewLinkExpired(reviewLink) {
  const expiresAt = Number(reviewLink?.subscriptionEndAt || 0);
  if (!expiresAt) {
    return false;
  }

  return expiresAt <= Date.now();
}

export async function incrementReviewLinkClick(slug) {
  requireFirebase();

  if (!slug) {
    return;
  }

  try {
    await updateDoc(doc(db, "reviewLinks", slug), {
      clicks: increment(1),
    });
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to update review link click in Firebase.");
  }
}

export async function getReviewLinksByOwner(ownerUid) {
  requireFirebase();

  if (!ownerUid) {
    return [];
  }

  try {
    const linkQuery = query(
      collection(db, "reviewLinks"),
      where("ownerUid", "==", ownerUid)
    );
    const snapshot = await getDocs(linkQuery);

    const firebaseLinks = snapshot.docs
      .map((item) => item.data())
      .sort((firstItem, secondItem) => secondItem.createdAt - firstItem.createdAt);

    return firebaseLinks;
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch review links from Firebase.");
  }
}

export async function deleteReviewLink(slug) {
  requireFirebase();

  if (!slug) {
    return;
  }

  try {
    await deleteDoc(doc(db, "reviewLinks", slug));
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to delete review link from Firebase.");
  }
}

export async function saveReviewSubmission(payload) {
  requireFirebase();

  const reviewSubmission = {
    id: createLocalId("review"),
    slug: payload.slug,
    ownerUid: payload.ownerUid,
    rating: Number(payload.rating),
    reviewText: String(payload.reviewText || "").trim(),
    customerName: String(payload.customerName || "").trim(),
    createdAt: Date.now(),
  };

  try {
    await setDoc(doc(db, "reviewSubmissions", reviewSubmission.id), reviewSubmission);
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to save review submission in Firebase.");
  }

  return reviewSubmission;
}

export async function saveLowRatingFeedback(payload) {
  requireFirebase();

  const lowRatingFeedback = {
    id: createLocalId("feedback"),
    slug: payload.slug,
    ownerUid: payload.ownerUid,
    rating: Number(payload.rating),
    reviewText: String(payload.reviewText || "").trim(),
    customerName: String(payload.customerName || "").trim(),
    extraNotes: String(payload.extraNotes || "").trim(),
    createdAt: Date.now(),
  };

  try {
    await setDoc(doc(db, "lowRatingFeedback", lowRatingFeedback.id), lowRatingFeedback);
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to save low rating feedback in Firebase.");
  }

  return lowRatingFeedback;
}

export async function getLowRatingFeedbackByOwner(ownerUid) {
  requireFirebase();

  if (!ownerUid || typeof ownerUid !== "string") {
    return [];
  }

  try {
    const q = query(collection(db, "lowRatingFeedback"), where("ownerUid", "==", ownerUid));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((doc) => ({ ...doc.data() }));
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to load low rating feedback from Firebase.");
  }
}

export async function resolveGooglePlaceId({ googleMapsUrl, businessName, businessLocation, manualPlaceId = "" }) {
  let placeId = "";
  let error = "";
  let resolvedBusinessName = "";
  let resolvedLocation = "";

  try {
    const browserResult = await resolvePlaceIdInBrowser({
      googleMapsUrl,
      businessName,
      businessLocation,
    });
    placeId = String(browserResult?.placeId || "");
    resolvedBusinessName = String(browserResult?.resolvedBusinessName || "");
    resolvedLocation = String(browserResult?.resolvedLocation || "");
    if (!placeId && browserResult?.error) {
      error = String(browserResult.error);
    }
  } catch (resolveError) {
    error = resolveError instanceof Error ? resolveError.message : "Unable to resolve Place ID in browser.";
  }

  try {
    if (!placeId && googleMapsUrl) {
      const response = await fetch(`${BACKEND_URL}/api/maps/resolve-placeid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ googleMapsUrl, businessName, businessLocation }),
      });
      if (response.ok) {
        const data = await response.json();
        placeId = String(data?.placeId || "");
        if (data?.businessName) resolvedBusinessName = String(data.businessName);
        if (data?.businessLocation) resolvedLocation = String(data.businessLocation);
        if (placeId) error = "";
      } else {
        const errorPayload = await response.json().catch(() => ({}));
        error = String(errorPayload?.error || "Unable to resolve Place ID from backend.");
      }
    }
  } catch (resolveError) {
    error = resolveError instanceof Error ? resolveError.message : "Unable to resolve Place ID due to network issue.";
  }

  if (!placeId) {
    placeId = extractPlaceIdFromText(googleMapsUrl);
    if (placeId) error = "";
  }

  if (!placeId && manualPlaceId) {
    placeId = extractPlaceIdFromText(manualPlaceId);
    if (placeId) error = "";
  }

  return { placeId, error, resolvedBusinessName, resolvedLocation };
}

export async function updateReviewLinksSubscription(ownerUid, { subscriptionStartAt, subscriptionEndAt, planId, durationMonths }) {
  requireFirebase();

  if (!ownerUid) {
    return;
  }

  try {
    const linkQuery = query(
      collection(db, "reviewLinks"),
      where("ownerUid", "==", ownerUid)
    );
    const snapshot = await getDocs(linkQuery);
    await Promise.all(
      snapshot.docs.map((item) =>
        updateDoc(doc(db, "reviewLinks", item.id), {
          subscriptionStartAt: Number(subscriptionStartAt || 0),
          subscriptionEndAt: Number(subscriptionEndAt || 0),
          planId: String(planId || ""),
          durationMonths: Number(durationMonths || 0),
        })
      )
    );
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to update review links subscription.");
  }
}

export async function getSubmissionsByOwner(ownerUid) {
  requireFirebase();

  if (!ownerUid) {
    return [];
  }

  try {
    const submissionQuery = query(
      collection(db, "reviewSubmissions"),
      where("ownerUid", "==", ownerUid)
    );
    const snapshot = await getDocs(submissionQuery);

    const firebaseSubmissions = snapshot.docs
      .map((item) => item.data())
      .sort((firstItem, secondItem) => secondItem.createdAt - firstItem.createdAt);

    return firebaseSubmissions;
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch submissions from Firebase.");
  }
}
