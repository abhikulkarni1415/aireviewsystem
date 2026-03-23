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
  const reviewLink = {
    slug,
    ownerUid: payload.ownerUid,
    businessName: payload.businessName,
    businessLocation: payload.businessLocation || "",
    businessDescription: payload.businessDescription || "",
    googleMapsUrl: payload.googleMapsUrl,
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
