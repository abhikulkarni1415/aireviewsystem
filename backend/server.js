import "dotenv/config";
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { existsSync, readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { initializeApp, cert, getApps } from "firebase-admin/app";
import aiRoutes from "./routes/aiRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import mapsRoutes from "./routes/mapsRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadFirebaseServiceAccount() {
  const serviceAccountJson = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  if (serviceAccountJson) {
    return {
      credentials: JSON.parse(serviceAccountJson),
      source: "FIREBASE_SERVICE_ACCOUNT_JSON",
    };
  }

  const serviceAccountPath = String(
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      "./firebase-service-account.json"
  ).trim();

  if (!serviceAccountPath) {
    return null;
  }

  const resolvedPath = path.isAbsolute(serviceAccountPath)
    ? serviceAccountPath
    : path.resolve(__dirname, serviceAccountPath);

  if (!existsSync(resolvedPath)) {
    return null;
  }

  const fileContents = readFileSync(resolvedPath, "utf8").trim();
  if (!fileContents) {
    return null;
  }

  return {
    credentials: JSON.parse(fileContents),
    source: resolvedPath,
  };
}

// ---------------------------------------------------------------------------
// Firebase Admin SDK initialisation
// ---------------------------------------------------------------------------
(function initFirebaseAdmin() {
  if (getApps().length > 0) return; // already initialised

  try {
    const serviceAccount = loadFirebaseServiceAccount();

    if (!serviceAccount?.credentials) {
      console.warn(
        "[firebase-admin] Firebase credentials not set. " +
          "Use FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_SERVICE_ACCOUNT_PATH. " +
          "Payment routes requiring authentication will be unavailable."
      );
      return;
    }

    initializeApp({ credential: cert(serviceAccount.credentials) });
    console.log(`[firebase-admin] Initialised successfully from ${serviceAccount.source}.`);
  } catch (error) {
    console.error("[firebase-admin] Failed to initialise Firebase Admin SDK:", error.message);
  }
})();

// ---------------------------------------------------------------------------
// Express app
// ---------------------------------------------------------------------------
const app = express();
const PORT = Number(process.env.PORT || 3001);

// Required when running behind AWS ALB/Nginx so rate limiter and req.ip work correctly.
app.set("trust proxy", 1);

// Parse allowed origins (comma-separated list)
const configuredOrigins = String(process.env.ALLOWED_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

// Keep local development friction-free when Vite picks a different port.
const localDevOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
];

const ALLOWED_ORIGINS = Array.from(new Set([...configuredOrigins, ...localDevOrigins]));

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server (no origin) and listed origins
      if (!origin || ALLOWED_ORIGINS.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS: origin '${origin}' not allowed.`));
      }
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Parse JSON bodies; cap request size to prevent abuse
app.use(express.json({ limit: "20kb" }));

// Health endpoints should stay available for load balancers and monitors.
app.use("/api/health", healthRoutes);

// Global rate limiter (200 req / 15 min per IP)
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests. Please try again later." },
  })
);

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use("/api/ai", aiRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/maps", mapsRoutes);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: "Endpoint not found." });
});

// Global error handler (must have 4 params)
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error("[server] Unhandled error:", err.message);
  res.status(500).json({ error: "Internal server error." });
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
app.listen(PORT, () => {
  console.log(`[server] Backend running on http://localhost:${PORT}`);
});
