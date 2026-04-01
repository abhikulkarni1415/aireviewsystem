import { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  logoutAuthUser,
  sendPhoneOtp,
  signInWithEmail,
  signInWithGoogleProvider,
  signUpWithEmail,
  subscribeToAuthChanges,
  syncDemoSessionProfile,
  verifyPhoneOtp,
} from "../services/authService";
import { getUserProfile, saveUserProfile } from "../services/profileService";

const AuthContext = createContext(null);
const PROFILE_TIMEOUT_MS = 12000;
const PROFILE_TIMEOUT_ERROR = "Profile request timed out.";
const AUTH_SESSION_META_KEY = "revieworbit:authSessionMeta";
const DEFAULT_AUTH_IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const AUTH_IDLE_TIMEOUT_MS = Math.max(
  5 * 60 * 1000,
  Number(import.meta.env.VITE_AUTH_IDLE_TIMEOUT_MS) || DEFAULT_AUTH_IDLE_TIMEOUT_MS
);

function readSessionMeta() {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_META_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function writeSessionMeta(meta) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(AUTH_SESSION_META_KEY, JSON.stringify(meta));
}

function clearSessionMeta() {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.removeItem(AUTH_SESSION_META_KEY);
}

function isSessionExpired(meta) {
  const lastActiveAt = Number(meta?.lastActiveAt || 0);
  if (!lastActiveAt) {
    return false;
  }

  return Date.now() - lastActiveAt > AUTH_IDLE_TIMEOUT_MS;
}

function withTimeout(promise, timeoutMs = PROFILE_TIMEOUT_MS) {
  let timeoutId;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(PROFILE_TIMEOUT_ERROR));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId);
  });
}

function isProfileTimeoutError(error) {
  return error instanceof Error && error.message === PROFILE_TIMEOUT_ERROR;
}

async function loadProfileForUser(nextUser) {
  if (!nextUser?.uid) {
    return null;
  }

  try {
    return await withTimeout(getUserProfile(nextUser.uid));
  } catch (error) {
    if (isProfileTimeoutError(error)) {
      return null;
    }

    throw error;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const unsubscribe = subscribeToAuthChanges((nextUser) => {
      const synchronizeAuthState = async () => {
        if (!active) {
          return;
        }

        if (nextUser) {
          const currentMeta = readSessionMeta();
          if (isSessionExpired(currentMeta)) {
            await logoutAuthUser();
            if (active) {
              setUser(null);
              setProfile(null);
              setLoading(false);
            }
            clearSessionMeta();
            return;
          }
        }

        setLoading(true);
        setUser(nextUser);

        if (!nextUser) {
          clearSessionMeta();
          setProfile(null);
          setLoading(false);
          return;
        }

        try {
          const loadedProfile = await loadProfileForUser(nextUser);
          if (active) {
            setProfile(loadedProfile);
          }
        } catch (error) {
          if (active) {
            setProfile(null);
          }
        }

        if (active) {
          setLoading(false);
        }
      };

      void synchronizeAuthState();
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!user?.uid || typeof window === "undefined") {
      return;
    }

    const touchSession = () => {
      writeSessionMeta({
        uid: user.uid,
        lastActiveAt: Date.now(),
      });
    };

    const checkIdleTimeout = async () => {
      const meta = readSessionMeta();
      if (meta?.uid !== user.uid) {
        touchSession();
        return;
      }

      if (isSessionExpired(meta)) {
        await logoutAuthUser();
        clearSessionMeta();
        setUser(null);
        setProfile(null);
      }
    };

    // Initialize or refresh session timestamp when authenticated.
    touchSession();

    const activityEvents = ["click", "keydown", "mousemove", "touchstart", "scroll"];
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        touchSession();
      }
    };

    activityEvents.forEach((eventName) => {
      window.addEventListener(eventName, touchSession, { passive: true });
    });
    window.addEventListener("focus", touchSession);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const intervalId = window.setInterval(() => {
      void checkIdleTimeout();
    }, 60 * 1000);

    return () => {
      window.clearInterval(intervalId);
      activityEvents.forEach((eventName) => {
        window.removeEventListener(eventName, touchSession);
      });
      window.removeEventListener("focus", touchSession);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [user?.uid]);

  const registerWithEmail = async (formValues) => {
    const { password, ...profileInput } = formValues;

    const nextUser = await signUpWithEmail({
      email: profileInput.email,
      password,
      displayName: profileInput.fullName,
    });

    setUser(nextUser);
    setProfile({
      ...profileInput,
      uid: nextUser.uid,
    });

    try {
      const savedProfile = await withTimeout(saveUserProfile(nextUser.uid, profileInput));
      syncDemoSessionProfile(savedProfile);
      setProfile(savedProfile);
    } catch (error) {
      if (!isProfileTimeoutError(error)) {
        throw error;
      }
    }

    return nextUser;
  };

  const loginWithEmail = async ({ email, password }) => {
    const nextUser = await signInWithEmail({ email, password });
    const loadedProfile = await loadProfileForUser(nextUser);

    setUser(nextUser);
    setProfile(loadedProfile);

    return nextUser;
  };

  const loginWithGoogle = async (profileInput) => {
    const nextUser = await signInWithGoogleProvider();
    let loadedProfile = await loadProfileForUser(nextUser);

    const nextProfileInput = {
      ...loadedProfile,
      ...profileInput,
      fullName:
        profileInput?.fullName ||
        loadedProfile?.fullName ||
        nextUser.displayName ||
        "",
      email:
        profileInput?.email ||
        loadedProfile?.email ||
        nextUser.email ||
        "",
      phoneNumber:
        profileInput?.phoneNumber ||
        loadedProfile?.phoneNumber ||
        nextUser.phoneNumber ||
        "",
    };

    if (nextProfileInput.fullName || nextProfileInput.email || nextProfileInput.phoneNumber) {
      try {
        loadedProfile = await withTimeout(
          saveUserProfile(nextUser.uid, {
            ...nextProfileInput,
          })
        );
        syncDemoSessionProfile(loadedProfile);
      } catch (error) {
        if (!isProfileTimeoutError(error)) {
          throw error;
        }

        loadedProfile = {
          ...nextProfileInput,
          uid: nextUser.uid,
        };
      }
    }

    setUser(nextUser);
    setProfile(loadedProfile);

    return nextUser;
  };

  const requestPhoneOtp = async ({ phoneNumber, mode, recaptchaContainerId }) => {
    return sendPhoneOtp({ phoneNumber, mode, recaptchaContainerId });
  };

  const confirmPhoneOtp = async ({ otp, profileInput }) => {
    const nextUser = await verifyPhoneOtp({ otp, profileSeed: profileInput });
    let loadedProfile = await loadProfileForUser(nextUser);

    if (profileInput) {
      try {
        loadedProfile = await withTimeout(
          saveUserProfile(nextUser.uid, {
            ...loadedProfile,
            ...profileInput,
            fullName: profileInput.fullName || nextUser.displayName || "",
            email: profileInput.email || nextUser.email || "",
            phoneNumber: profileInput.phoneNumber || nextUser.phoneNumber || "",
          })
        );
        syncDemoSessionProfile(loadedProfile);
      } catch (error) {
        if (!isProfileTimeoutError(error)) {
          throw error;
        }

        loadedProfile = {
          ...loadedProfile,
          ...profileInput,
          uid: nextUser.uid,
        };
      }
    }

    setUser(nextUser);
    setProfile(loadedProfile);

    return nextUser;
  };

  const updateProfileDetails = async (profileInput) => {
    if (!user?.uid) {
      throw new Error("No active user session found.");
    }

    const savedProfile = await withTimeout(saveUserProfile(user.uid, {
      ...profile,
      ...profileInput,
    }));

    syncDemoSessionProfile(savedProfile);
    setProfile(savedProfile);

    return savedProfile;
  };

  const refreshProfile = async () => {
    if (!user?.uid) {
      setProfile(null);
      return null;
    }

    const loadedProfile = await loadProfileForUser(user);
    setProfile(loadedProfile);
    return loadedProfile;
  };

  const signOutUser = async () => {
    await logoutAuthUser();
    clearSessionMeta();
    setUser(null);
    setProfile(null);
  };

  const contextValue = useMemo(
    () => ({
      user,
      profile,
      loading,
      registerWithEmail,
      loginWithEmail,
      loginWithGoogle,
      requestPhoneOtp,
      confirmPhoneOtp,
      updateProfileDetails,
      refreshProfile,
      signOutUser,
    }),
    [user, profile, loading]
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const contextValue = useContext(AuthContext);
  if (!contextValue) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }

  return contextValue;
}
