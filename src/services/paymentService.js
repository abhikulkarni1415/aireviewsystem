import { collection, doc, getDocs, query, setDoc, where } from "firebase/firestore";
import { db, isFirebaseEnabled } from "./firebase";
import { createLocalId } from "./storageService";

const paymentGatewayKey = String(import.meta.env.VITE_PAYMENT_GATEWAY_KEY || "");

function isGatewayConfigured() {
  return paymentGatewayKey.length > 0 && !paymentGatewayKey.startsWith("TEMP_");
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

export async function startTemporaryCheckout({ ownerUid, planId, amountInr }) {
  requireFirebase();

  const transaction = {
    id: createLocalId("txn"),
    ownerUid,
    planId,
    amountInr,
    status: "pending",
    gatewayType: isGatewayConfigured() ? "configured-placeholder" : "demo-placeholder",
    createdAt: Date.now(),
    message:
      "Temporary checkout created. Replace this with Razorpay, Stripe, PayU, or your preferred provider.",
  };

  try {
    await setDoc(doc(db, "payments", transaction.id), transaction);
    return transaction;
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to save payment transaction in Firebase.");
  }
}

export async function listOwnerPayments(ownerUid) {
  requireFirebase();

  if (!ownerUid) {
    return [];
  }

  try {
    const paymentQuery = query(collection(db, "payments"), where("ownerUid", "==", ownerUid));
    const snapshot = await getDocs(paymentQuery);

    const firebasePayments = snapshot.docs
      .map((item) => item.data())
      .sort((firstItem, secondItem) => secondItem.createdAt - firstItem.createdAt);

    return firebasePayments;
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to fetch payment logs from Firebase.");
  }
}
