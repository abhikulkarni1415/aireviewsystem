import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db, isFirebaseEnabled } from "./firebase";

function requireFirebase() {
  if (isFirebaseEnabled && db) {
    return;
  }

  throw new Error("Firebase is not configured. Please set valid VITE_FIREBASE_* values in .env.");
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

export async function getRuntimeSettings() {
  requireFirebase();

  try {
    const snapshot = await getDoc(doc(db, "appSettings", "runtime"));
    if (!snapshot.exists()) {
      return {
        aiProvider: "",
        aiModel: "",
        aiApiKey: "",
      };
    }

    const data = snapshot.data();
    return {
      aiProvider: String(data.aiProvider || ""),
      aiModel: String(data.aiModel || ""),
      aiApiKey: String(data.aiApiKey || ""),
      updatedAt: Number(data.updatedAt || 0),
      updatedBy: String(data.updatedBy || ""),
    };
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch runtime settings from Firebase.");
  }
}

export async function saveRuntimeSettings({ aiProvider, aiModel, aiApiKey, updatedBy }) {
  requireFirebase();

  const nextSettings = {
    aiProvider: String(aiProvider || "").trim().toLowerCase(),
    aiModel: String(aiModel || "").trim(),
    aiApiKey: String(aiApiKey || "").trim(),
    updatedAt: Date.now(),
    updatedBy: String(updatedBy || ""),
  };

  try {
    await setDoc(doc(db, "appSettings", "runtime"), nextSettings, { merge: true });
    return nextSettings;
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to update runtime settings in Firebase.");
  }
}

export async function listAllUsers() {
  requireFirebase();

  try {
    const snapshot = await getDocs(collection(db, "users"));
    return snapshot.docs
      .map((item) => item.data())
      .sort((firstItem, secondItem) => Number(secondItem.updatedAt || 0) - Number(firstItem.updatedAt || 0));
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch users from Firebase.");
  }
}

export async function listAllReviewLinks() {
  requireFirebase();

  try {
    const snapshot = await getDocs(collection(db, "reviewLinks"));
    return snapshot.docs
      .map((item) => item.data())
      .sort((firstItem, secondItem) => Number(secondItem.createdAt || 0) - Number(firstItem.createdAt || 0));
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch review links from Firebase.");
  }
}

export async function listAllSubmissions() {
  requireFirebase();

  try {
    const snapshot = await getDocs(collection(db, "reviewSubmissions"));
    return snapshot.docs
      .map((item) => item.data())
      .sort((firstItem, secondItem) => Number(secondItem.createdAt || 0) - Number(firstItem.createdAt || 0));
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch review submissions from Firebase.");
  }
}

export async function listAllPayments() {
  requireFirebase();

  try {
    const snapshot = await getDocs(collection(db, "payments"));
    return snapshot.docs
      .map((item) => item.data())
      .sort((firstItem, secondItem) => Number(secondItem.createdAt || 0) - Number(firstItem.createdAt || 0));
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch payments from Firebase.");
  }
}

export async function listAllContactMessages() {
  requireFirebase();

  try {
    const snapshot = await getDocs(collection(db, "contactMessages"));
    return snapshot.docs
      .map((item) => item.data())
      .sort((firstItem, secondItem) => Number(secondItem.createdAt || 0) - Number(firstItem.createdAt || 0));
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch contact messages from Firebase.");
  }
}

export async function upsertUserProfileByAdmin({ uid, profileInput }) {
  requireFirebase();

  const cleanUid = String(uid || "").trim();
  if (!cleanUid) {
    throw new Error("User UID is required.");
  }

  const nextProfile = {
    uid: cleanUid,
    fullName: String(profileInput.fullName || "").trim(),
    email: String(profileInput.email || "").trim(),
    phoneNumber: String(profileInput.phoneNumber || "").trim(),
    businessName: String(profileInput.businessName || "").trim(),
    businessDescription: String(profileInput.businessDescription || "").trim(),
    businessLocation: String(profileInput.businessLocation || "").trim(),
    productList: Array.isArray(profileInput.productList)
      ? profileInput.productList.map((item) => String(item).trim()).filter(Boolean)
      : String(profileInput.productList || "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
    isAdmin: Boolean(profileInput.isAdmin),
    updatedAt: Date.now(),
  };

  try {
    const userRef = doc(db, "users", cleanUid);
    const snapshot = await getDoc(userRef);
    if (!snapshot.exists()) {
      nextProfile.createdAt = Date.now();
    }

    await setDoc(userRef, nextProfile, { merge: true });
    return nextProfile;
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to save user profile as admin.");
  }
}

export async function deleteUserDataByAdmin(ownerUid) {
  requireFirebase();

  const cleanUid = String(ownerUid || "").trim();
  if (!cleanUid) {
    throw new Error("Owner UID is required.");
  }

  try {
    const [reviewLinksSnapshot, submissionsSnapshot, paymentsSnapshot] = await Promise.all([
      getDocs(query(collection(db, "reviewLinks"), where("ownerUid", "==", cleanUid))),
      getDocs(query(collection(db, "reviewSubmissions"), where("ownerUid", "==", cleanUid))),
      getDocs(query(collection(db, "payments"), where("ownerUid", "==", cleanUid))),
    ]);

    const batch = writeBatch(db);

    reviewLinksSnapshot.docs.forEach((item) => {
      batch.delete(item.ref);
    });

    submissionsSnapshot.docs.forEach((item) => {
      batch.delete(item.ref);
    });

    paymentsSnapshot.docs.forEach((item) => {
      batch.delete(item.ref);
    });

    batch.delete(doc(db, "users", cleanUid));
    await batch.commit();
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to remove user data from Firebase.");
  }
}

export async function removeReviewLinkByAdmin(slug) {
  requireFirebase();

  if (!slug) {
    return;
  }

  try {
    await deleteDoc(doc(db, "reviewLinks", slug));
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to delete review link as admin.");
  }
}
