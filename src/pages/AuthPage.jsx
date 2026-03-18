import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { isFirebaseEnabled } from "../services/firebase";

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

  const requireBusinessProfile = () => {
    if (!formValues.fullName.trim()) {
      throw new Error("Please enter full name.");
    }

    if (!formValues.phoneNumber.trim()) {
      throw new Error("Please enter phone number.");
    }

    if (!formValues.email.trim()) {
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
        requireBusinessProfile();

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
        requireBusinessProfile();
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
        requireBusinessProfile();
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
      <label>
        Full Name
        <input
          type="text"
          name="fullName"
          value={formValues.fullName}
          onChange={handleChange}
          required={isSignupMode}
        />
      </label>

      <label>
        Phone Number
        <input
          type="tel"
          name="phoneNumber"
          value={formValues.phoneNumber}
          onChange={handleChange}
          placeholder="+919876543210"
          required={isSignupMode}
        />
      </label>

      <label>
        Email
        <input
          type="email"
          name="email"
          value={formValues.email}
          onChange={handleChange}
          required={isSignupMode}
        />
      </label>

      <label>
        Business Name
        <input
          type="text"
          name="businessName"
          value={formValues.businessName}
          onChange={handleChange}
          required={isSignupMode}
        />
      </label>

      <label className="span-2">
        Business Description
        <textarea
          name="businessDescription"
          value={formValues.businessDescription}
          onChange={handleChange}
          rows={3}
          required={isSignupMode}
        />
      </label>

      <label>
        Business Location
        <input
          type="text"
          name="businessLocation"
          value={formValues.businessLocation}
          onChange={handleChange}
          required={isSignupMode}
        />
      </label>

      <label>
        Product List
        <input
          type="text"
          name="productList"
          value={formValues.productList}
          onChange={handleChange}
          placeholder="Pizza, Pasta, Beverages"
          required={isSignupMode}
        />
      </label>
    </>
  );

  return (
    <section className="container page-block auth-layout">
      <article className="auth-side-card">
        <p className="kicker">Secure Business Access</p>
        <h1>Login or signup for your AI review dashboard</h1>
        <p>
          Create your account with email, phone OTP, or Google signin. Every account gets its
          own dashboard, profile, QR links, and review workflow.
        </p>
        {!isFirebaseEnabled && (
          <p className="small-note">
            Firebase is required for login/signup and data storage. Add valid VITE_FIREBASE_*
            values in .env.
          </p>
        )}
      </article>

      <article className="auth-form-card">
        <div className="toggle-row">
          <button
            type="button"
            className={isSignupMode ? "toggle-btn" : "toggle-btn active"}
            onClick={() => setMode("login")}
          >
            Login
          </button>
          <button
            type="button"
            className={isSignupMode ? "toggle-btn active" : "toggle-btn"}
            onClick={() => setMode("signup")}
          >
            Signup
          </button>
        </div>

        <div className="auth-method-row">
          <button
            type="button"
            className={authMethod === "email" ? "method-chip active" : "method-chip"}
            onClick={() => setAuthMethod("email")}
          >
            Email
          </button>
          <button
            type="button"
            className={authMethod === "phone" ? "method-chip active" : "method-chip"}
            onClick={() => setAuthMethod("phone")}
          >
            Phone
          </button>
          <button
            type="button"
            className={authMethod === "google" ? "method-chip active" : "method-chip"}
            onClick={() => setAuthMethod("google")}
          >
            Google
          </button>
        </div>

        {errorMessage && <p className="error-text">{errorMessage}</p>}
        {successMessage && <p className="success-text">{successMessage}</p>}

        {authMethod === "email" && (
          <form className="form-grid" onSubmit={handleEmailAuth}>
            {isSignupMode && renderBusinessFields()}

            {!isSignupMode && (
              <>
                <label>
                  Email
                  <input
                    type="email"
                    name="email"
                    value={formValues.email}
                    onChange={handleChange}
                    required
                  />
                </label>

                <label>
                  Password
                  <input
                    type="password"
                    name="password"
                    value={formValues.password}
                    onChange={handleChange}
                    required
                  />
                </label>
              </>
            )}

            {isSignupMode && (
              <label className="span-2">
                Password
                <input
                  type="password"
                  name="password"
                  value={formValues.password}
                  onChange={handleChange}
                  required
                />
              </label>
            )}

            <div className="span-2 inline-actions">
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting
                  ? "Please wait..."
                  : isSignupMode
                    ? "Create Account"
                    : "Login with Email"}
              </button>
            </div>
          </form>
        )}

        {authMethod === "phone" && (
          <div className="form-grid">
            {isSignupMode && renderBusinessFields()}

            {!isSignupMode && (
              <label className="span-2">
                Phone Number
                <input
                  type="tel"
                  name="phoneNumber"
                  value={formValues.phoneNumber}
                  onChange={handleChange}
                  placeholder="+919876543210"
                  required
                />
              </label>
            )}

            <p className="span-2 small-note">
              Use international format (E.164), for example: +919876543210
            </p>

            <div className="span-2 inline-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleSendOtp}
                disabled={submitting}
              >
                {submitting ? "Sending..." : "Send OTP"}
              </button>
            </div>

            {otpSent && (
              <>
                <label className="span-2">
                  OTP Code
                  <input
                    type="text"
                    name="otpCode"
                    value={otpCode}
                    onChange={(event) => setOtpCode(event.target.value)}
                    placeholder="Enter OTP"
                    required
                  />
                </label>

                <div className="span-2 inline-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleVerifyOtp}
                    disabled={submitting}
                  >
                    {submitting ? "Verifying..." : "Verify OTP"}
                  </button>
                </div>
              </>
            )}

            {!isFirebaseEnabled && debugOtpCode && (
              <p className="span-2 small-note">Demo OTP is: {debugOtpCode}</p>
            )}
          </div>
        )}

        {authMethod === "google" && (
          <div className="form-grid">
            {isSignupMode && renderBusinessFields()}

            <div className="span-2 inline-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={handleGoogleAuth}
              >
                {submitting
                  ? "Please wait..."
                  : isSignupMode
                    ? "Signup with Google"
                    : "Login with Google"}
              </button>
            </div>
          </div>
        )}

        <div id="recaptcha-container" />

        <p className="small-note">
          {isSignupMode ? "Already have an account?" : "Need an account?"} {" "}
          <Link to={isSignupMode ? "/auth?mode=login" : "/auth?mode=signup"}>
            {isSignupMode ? "Login here" : "Create one now"}
          </Link>
        </p>
      </article>
    </section>
  );
}

export default AuthPage;
