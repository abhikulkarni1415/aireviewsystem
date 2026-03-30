import { collection, doc, getDocs, query, setDoc } from "firebase/firestore";
import { db, isFirebaseEnabled } from "./firebase";
import { createLocalId } from "./storageService";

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

export async function saveContactMessage(payload) {
  requireFirebase();

  const message = {
    id: createLocalId("support"),
    inquiryType: String(payload.inquiryType || "contact").trim().toLowerCase(),
    name: String(payload.name || "").trim(),
    email: String(payload.email || "").trim(),
    phoneCountryCode: String(payload.phoneCountryCode || "").trim(),
    phoneNumber: String(payload.phoneNumber || "").trim(),
    subject: String(payload.subject || "").trim(),
    message: String(payload.message || "").trim(),
    createdAt: Date.now(),
    status: "new",
  };

  try {
    await setDoc(doc(db, "contactMessages", message.id), message);
    return message;
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to save contact message in Firebase.");
  }
}

export async function listContactMessages() {
  requireFirebase();

  try {
    const snapshot = await getDocs(query(collection(db, "contactMessages")));
    return snapshot.docs
      .map((item) => item.data())
      .sort((firstItem, secondItem) => Number(secondItem.createdAt || 0) - Number(firstItem.createdAt || 0));
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch contact messages from Firebase.");
  }
}
