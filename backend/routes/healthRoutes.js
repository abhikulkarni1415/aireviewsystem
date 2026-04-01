import { Router } from "express";
import { getApps } from "firebase-admin/app";

const router = Router();
const startedAt = Date.now();

function buildBaseHealth() {
  return {
    status: "ok",
    service: "aireviewsystem-backend",
    timestamp: Date.now(),
    uptimeSeconds: Math.round(process.uptime()),
    startedAt,
    environment: process.env.NODE_ENV || "development",
    version: process.env.npm_package_version || "unknown",
  };
}

router.get("/", (_req, res) => {
  const base = buildBaseHealth();
  const firebaseAdminReady = getApps().length > 0;

  res.json({
    ...base,
    checks: {
      process: "up",
      firebaseAdmin: firebaseAdminReady ? "ready" : "not-configured",
    },
  });
});

router.get("/live", (_req, res) => {
  res.json({
    status: "ok",
    timestamp: Date.now(),
  });
});

router.get("/ready", (_req, res) => {
  const firebaseAdminReady = getApps().length > 0;

  // Backend can still serve requests without Firebase Admin,
  // but we expose this as a detail for observability.
  res.json({
    status: "ok",
    timestamp: Date.now(),
    dependencies: {
      firebaseAdmin: firebaseAdminReady ? "ready" : "not-configured",
    },
  });
});

export default router;
