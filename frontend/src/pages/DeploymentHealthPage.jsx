import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { getAiServiceHealth } from "../services/aiReviewService";
import { getPaymentGatewayHealth } from "../services/paymentService";

const RAW_BACKEND_URL = String(import.meta.env.VITE_BACKEND_URL || "").trim();
const BACKEND_URL =
  typeof window !== "undefined" &&
  window.location.protocol === "https:" &&
  RAW_BACKEND_URL.startsWith("http://")
    ? `${window.location.origin}/api`
    : RAW_BACKEND_URL;
const RAW_FRONTEND_URL = String(import.meta.env.VITE_PUBLIC_APP_URL || "").trim();
const FRONTEND_URL =
  typeof window !== "undefined" &&
  import.meta.env.PROD &&
  /https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(RAW_FRONTEND_URL)
    ? window.location.origin
    : String(RAW_FRONTEND_URL || window.location.origin).trim();

function StatusPill({ ok, label }) {
  return <span className={`health-pill ${ok ? "ok" : "fail"}`}>{label}</span>;
}

function DeploymentHealthPage() {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");

  const checks = useMemo(() => {
    if (!result) return [];
    return [
      {
        id: "backend",
        label: "Backend Reachability",
        ok: result.backend.reachable,
        detail: result.backend.message,
      },
      {
        id: "ai",
        label: "AI Service Ready",
        ok: result.ai.reachable && result.ai.configured,
        detail: result.ai.message,
      },
      {
        id: "payment",
        label: "Payment Gateway Ready",
        ok: result.payment.reachable && result.payment.configured,
        detail: result.payment.message,
      },
    ];
  }, [result]);

  const runChecks = async () => {
    setRunning(true);
    setErrorMessage("");

    try {
      const backendCheck = {
        reachable: false,
        message: "Backend URL missing.",
      };

      if (BACKEND_URL) {
        try {
          const response = await fetch(`${BACKEND_URL.replace(/\/$/, "")}/api/health`);
          const contentType = String(response.headers.get("content-type") || "").toLowerCase();

          if (!contentType.includes("application/json")) {
            backendCheck.reachable = false;
            backendCheck.message = "Backend /api/health returned non-JSON (likely Netlify HTML rewrite).";
          } else {
            const payload = await response.json();
            backendCheck.reachable = Boolean(response.ok && payload?.status === "ok");
            backendCheck.message = backendCheck.reachable
              ? "Backend health endpoint is reachable."
              : payload?.error || `Backend health request failed (${response.status}).`;
          }
        } catch (error) {
          backendCheck.reachable = false;
          backendCheck.message = error instanceof Error ? error.message : "Backend health check failed.";
        }
      }

      const [ai, payment] = await Promise.all([getAiServiceHealth(), getPaymentGatewayHealth()]);

      const normalizedAi = {
        ...ai,
        message:
          ai.message ||
          (ai.reachable
            ? `Provider: ${ai.provider}${ai.model ? ` (${ai.model})` : ""}`
            : "AI service is unreachable."),
      };

      const normalizedPayment = {
        ...payment,
        message:
          payment.message ||
          (payment.reachable
            ? `Mode: ${payment.mode}, Firebase Admin: ${payment.firebaseAdmin}`
            : "Payment service is unreachable."),
      };

      setResult({
        backend: backendCheck,
        ai: normalizedAi,
        payment: normalizedPayment,
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Health checks failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="container page-block">
      <article className="card-block">
        <p className="kicker">Deployment Diagnostics</p>
        <h1>Production health check</h1>
        <p>
          This page verifies Netlify frontend to backend connectivity and confirms AI and payment
          gateway configuration.
        </p>

        <div className="health-env-grid">
          <div>
            <p className="small-note">Frontend URL</p>
            <p>{FRONTEND_URL || "Not set"}</p>
          </div>
          <div>
            <p className="small-note">Backend URL (VITE_BACKEND_URL)</p>
            <p>{BACKEND_URL || "Not set"}</p>
          </div>
        </div>

        <button className="btn btn-primary" onClick={runChecks} disabled={running}>
          <RefreshCw size={16} className={running ? "spin" : ""} />
          {running ? "Running checks..." : "Run health checks"}
        </button>

        {errorMessage && <p className="feedback-text">{errorMessage}</p>}

        {checks.length > 0 && (
          <div className="health-check-list">
            {checks.map((check) => (
              <div key={check.id} className="health-check-item">
                <div className="health-check-title-row">
                  <h3>{check.label}</h3>
                  <StatusPill ok={check.ok} label={check.ok ? "PASS" : "FAIL"} />
                </div>
                <p className="small-note">{check.detail}</p>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}

export default DeploymentHealthPage;
