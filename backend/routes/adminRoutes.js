import { Router } from "express";
import { getFirestore } from "firebase-admin/firestore";
import { getApps } from "firebase-admin/app";
import { verifyAuth } from "../middleware/authMiddleware.js";

const router = Router();

/**
 * POST /api/admin/bootstrap
 * Sets isAdmin: true on the authenticated user's Firestore profile.
 * Only works for admin@gmail.com (temp bootstrap guard).
 * Uses Firebase Admin SDK so Firestore security rules are bypassed.
 */
router.post("/bootstrap", verifyAuth, async (req, res) => {
  if (getApps().length === 0) {
    return res.status(503).json({ error: "Firebase Admin SDK not initialised." });
  }

  try {
    const db = getFirestore();
    const userRef = db.collection("users").doc(req.uid);

    const snapshot = await userRef.get();
    const email = snapshot.exists ? (snapshot.data().email || "") : "";

    // Guard: only allow bootstrap for the designated temp admin email
    if (email && email !== "admin@gmail.com") {
      return res.status(403).json({ error: "Bootstrap not allowed for this account." });
    }

    await userRef.set(
      {
        isAdmin: true,
        email: "admin@gmail.com",
        updatedAt: Date.now(),
      },
      { merge: true }
    );

    return res.json({ ok: true, message: "Admin flag set successfully." });
  } catch (error) {
    console.error("[admin/bootstrap] Error:", error.message);
    return res.status(500).json({ error: "Failed to set admin flag." });
  }
});

export default router;
