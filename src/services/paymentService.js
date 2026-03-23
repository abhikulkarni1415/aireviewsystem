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

function addMonths(timestamp, monthCount) {
  const nextDate = new Date(Number(timestamp) || Date.now());
  nextDate.setMonth(nextDate.getMonth() + Number(monthCount || 0));
  return nextDate.getTime();
}

function normalizeDurationMonths(durationMonths) {
  const parsedMonths = Number(durationMonths);
  if (!Number.isFinite(parsedMonths) || parsedMonths <= 0) {
    return 1;
  }

  return Math.max(1, Math.round(parsedMonths));
}

export function buildSubscriptionWindow({ durationMonths, startAt = Date.now() }) {
  const safeMonths = normalizeDurationMonths(durationMonths);
  const startedAt = Number(startAt) || Date.now();
  const endsAt = addMonths(startedAt, safeMonths);

  return {
    durationMonths: safeMonths,
    subscriptionStartAt: startedAt,
    subscriptionEndAt: endsAt,
  };
}

export function getRemainingDurationLabel(subscriptionEndAt) {
  const remainingMs = Number(subscriptionEndAt || 0) - Date.now();
  if (remainingMs <= 0) {
    return "Expired";
  }

  const totalHours = Math.floor(remainingMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;

  if (days > 0) {
    return `${days}d ${hours}h`;
  }

  return `${Math.max(hours, 1)}h`;
}

export function getActiveSubscriptionFromPayments(paymentList) {
  const sortedPayments = Array.isArray(paymentList)
    ? [...paymentList].sort((firstItem, secondItem) =>
        Number(secondItem.subscriptionEndAt || 0) - Number(firstItem.subscriptionEndAt || 0)
      )
    : [];

  const now = Date.now();
  const activePayment = sortedPayments.find((paymentItem) => {
    if (paymentItem.status && paymentItem.status !== "success") {
      return false;
    }

    return Number(paymentItem.subscriptionEndAt || 0) > now;
  });

  if (!activePayment) {
    return null;
  }

  return {
    planId: activePayment.planId,
    durationMonths: Number(activePayment.durationMonths || 0),
    subscriptionStartAt: Number(activePayment.subscriptionStartAt || 0),
    subscriptionEndAt: Number(activePayment.subscriptionEndAt || 0),
    paymentId: activePayment.id,
  };
}

export async function startTemporaryCheckout({ ownerUid, planId, amountInr, durationMonths }) {
  requireFirebase();

  const subscriptionWindow = buildSubscriptionWindow({ durationMonths });

  const transaction = {
    id: createLocalId("txn"),
    ownerUid,
    planId,
    amountInr,
    durationMonths: subscriptionWindow.durationMonths,
    subscriptionStartAt: subscriptionWindow.subscriptionStartAt,
    subscriptionEndAt: subscriptionWindow.subscriptionEndAt,
    status: "success",
    gatewayType: isGatewayConfigured() ? "configured-placeholder" : "demo-placeholder",
    createdAt: Date.now(),
    message: "Temporary checkout created and subscription activated.",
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
