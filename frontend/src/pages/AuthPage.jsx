import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import BrandMark from "../components/common/BrandMark";
import { useAuth } from "../context/AuthContext";
import { isFirebaseEnabled } from "../services/firebase";

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 488 512" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M488 261.8c0-16.6-1.5-32.6-4.2-48H249v91.1h134.5c-5.8 31.3-23.4 57.8-49.9 75.6v62.8h80.7C459.4 399.4 488 336 488 261.8z"
      />
      <path
        fill="#34A853"
        d="M249 512c67.5 0 124.2-22.4 165.6-60.7l-80.7-62.8c-22.4 15-51 24-84.9 24-65.3 0-120.6-44.1-140.4-103.3H25.1v64.7C66.3 456.8 151.5 512 249 512z"
      />
      <path
        fill="#FBBC05"
        d="M108.6 308.8c-5-15-7.9-31-7.9-47.8s2.9-32.8 7.9-47.8v-64.7H25.1C9.1 182.5 0 214.2 0 248s9.1 65.5 25.1 89.5l83.5-28.7z"
      />
      <path
        fill="#EA4335"
        d="M249 98.3c36.8 0 69.9 12.7 95.9 37.5l71.9-71.9C376.1 24.4 319.4 0 249 0 151.5 0 66.3 55.2 25.1 135.5l83.5 64.7C128.4 141.1 183.7 98.3 249 98.3z"
      />
    </svg>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawMode = String(searchParams.get("mode") || "").trim().toLowerCase();
  const mode = ["signup", "register", "create"].includes(rawMode) ? "signup" : "login";
  const isSignupMode = mode === "signup";

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const { user, loading, loginWithGoogle } = useAuth();

  useEffect(() => {
    if (!loading && user) {
      navigate("/dashboard", { replace: true });
    }
  }, [loading, navigate, user]);

  useEffect(() => {
    // Default bare /auth visits to signup so new users see the create-account flow.
    if (!searchParams.get("mode")) {
      setSearchParams({ mode: "signup" }, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const clearMessages = () => {
    setErrorMessage("");
    setSuccessMessage("");
  };

  const setMode = (nextMode) => {
    clearMessages();
    setSearchParams({ mode: nextMode });
  };

  function resolveAuthErrorMessage(error, fallbackMessage) {
    const errorCode = typeof error?.code === "string" ? error.code : "";

    if (errorCode === "auth/too-many-requests") {
      return "Too many login attempts. Please wait a few minutes and try again.";
    }

    return error?.message || fallbackMessage;
  }

  const handleGoogleAuth = async () => {
    clearMessages();
    setSubmitting(true);

    try {
      await loginWithGoogle();

      setSuccessMessage("Google authentication successful.");
      navigate("/dashboard");
    } catch (error) {
      setErrorMessage(resolveAuthErrorMessage(error, "Google authentication failed."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="auth-page-shell">
      <div className="auth-card">
        {/* ── Brand header ── */}
        <div className="auth-card-header">
          <BrandMark className="auth-brand-badge" />
          <div>
            <h2 className="auth-card-title">
              {isSignupMode ? "Create your account" : "Welcome back"}
            </h2>
            <p className="auth-card-sub">
              {isSignupMode
                ? "Join WordOnMap and launch a polished Google review workflow"
                : "Sign in to manage your AI-powered review dashboard"}
            </p>
          </div>
        </div>

        {!isFirebaseEnabled && (
          <p className="auth-demo-note">
            Running in demo mode — Firebase keys not set. Auth will be simulated.
          </p>
        )}

        {/* ── Login / Signup tabs ── */}
        <div className="auth-tabs">
          <button
            type="button"
            className={!isSignupMode ? "auth-tab active" : "auth-tab"}
            onClick={() => setMode("login")}
          >
            Sign In
          </button>
          <button
            type="button"
            className={isSignupMode ? "auth-tab active" : "auth-tab"}
            onClick={() => setMode("signup")}
          >
            Sign Up
          </button>
        </div>

        {errorMessage && <p className="error-text">{errorMessage}</p>}
        {successMessage && <p className="success-text">{successMessage}</p>}

        {/* ── Google auth form ── */}
        <div className="auth-form">
          <p className="auth-hint">
            {isSignupMode
              ? "Create your account with Google to get started."
              : "Sign in with your Google account to continue."}
          </p>

          <button
            type="button"
            className="auth-google-btn"
            disabled={submitting}
            onClick={handleGoogleAuth}
          >
            <GoogleLogo />
            {submitting
              ? "Please wait..."
              : isSignupMode
                ? "Sign up with Google"
                : "Continue with Google"}
          </button>
        </div>

        <div id="recaptcha-container" />

        {/* ── Footer swap ── */}
        <p className="auth-footer-note">
          {isSignupMode ? "Already have an account?" : "Don't have an account?"}{" "}
          <Link
            to={isSignupMode ? "/auth?mode=login" : "/auth?mode=signup"}
            className="auth-footer-link"
          >
            {isSignupMode ? "Sign in" : "Sign up"}
          </Link>
        </p>
      </div>
    </section>
  );
}

export default AuthPage;
