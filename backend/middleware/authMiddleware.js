import { getAuth } from "firebase-admin/auth";
import { getApps } from "firebase-admin/app";

/**
 * Express middleware that verifies the Firebase ID token sent in the
 * Authorization header as a Bearer token.
 * Sets req.uid to the verified user's UID on success.
 */
export async function verifyAuth(req, res, next) {
  if (getApps().length === 0) {
    return res.status(503).json({
      error:
        "Authentication service not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_PATH in backend .env.",
    });
  }

  const authHeader = String(req.headers.authorization || "");

  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authorization token required." });
  }

  const idToken = authHeader.slice(7).trim();

  if (!idToken) {
    return res.status(401).json({ error: "Authorization token is empty." });
  }

  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    req.uid = decoded.uid;
    next();
  } catch (error) {
    const code = error?.code || "";
    if (code === "auth/id-token-expired") {
      return res.status(401).json({ error: "Token has expired. Please sign in again." });
    }
    return res.status(401).json({ error: "Invalid authorization token." });
  }
}
