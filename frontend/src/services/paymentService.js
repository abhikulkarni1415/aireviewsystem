import { collection, getDocs, query, where } from "firebase/firestore";
import { db, isFirebaseEnabled, auth } from "./firebase";

// Payment gateway key is intentionally NOT stored here.
// Checkout is processed server-side via /api/payment/checkout.
const RAW_BACKEND_URL = String(import.meta.env.VITE_BACKEND_URL || "").trim();
const SHOULD_USE_PROXY =
  typeof window !== "undefined" &&
  window.location.protocol === "https:" &&
  RAW_BACKEND_URL.startsWith("http://");
const BACKEND_URL = SHOULD_USE_PROXY ? "" : RAW_BACKEND_URL.replace(/\/$/, "");
const IS_PRODUCTION = Boolean(import.meta.env.PROD);
const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
const CHECKOUT_TIMEOUT_MS = 2 * 60 * 1000;
let razorpayScriptPromise = null;

function requireBackendUrl() {
  if (!BACKEND_URL && !SHOULD_USE_PROXY) {
    throw new Error(
      "VITE_BACKEND_URL is missing. Set it to your deployed backend URL in Netlify environment variables."
    );
  }
}

async function parseJsonOrThrow(response, fallbackMessage) {
  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    throw new Error(`${fallbackMessage} Received non-JSON response.`);
  }

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload?.error || `${fallbackMessage} (${response.status})`);
  }

  return payload;
}

function loadRazorpayScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay checkout is only available in browser."));
  }

  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }

  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(window.Razorpay));
      existingScript.addEventListener("error", () => reject(new Error("Failed to load Razorpay checkout SDK.")));
      return;
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.dataset.razorpayCheckout = "true";
    script.onload = () => resolve(window.Razorpay);
    script.onerror = () => reject(new Error("Failed to load Razorpay checkout SDK."));
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

async function createOrder({ idToken, planId, amountInr, durationMonths }) {
  const response = await fetch(`${BACKEND_URL}/api/payment/create-order`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ planId, amountInr, durationMonths }),
  });

  return parseJsonOrThrow(response, "Unable to create payment order.");
}

async function verifyOrder({
  idToken,
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
  planId,
  amountInr,
  durationMonths,
}) {
  const response = await fetch(`${BACKEND_URL}/api/payment/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      planId,
      amountInr,
      durationMonths,
    }),
  });

  return parseJsonOrThrow(response, "Unable to verify payment.");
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
  const idToken = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
  if (!idToken) {
    throw new Error("Please sign in again before starting checkout.");
  }

  requireBackendUrl();

  const orderData = await createOrder({ idToken, planId, amountInr, durationMonths });

  const bypassEnabled = Boolean(
    orderData?.bypass || String(orderData?.gatewayMode || "").toLowerCase() === "bypass"
  );
  const razorpayKeyId = String(orderData?.keyId || "");
  const orderId = String(orderData?.order?.id || "");
  const orderAmount = Number(orderData?.order?.amount || 0);
  const orderCurrency = String(orderData?.order?.currency || "INR");

  if (!orderId || !orderAmount) {
    throw new Error("Payment order response is invalid.");
  }

  if (bypassEnabled) {
    const verified = await verifyOrder({
      idToken,
      razorpay_order_id: orderId,
      razorpay_payment_id: `demo_payment_${Date.now()}`,
      razorpay_signature: "bypass",
      planId,
      amountInr,
      durationMonths,
    });

    if (verified?.transaction) {
      return verified.transaction;
    }

    throw new Error("Temporary payment bypass did not return a transaction record.");
  }

  await loadRazorpayScript();

  if (!razorpayKeyId) {
    throw new Error("Razorpay key is missing from payment order response.");
  }

  const checkoutResult = await new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) {
        return;
      }

      settled = true;
      reject(new Error("Payment session timed out. Please try checkout again."));
    }, CHECKOUT_TIMEOUT_MS);

    const resolveOnce = (payload) => {
      if (settled) {
        return;
      }

      settled = true;
      window.clearTimeout(timeoutId);
      resolve(payload);
    };

    const rejectOnce = (error) => {
      if (settled) {
        return;
      }

      settled = true;
      window.clearTimeout(timeoutId);
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    const razorpay = new window.Razorpay({
      key: razorpayKeyId,
      amount: orderAmount,
      currency: orderCurrency,
      name: "WordOnMap",
      description: `${planId} subscription`,
      order_id: orderId,
      handler: (responsePayload) => {
        resolveOnce(responsePayload);
      },
      modal: {
        ondismiss: () => {
          rejectOnce(new Error("Payment popup was closed before completion."));
        },
      },
      prefill: {
        name: auth?.currentUser?.displayName || "",
        email: auth?.currentUser?.email || "",
        contact: auth?.currentUser?.phoneNumber || "",
      },
      notes: {
        ownerUid: String(ownerUid || ""),
        planId: String(planId || ""),
      },
      theme: {
        color: "#145da8",
      },
    });

    razorpay.on("payment.failed", (failurePayload) => {
      const failureMessage =
        failurePayload?.error?.description ||
        failurePayload?.error?.reason ||
        "Payment failed. Please try again.";
      rejectOnce(new Error(String(failureMessage)));
    });

    try {
      razorpay.open();
    } catch (error) {
      rejectOnce(error instanceof Error ? error : new Error("Unable to open payment popup."));
    }
  });

  const verified = await verifyOrder({
    idToken,
    razorpay_order_id: checkoutResult?.razorpay_order_id,
    razorpay_payment_id: checkoutResult?.razorpay_payment_id,
    razorpay_signature: checkoutResult?.razorpay_signature,
    planId,
    amountInr,
    durationMonths,
  });

  if (verified?.transaction) {
    return verified.transaction;
  }

  throw new Error("Payment verification did not return a transaction record.");
}

export async function getPaymentGatewayHealth() {
  if (!BACKEND_URL && !SHOULD_USE_PROXY) {
    return {
      reachable: false,
      configured: false,
      mode: "unknown",
      message: "VITE_BACKEND_URL is missing.",
    };
  }

  try {
    const response = await fetch(`${BACKEND_URL}/api/payment/health`);
    const payload = await parseJsonOrThrow(response, "Payment health check failed.");
    return {
      reachable: true,
      configured: Boolean(payload?.payment?.configured),
      mode: String(payload?.payment?.mode || "unknown"),
      firebaseAdmin: String(payload?.payment?.firebaseAdmin || "unknown"),
      webhookSecretConfigured: Boolean(payload?.payment?.webhookSecretConfigured),
      raw: payload,
    };
  } catch (error) {
    return {
      reachable: false,
      configured: false,
      mode: "unknown",
      message: error instanceof Error ? error.message : "Payment health check failed.",
    };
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
