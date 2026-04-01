import { collection, getDocs, query, where } from "firebase/firestore";
import { db, isFirebaseEnabled, auth } from "./firebase";

// Payment gateway key is intentionally NOT stored here.
// Checkout is processed server-side via /api/payment/checkout.
const BACKEND_URL = String(import.meta.env.VITE_BACKEND_URL || "").replace(/\/$/, "");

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
  // Prefer backend checkout (keeps payment gateway key server-side).
  try {
    const idToken = auth?.currentUser ? await auth.currentUser.getIdToken() : null;

    if (idToken) {
      const response = await fetch(`${BACKEND_URL}/api/payment/checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ ownerUid, planId, amountInr, durationMonths }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data?.transaction) return data.transaction;
      }

      if (response.status >= 400 && response.status < 500) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err?.error || "Checkout request rejected.");
      }
    }
  } catch (error) {
    // Re-throw client errors (4xx) — no fallback for auth/validation failures.
    if (
      error.message &&
      !error.message.includes("fetch") &&
      !error.message.includes("network") &&
      !error.message.includes("unreachable")
    ) {
      throw error;
    }
  }

  // Fallback: write directly to Firestore when backend is unreachable (dev / demo mode).
  if (!isFirebaseEnabled || !db) {
    throw new Error(
      "Firebase is not configured. Please set valid VITE_FIREBASE_* values in .env."
    );
  }

  const { doc, setDoc } = await import("firebase/firestore");
  const { createLocalId } = await import("./storageService");

  function addMonthsFallback(timestamp, monthCount) {
    const d = new Date(Number(timestamp) || Date.now());
    d.setMonth(d.getMonth() + Number(monthCount || 0));
    return d.getTime();
  }

  function normalizeDurationMonthsFallback(durationMonths) {
    const parsed = Number(durationMonths);
    if (!Number.isFinite(parsed) || parsed <= 0) return 1;
    return Math.max(1, Math.round(parsed));
  }

  const safeMonths = normalizeDurationMonthsFallback(durationMonths);
  const startedAt = Date.now();
  const transaction = {
    id: createLocalId("txn"),
    ownerUid,
    planId,
    amountInr,
    durationMonths: safeMonths,
    subscriptionStartAt: startedAt,
    subscriptionEndAt: addMonthsFallback(startedAt, safeMonths),
    status: "success",
    gatewayType: "demo-placeholder",
    createdAt: Date.now(),
    message: "Demo checkout (backend unreachable).",
  };

  try {
    await setDoc(doc(db, "payments", transaction.id), transaction);
    return transaction;
  } catch (error) {
    throw normalizeFirestoreError(error, "Unable to save payment transaction.");
  }
}

export async function listOwnerPayments(ownerUid) {
  if (!isFirebaseEnabled || !db) {
    throw new Error(
      "Firebase is not configured. Please set valid VITE_FIREBASE_* values in .env."
    );
  }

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
