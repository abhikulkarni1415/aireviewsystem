import {
  RecaptchaVerifier,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { auth, googleProvider, isFirebaseEnabled } from "./firebase";
import { createLocalId, readJSON, storageKeys, writeJSON } from "./storageService";

const demoAuthListeners = new Set();
let phoneConfirmationResult = null;
let recaptchaVerifier = null;
let demoPhoneChallenge = null;
const defaultPhoneCountryCode = String(
  import.meta.env.VITE_DEFAULT_PHONE_COUNTRY_CODE || "+91"
).trim();

function ensureFirebaseAuthConfigured() {
  if (isFirebaseEnabled && auth) {
    return;
  }

  throw new Error(
    "Firebase auth is not configured. Please set valid VITE_FIREBASE_* values in .env."
  );
}

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

function getNormalizedDefaultCountryCode() {
  const countryDigits = digitsOnly(defaultPhoneCountryCode);
  return countryDigits ? `+${countryDigits}` : "+91";
}

export function normalizePhoneNumber(phoneNumberInput) {
  const rawPhoneNumber = String(phoneNumberInput || "").trim();

  if (!rawPhoneNumber) {
    throw new Error("Please enter phone number.");
  }

  const hasPlusPrefix = rawPhoneNumber.startsWith("+");
  const allDigits = digitsOnly(rawPhoneNumber);

  if (!allDigits) {
    throw new Error("Invalid phone number format. Use +919876543210.");
  }

  const defaultCountryCode = getNormalizedDefaultCountryCode();
  let normalizedPhoneNumber = "";

  if (hasPlusPrefix) {
    normalizedPhoneNumber = `+${allDigits}`;
  } else if (allDigits.length === 10) {
    normalizedPhoneNumber = `${defaultCountryCode}${allDigits}`;
  } else if (allDigits.length === 11 && allDigits.startsWith("0")) {
    normalizedPhoneNumber = `${defaultCountryCode}${allDigits.slice(1)}`;
  } else if (allDigits.length >= 11 && allDigits.length <= 15) {
    normalizedPhoneNumber = `+${allDigits}`;
  } else {
    throw new Error(
      "Invalid phone number format. Use E.164 format like +919876543210."
    );
  }

  if (!/^\+[1-9]\d{6,14}$/.test(normalizedPhoneNumber)) {
    throw new Error(
      "Invalid phone number format. Use E.164 format like +919876543210."
    );
  }

  return normalizedPhoneNumber;
}

function phoneMatches(savedPhoneNumber, targetPhoneNumber) {
  try {
    return normalizePhoneNumber(savedPhoneNumber) === targetPhoneNumber;
  } catch (error) {
    return String(savedPhoneNumber || "").trim() === targetPhoneNumber;
  }
}

function normalizeUser(user) {
  if (!user) {
    return null;
  }

  return {
    uid: user.uid,
    email: user.email || "",
    phoneNumber: user.phoneNumber || "",
    displayName: user.displayName || "",
    providerId:
      user.providerData?.[0]?.providerId ||
      user.providerId ||
      "custom",
  };
}

function emitDemoUser(nextUser) {
  demoAuthListeners.forEach((listener) => {
    listener(nextUser);
  });
}

function getDemoUsers() {
  return readJSON(storageKeys.authUsers, {});
}

function saveDemoUsers(users) {
  writeJSON(storageKeys.authUsers, users);
}

function getDemoSession() {
  return readJSON(storageKeys.demoSession, null);
}

function setDemoSession(nextUser) {
  writeJSON(storageKeys.demoSession, nextUser);
  emitDemoUser(nextUser);
}

function clearDemoSession() {
  writeJSON(storageKeys.demoSession, null);
  emitDemoUser(null);
}

export function syncDemoSessionProfile(profile) {
  if (isFirebaseEnabled) {
    return;
  }

  const currentSession = getDemoSession();
  if (!currentSession || !profile) {
    return;
  }

  const merged = {
    ...currentSession,
    displayName: profile.fullName || currentSession.displayName || "",
    email: profile.email || currentSession.email || "",
    phoneNumber: profile.phoneNumber || currentSession.phoneNumber || "",
  };

  setDemoSession(merged);
}

export async function signUpWithEmail({ email, password, displayName }) {
  ensureFirebaseAuthConfigured();

  if (isFirebaseEnabled) {
    const credentials = await createUserWithEmailAndPassword(auth, email, password);
    if (displayName) {
      await updateProfile(credentials.user, { displayName });
    }
    return normalizeUser(credentials.user);
  }

  const users = getDemoUsers();
  const duplicate = Object.values(users).find((item) => item.email === email);
  if (duplicate) {
    throw new Error("This email is already registered. Please log in.");
  }

  const uid = createLocalId("demo");
  const demoUser = {
    uid,
    email,
    password,
    displayName: displayName || email.split("@")[0],
    phoneNumber: "",
    providerId: "password",
  };

  users[uid] = demoUser;
  saveDemoUsers(users);
  const normalized = normalizeUser(demoUser);
  setDemoSession(normalized);
  return normalized;
}

export async function signInWithEmail({ email, password }) {
  ensureFirebaseAuthConfigured();

  if (isFirebaseEnabled) {
    const credentials = await signInWithEmailAndPassword(auth, email, password);
    return normalizeUser(credentials.user);
  }

  const users = getDemoUsers();
  const existing = Object.values(users).find((item) => item.email === email);

  if (!existing || existing.password !== password) {
    throw new Error("Invalid email or password.");
  }

  const normalized = normalizeUser(existing);
  setDemoSession(normalized);
  return normalized;
}

export async function signInWithGoogleProvider() {
  ensureFirebaseAuthConfigured();

  if (isFirebaseEnabled) {
    const credentials = await signInWithPopup(auth, googleProvider);
    return normalizeUser(credentials.user);
  }

  const uid = createLocalId("demo_google");
  const email = `${uid}@demo.revieworbit.local`;
  const demoUser = {
    uid,
    email,
    password: "",
    displayName: "Google Demo User",
    phoneNumber: "",
    providerId: "google.com",
  };

  const users = getDemoUsers();
  users[uid] = demoUser;
  saveDemoUsers(users);

  const normalized = normalizeUser(demoUser);
  setDemoSession(normalized);
  return normalized;
}

export async function sendPhoneOtp({ phoneNumber, mode = "login", recaptchaContainerId = "recaptcha-container" }) {
  ensureFirebaseAuthConfigured();

  const normalizedPhoneNumber = normalizePhoneNumber(phoneNumber);

  if (isFirebaseEnabled) {
    if (recaptchaVerifier) {
      recaptchaVerifier.clear();
      recaptchaVerifier = null;
    }

    recaptchaVerifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
      size: "invisible",
    });

    phoneConfirmationResult = await signInWithPhoneNumber(
      auth,
      normalizedPhoneNumber,
      recaptchaVerifier
    );

    return {
      debugCode: null,
      normalizedPhoneNumber,
    };
  }

  const users = getDemoUsers();
  const foundByPhone = Object.values(users).find((item) =>
    phoneMatches(item.phoneNumber, normalizedPhoneNumber)
  );

  if (mode === "login" && !foundByPhone) {
    throw new Error("Phone number not found in demo mode. Please sign up first.");
  }

  if (mode === "signup" && foundByPhone) {
    throw new Error("Phone number already exists in demo mode. Please log in.");
  }

  demoPhoneChallenge = {
    phoneNumber: normalizedPhoneNumber,
    mode,
    expectedOtp: "123456",
  };

  return {
    debugCode: "123456",
    normalizedPhoneNumber,
  };
}

export async function verifyPhoneOtp({ otp, profileSeed = {} }) {
  ensureFirebaseAuthConfigured();

  if (isFirebaseEnabled) {
    if (!phoneConfirmationResult) {
      throw new Error("No phone verification session found. Please request a new OTP.");
    }

    const credentials = await phoneConfirmationResult.confirm(otp);
    phoneConfirmationResult = null;
    return normalizeUser(credentials.user);
  }

  if (!demoPhoneChallenge) {
    throw new Error("No OTP request found. Please request OTP first.");
  }

  if (otp !== demoPhoneChallenge.expectedOtp) {
    throw new Error("Incorrect OTP. In demo mode use 123456.");
  }

  const users = getDemoUsers();
  let existing = Object.values(users).find(
    (item) => phoneMatches(item.phoneNumber, demoPhoneChallenge.phoneNumber)
  );

  if (!existing) {
    const uid = createLocalId("demo_phone");
    existing = {
      uid,
      email: profileSeed.email || `${uid}@phone.revieworbit.local`,
      password: "",
      displayName: profileSeed.fullName || "Phone Demo User",
      phoneNumber: demoPhoneChallenge.phoneNumber,
      providerId: "phone",
    };
    users[uid] = existing;
    saveDemoUsers(users);
  }

  demoPhoneChallenge = null;
  const normalized = normalizeUser(existing);
  setDemoSession(normalized);
  return normalized;
}

export async function logoutAuthUser() {
  ensureFirebaseAuthConfigured();

  if (isFirebaseEnabled) {
    await signOut(auth);
    return;
  }

  clearDemoSession();
}

export function subscribeToAuthChanges(callback) {
  if (!isFirebaseEnabled || !auth) {
    callback(null);
    return () => {};
  }

  if (isFirebaseEnabled) {
    return onAuthStateChanged(auth, (user) => {
      callback(normalizeUser(user));
    });
  }

  callback(getDemoSession());
  demoAuthListeners.add(callback);

  return () => {
    demoAuthListeners.delete(callback);
  };
}
