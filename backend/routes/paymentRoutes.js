import { Router } from "express";
import rateLimit from "express-rate-limit";
import { getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import crypto from "crypto";
import Razorpay from "razorpay";
import { verifyAuth } from "../middleware/authMiddleware.js";

const router = Router();

const PAYMENT_GATEWAY_KEY_ID = String(process.env.PAYMENT_GATEWAY_KEY_ID || "").trim();
const PAYMENT_GATEWAY_SECRET = String(process.env.PAYMENT_GATEWAY_SECRET || "").trim();
const PAYMENT_WEBHOOK_SECRET = String(process.env.PAYMENT_WEBHOOK_SECRET || "").trim();

const razorpayClient =
  PAYMENT_GATEWAY_KEY_ID && PAYMENT_GATEWAY_SECRET
    ? new Razorpay({
        key_id: PAYMENT_GATEWAY_KEY_ID,
        key_secret: PAYMENT_GATEWAY_SECRET,
      })
    : null;

const paymentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many payment requests. Please wait and try again." },
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isGatewayConfigured() {
  return (
    Boolean(razorpayClient) &&
    !PAYMENT_GATEWAY_KEY_ID.startsWith("TEMP_") &&
    !PAYMENT_GATEWAY_SECRET.startsWith("TEMP_")
  );
}

function getGatewayMode() {
  if (PAYMENT_GATEWAY_KEY_ID.startsWith("rzp_live_")) {
    return "live";
  }

  if (PAYMENT_GATEWAY_KEY_ID.startsWith("rzp_test_")) {
    return "test";
  }

  return "unknown";
}

function addMonths(timestamp, monthCount) {
  const d = new Date(Number(timestamp) || Date.now());
  d.setMonth(d.getMonth() + Number(monthCount || 0));
  return d.getTime();
}

function normalizeDurationMonths(durationMonths) {
  const parsed = Number(durationMonths);
  if (!Number.isFinite(parsed) || parsed <= 0) return 1;
  return Math.max(1, Math.round(parsed));
}

function createTransactionId() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 8);
  return `txn_${timestamp}${random}`;
}

function normalizeAmountInPaise(amountInr) {
  const parsed = Number(amountInr);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }

  return Math.round(parsed * 100);
}

function sanitizeReceiptText(value) {
  return String(value || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 40);
}

function verifyRazorpaySignature({ orderId, paymentId, signature }) {
  const payload = `${orderId}|${paymentId}`;
  const expected = crypto
    .createHmac("sha256", PAYMENT_GATEWAY_SECRET)
    .update(payload)
    .digest("hex");

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(String(signature || ""));

  if (expectedBuffer.length !== actualBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function verifyWebhookSignature(rawBody, signature) {
  const expected = crypto
    .createHmac("sha256", PAYMENT_WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(String(signature || ""));

  if (expectedBuffer.length !== actualBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function rawBodyMiddleware(req, _res, next) {
  let data = "";
  req.setEncoding("utf8");
  req.on("data", (chunk) => {
    data += chunk;
  });
  req.on("end", () => {
    req.rawBody = data;
    next();
  });
}

router.get("/health", (_req, res) => {
  const firebaseAdminReady = getApps().length > 0;
  const gatewayConfigured = isGatewayConfigured();

  return res.json({
    status: "ok",
    timestamp: Date.now(),
    payment: {
      provider: "razorpay",
      configured: gatewayConfigured,
      mode: gatewayConfigured ? getGatewayMode() : "not-configured",
      firebaseAdmin: firebaseAdminReady ? "ready" : "not-configured",
      webhookSecretConfigured: Boolean(PAYMENT_WEBHOOK_SECRET),
    },
  });
});

// ---------------------------------------------------------------------------
// POST /api/payment/create-order
// Requires valid Firebase ID token in Authorization header.
// ---------------------------------------------------------------------------
router.post("/create-order", paymentLimiter, verifyAuth, async (req, res) => {
  if (getApps().length === 0) {
    return res.status(503).json({
      error:
        "Firebase Admin SDK not configured. Add FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_PATH to backend .env.",
    });
  }

  if (!isGatewayConfigured()) {
    return res.status(503).json({
      error:
        "Razorpay is not configured. Set PAYMENT_GATEWAY_KEY_ID and PAYMENT_GATEWAY_SECRET in backend environment.",
    });
  }

  const { planId, amountInr, durationMonths } = req.body ?? {};
  const ownerUid = req.uid; // set by verifyAuth middleware

  if (!planId || !amountInr || !durationMonths) {
    return res.status(400).json({
      error: "Missing required fields: planId, amountInr, durationMonths.",
    });
  }

  const amountPaise = normalizeAmountInPaise(amountInr);
  if (!amountPaise) {
    return res.status(400).json({ error: "Invalid amountInr. Amount must be greater than zero." });
  }

  const safeMonths = normalizeDurationMonths(durationMonths);
  const safePlanId = String(planId).trim();
  const receipt = sanitizeReceiptText(`rcpt_${ownerUid}_${Date.now()}`);

  try {
    const order = await razorpayClient.orders.create({
      amount: amountPaise,
      currency: "INR",
      receipt,
      notes: {
        ownerUid,
        planId: safePlanId,
        durationMonths: String(safeMonths),
      },
    });

    const db = getFirestore();
    await db.collection("paymentOrders").doc(order.id).set({
      id: order.id,
      ownerUid,
      planId: safePlanId,
      amountInr: Number(amountInr),
      amountPaise,
      durationMonths: safeMonths,
      status: "created",
      gatewayProvider: "razorpay",
      gatewayMode: getGatewayMode(),
      createdAt: Date.now(),
      razorpayOrder: {
        id: order.id,
        amount: Number(order.amount || amountPaise),
        currency: String(order.currency || "INR"),
      },
    });

    return res.status(201).json({
      success: true,
      order: {
        id: order.id,
        amount: Number(order.amount || amountPaise),
        currency: String(order.currency || "INR"),
      },
      keyId: PAYMENT_GATEWAY_KEY_ID,
      gatewayMode: getGatewayMode(),
    });
  } catch (error) {
    console.error("[payment/create-order] Failed:", error?.message || error);
    return res.status(500).json({ error: "Failed to create Razorpay order." });
  }
});

router.post("/verify", paymentLimiter, verifyAuth, async (req, res) => {
  if (getApps().length === 0) {
    return res.status(503).json({
      error:
        "Firebase Admin SDK not configured. Add FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_PATH to backend .env.",
    });
  }

  if (!isGatewayConfigured()) {
    return res.status(503).json({
      error:
        "Razorpay is not configured. Set PAYMENT_GATEWAY_KEY_ID and PAYMENT_GATEWAY_SECRET in backend environment.",
    });
  }

  const {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signature,
    planId,
    amountInr,
    durationMonths,
  } = req.body ?? {};

  if (!orderId || !paymentId || !signature || !planId || !amountInr || !durationMonths) {
    return res.status(400).json({
      error:
        "Missing required fields: razorpay_order_id, razorpay_payment_id, razorpay_signature, planId, amountInr, durationMonths.",
    });
  }

  const signatureValid = verifyRazorpaySignature({ orderId, paymentId, signature });
  if (!signatureValid) {
    return res.status(400).json({ error: "Payment signature verification failed." });
  }

  const safeMonths = normalizeDurationMonths(durationMonths);
  const startedAt = Date.now();
  const endsAt = addMonths(startedAt, safeMonths);
  const ownerUid = req.uid;

  const transaction = {
    id: createTransactionId(),
    ownerUid,
    planId: String(planId).trim(),
    amountInr: Number(amountInr),
    durationMonths: safeMonths,
    subscriptionStartAt: startedAt,
    subscriptionEndAt: endsAt,
    status: "success",
    gatewayType: `razorpay-${getGatewayMode()}`,
    createdAt: Date.now(),
    message: "Payment verified and subscription activated.",
    gateway: {
      provider: "razorpay",
      orderId: String(orderId),
      paymentId: String(paymentId),
      signature: String(signature),
      mode: getGatewayMode(),
    },
  };

  try {
    const db = getFirestore();
    await Promise.all([
      db.collection("payments").doc(transaction.id).set(transaction),
      db.collection("paymentOrders").doc(String(orderId)).set(
        {
          status: "verified",
          verifiedAt: Date.now(),
          paymentId: String(paymentId),
          ownerUid,
          planId: String(planId).trim(),
        },
        { merge: true }
      ),
    ]);

    return res.status(201).json({ success: true, transaction });
  } catch (error) {
    console.error("[payment/verify] Firestore write failed:", error?.message || error);
    return res.status(500).json({ error: "Failed to record verified payment transaction." });
  }
});

router.post("/webhook", rawBodyMiddleware, async (req, res) => {
  if (!PAYMENT_WEBHOOK_SECRET) {
    return res.status(503).json({ error: "PAYMENT_WEBHOOK_SECRET is not configured." });
  }

  const signature = String(req.headers["x-razorpay-signature"] || "");
  const rawBody = String(req.rawBody || "");

  if (!verifyWebhookSignature(rawBody, signature)) {
    return res.status(400).json({ error: "Invalid webhook signature." });
  }

  try {
    const event = JSON.parse(rawBody || "{}");
    const eventId = createTransactionId();
    const db = getFirestore();
    await db.collection("paymentWebhookEvents").doc(eventId).set({
      id: eventId,
      eventType: String(event?.event || "unknown"),
      payload: event,
      receivedAt: Date.now(),
    });

    return res.json({ success: true });
  } catch (_error) {
    return res.status(400).json({ error: "Invalid webhook payload." });
  }
});

// Backward compatibility for old frontend clients.
router.post("/checkout", paymentLimiter, verifyAuth, async (_req, res) => {
  return res.status(410).json({
    error: "Deprecated endpoint. Use /api/payment/create-order and /api/payment/verify.",
  });
});

export default router;
