import { Eye, EyeOff, Lock, Mail, Phone } from "lucide-react";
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

const defaultFormValues = {
  fullName: "",
  phoneNumber: "",
  email: "",
  password: "",
  businessName: "",
  businessDescription: "",
  businessLocation: "",
  productList: "",
};

function resolveAuthErrorMessage(error, fallbackMessage) {
  const errorCode = typeof error?.code === "string" ? error.code : "";

  if (errorCode === "auth/invalid-phone-number") {
    return "Invalid phone number format. Use +919876543210 (country code required).";
  }

  if (errorCode === "auth/missing-phone-number") {
    return "Phone number is required. Use format like +919876543210.";
  }

  if (errorCode === "auth/too-many-requests") {
    return "Too many OTP requests. Please wait a few minutes and try again.";
  }

  if (errorCode === "auth/invalid-verification-code") {
    return "Invalid OTP code. Please re-check the code and try again.";
  }

  return error?.message || fallbackMessage;
}

function AuthPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get("mode") === "signup" ? "signup" : "login";
  const isSignupMode = mode === "signup";

  const [authMethod, setAuthMethod] = useState("email");
  const [formValues, setFormValues] = useState(defaultFormValues);
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [debugOtpCode, setDebugOtpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const {
    user,
    loading,
    confirmPhoneOtp,
    loginWithEmail,
    loginWithGoogle,
    registerWithEmail,
    requestPhoneOtp,
  } = useAuth();

  useEffect(() => {
    if (!loading && user) {
      navigate("/dashboard", { replace: true });
    }
  }, [loading, navigate, user]);

  const clearMessages = () => {
    setErrorMessage("");
    setSuccessMessage("");
  };

  const setMode = (nextMode) => {
    clearMessages();
    setOtpCode("");
    setOtpSent(false);
    setDebugOtpCode("");
    setSearchParams({ mode: nextMode });
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormValues((previousState) => ({
      ...previousState,
      [name]: value,
    }));
  };

  const requireBusinessProfile = ({ requireEmail = false } = {}) => {
    if (!formValues.fullName.trim()) {
      throw new Error("Please enter full name.");
    }

    if (!formValues.phoneNumber.trim()) {
      throw new Error("Please enter phone number.");
    }

    if (requireEmail && !formValues.email.trim()) {
      throw new Error("Please enter email.");
    }

    if (!formValues.businessName.trim()) {
      throw new Error("Please enter business name.");
    }

    if (!formValues.businessDescription.trim()) {
      throw new Error("Please enter business description.");
    }

    if (!formValues.businessLocation.trim()) {
      throw new Error("Please enter business location.");
    }

    if (!formValues.productList.trim()) {
      throw new Error("Please enter product list.");
    }
  };

  const getProfilePayload = () => ({
    fullName: formValues.fullName,
    phoneNumber: formValues.phoneNumber,
    email: formValues.email,
    businessName: formValues.businessName,
    businessDescription: formValues.businessDescription,
    businessLocation: formValues.businessLocation,
    productList: formValues.productList,
  });

  const handleEmailAuth = async (event) => {
    event.preventDefault();
    clearMessages();
    setSubmitting(true);

    try {
      if (isSignupMode) {
        requireBusinessProfile({ requireEmail: true });

        if (!formValues.password.trim()) {
          throw new Error("Please enter password.");
        }

        await registerWithEmail(formValues);
        setSuccessMessage("Account created successfully.");
      } else {
        await loginWithEmail({
          email: formValues.email,
          password: formValues.password,
        });
        setSuccessMessage("Login successful.");
      }

      navigate("/dashboard");
    } catch (error) {
      setErrorMessage(resolveAuthErrorMessage(error, "Unable to complete email authentication."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    clearMessages();
    setSubmitting(true);

    try {
      if (isSignupMode) {
        requireBusinessProfile({ requireEmail: false });
        await loginWithGoogle(getProfilePayload());
      } else {
        await loginWithGoogle();
      }

      setSuccessMessage("Google authentication successful.");
      navigate("/dashboard");
    } catch (error) {
      setErrorMessage(resolveAuthErrorMessage(error, "Google authentication failed."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendOtp = async () => {
    clearMessages();

    if (!formValues.phoneNumber.trim()) {
      setErrorMessage("Please enter phone number first.");
      return;
    }

    setSubmitting(true);

    try {
      if (isSignupMode) {
        requireBusinessProfile({ requireEmail: false });
      }

      const response = await requestPhoneOtp({
        phoneNumber: formValues.phoneNumber,
        mode,
        recaptchaContainerId: "recaptcha-container",
      });

      if (response?.normalizedPhoneNumber) {
        setFormValues((previousState) => ({
          ...previousState,
          phoneNumber: response.normalizedPhoneNumber,
        }));
      }

      setOtpSent(true);
      setDebugOtpCode(response?.debugCode || "");
      setSuccessMessage("OTP sent. Verify to continue.");
    } catch (error) {
      setErrorMessage(resolveAuthErrorMessage(error, "Unable to send OTP."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async () => {
    clearMessages();

    if (!otpCode.trim()) {
      setErrorMessage("Please enter OTP.");
      return;
    }

    setSubmitting(true);

    try {
      await confirmPhoneOtp({
        otp: otpCode,
        profileInput: isSignupMode ? getProfilePayload() : null,
      });

      setSuccessMessage("Phone verification successful.");
      navigate("/dashboard");
    } catch (error) {
      setErrorMessage(resolveAuthErrorMessage(error, "OTP verification failed."));
    } finally {
      setSubmitting(false);
    }
  };

  const renderBusinessFields = () => (
    <>
      <div className="auth-input-wrap">
        <span className="auth-input-icon"><Mail size={16} /></span>
        <input
          type="text"
          name="fullName"
          value={formValues.fullName}
          onChange={handleChange}
          placeholder="Full name"
          required={isSignupMode}
        />
      </div>

      <div className="auth-input-wrap">
        <span className="auth-input-icon"><Phone size={16} /></span>
        <input
          type="tel"
          name="phoneNumber"
          value={formValues.phoneNumber}
          onChange={handleChange}
          placeholder="+919876543210"
          required={isSignupMode}
        />
      </div>

      <div className="auth-input-wrap">
        <span className="auth-input-icon"><Mail size={16} /></span>
        <input
          type="email"
          name="email"
          value={formValues.email}
          onChange={handleChange}
          placeholder="Email address"
          required={isSignupMode && authMethod === "email"}
        />
      </div>

      <input
        className="auth-plain-input"
        type="text"
        name="businessName"
        value={formValues.businessName}
        onChange={handleChange}
        placeholder="Business name"
        required={isSignupMode}
      />

      <textarea
        className="auth-plain-input"
        name="businessDescription"
        value={formValues.businessDescription}
        onChange={handleChange}
        placeholder="Business description"
        rows={2}
        required={isSignupMode}
      />

      <input
        className="auth-plain-input"
        type="text"
        name="businessLocation"
        value={formValues.businessLocation}
        onChange={handleChange}
        placeholder="Business location"
        required={isSignupMode}
      />

      <input
        className="auth-plain-input"
        type="text"
        name="productList"
        value={formValues.productList}
        onChange={handleChange}
        placeholder="Products (e.g. Pizza, Pasta)"
        required={isSignupMode}
      />
    </>
  );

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

        {/* ── Method selector ── */}
        <div className="auth-method-pills">
          <button
            type="button"
            className={authMethod === "email" ? "auth-method-pill active" : "auth-method-pill"}
            onClick={() => setAuthMethod("email")}
          >
            <Mail size={15} />
            Email
          </button>
          <button
            type="button"
            className={authMethod === "phone" ? "auth-method-pill active" : "auth-method-pill"}
            onClick={() => setAuthMethod("phone")}
          >
            <Phone size={15} />
            Phone
          </button>
          <button
            type="button"
            className={authMethod === "google" ? "auth-method-pill active" : "auth-method-pill"}
            onClick={() => setAuthMethod("google")}
          >
            <GoogleLogo />
            Google
          </button>
        </div>

        {errorMessage && <p className="error-text">{errorMessage}</p>}
        {successMessage && <p className="success-text">{successMessage}</p>}

        {/* ── Email form ── */}
        {authMethod === "email" && (
          <form className="auth-form" onSubmit={handleEmailAuth}>
            {isSignupMode && renderBusinessFields()}

            {!isSignupMode && (
              <>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon"><Mail size={16} /></span>
                  <input
                    type="email"
                    name="email"
                    value={formValues.email}
                    onChange={handleChange}
                    placeholder="Email address"
                    required
                  />
                </div>

                <div className="auth-input-wrap">
                  <span className="auth-input-icon"><Lock size={16} /></span>
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    value={formValues.password}
                    onChange={handleChange}
                    placeholder="Password"
                    required
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </>
            )}

            {isSignupMode && (
              <div className="auth-input-wrap">
                <span className="auth-input-icon"><Lock size={16} /></span>
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={formValues.password}
                  onChange={handleChange}
                  placeholder="Password"
                  required
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            )}

            <button type="submit" className="btn btn-primary auth-submit-btn" disabled={submitting}>
              {submitting ? "Please wait..." : isSignupMode ? "Create Account" : "Sign In"}
            </button>
          </form>
        )}

        {/* ── Phone / OTP form ── */}
        {authMethod === "phone" && (
          <div className="auth-form">
            {isSignupMode && renderBusinessFields()}

            {!isSignupMode && (
              <div className="auth-input-wrap">
                <span className="auth-input-icon"><Phone size={16} /></span>
                <input
                  type="tel"
                  name="phoneNumber"
                  value={formValues.phoneNumber}
                  onChange={handleChange}
                  placeholder="+919876543210"
                  required
                />
              </div>
            )}

            <p className="auth-hint">International format required, e.g. +919876543210</p>

            {!otpSent ? (
              <button
                type="button"
                className="btn btn-primary auth-submit-btn"
                onClick={handleSendOtp}
                disabled={submitting}
              >
                {submitting ? "Sending OTP..." : "Send OTP"}
              </button>
            ) : (
              <>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon"><Lock size={16} /></span>
                  <input
                    type="text"
                    name="otpCode"
                    value={otpCode}
                    onChange={(event) => setOtpCode(event.target.value)}
                    placeholder="Enter OTP code"
                    required
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary auth-submit-btn"
                  onClick={handleVerifyOtp}
                  disabled={submitting}
                >
                  {submitting ? "Verifying..." : "Verify OTP"}
                </button>
              </>
            )}

            {!isFirebaseEnabled && debugOtpCode && (
              <p className="auth-hint">Demo OTP: <strong>{debugOtpCode}</strong></p>
            )}
          </div>
        )}

        {/* ── Google ── */}
        {authMethod === "google" && (
          <div className="auth-form">
            {isSignupMode && renderBusinessFields()}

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
        )}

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
