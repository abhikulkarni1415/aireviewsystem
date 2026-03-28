import { Router } from "express";
import rateLimit from "express-rate-limit";
import { getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { verifyAuth } from "../middleware/authMiddleware.js";

const router = Router();

const PAYMENT_GATEWAY_KEY = String(process.env.PAYMENT_GATEWAY_KEY || "");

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
  return PAYMENT_GATEWAY_KEY.length > 0 && !PAYMENT_GATEWAY_KEY.startsWith("TEMP_");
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

// ---------------------------------------------------------------------------
// POST /api/payment/checkout
// Requires valid Firebase ID token in Authorization header.
// ---------------------------------------------------------------------------
router.post("/checkout", paymentLimiter, verifyAuth, async (req, res) => {
  if (getApps().length === 0) {
    return res.status(503).json({
      error: "Firebase Admin SDK not configured. Add FIREBASE_SERVICE_ACCOUNT_JSON to backend .env.",
    });
  }

  const { planId, amountInr, durationMonths } = req.body ?? {};
  const ownerUid = req.uid; // set by verifyAuth middleware

  if (!planId || !amountInr || !durationMonths) {
    return res.status(400).json({
      error: "Missing required fields: planId, amountInr, durationMonths.",
    });
  }

  const safeMonths = normalizeDurationMonths(durationMonths);
  const startedAt = Date.now();
  const endsAt = addMonths(startedAt, safeMonths);

  const transaction = {
    id: createTransactionId(),
    ownerUid,
    planId: String(planId).trim(),
    amountInr: Number(amountInr),
    durationMonths: safeMonths,
    subscriptionStartAt: startedAt,
    subscriptionEndAt: endsAt,
    status: "success",
    gatewayType: isGatewayConfigured() ? "configured-placeholder" : "demo-placeholder",
    createdAt: Date.now(),
    message: "Checkout created and subscription activated.",
  };

  try {
    const db = getFirestore();
    await db.collection("payments").doc(transaction.id).set(transaction);
    return res.status(201).json({ success: true, transaction });
  } catch (error) {
    console.error("[payment/checkout] Firestore write failed:", error.message);
    return res.status(500).json({ error: "Failed to record payment transaction." });
  }
});

export default router;
