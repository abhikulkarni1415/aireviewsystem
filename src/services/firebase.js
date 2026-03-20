import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore, initializeFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

const requiredFirebaseConfig = {
  apiKey: firebaseConfig.apiKey,
  authDomain: firebaseConfig.authDomain,
  projectId: firebaseConfig.projectId,
  storageBucket: firebaseConfig.storageBucket,
  messagingSenderId: firebaseConfig.messagingSenderId,
  appId: firebaseConfig.appId,
};

const isFirebaseEnabled = Object.values(requiredFirebaseConfig).every(
  (value) => typeof value === "string" && value.length > 0 && !value.startsWith("TEMP_")
);

function readBooleanEnv(name, fallbackValue) {
  const raw = String(import.meta.env[name] ?? "").trim().toLowerCase();
  if (raw === "true") {
    return true;
  }

  if (raw === "false") {
    return false;
  }

  return fallbackValue;
}

const firestoreAutoDetectLongPolling = readBooleanEnv(
  "VITE_FIRESTORE_AUTO_DETECT_LONG_POLLING",
  true
);
const firestoreForceLongPolling = readBooleanEnv(
  "VITE_FIRESTORE_FORCE_LONG_POLLING",
  false
);

let app = null;
let auth = null;
let db = null;
let googleProvider = null;

if (isFirebaseEnabled) {
  app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);

  if (firestoreAutoDetectLongPolling || firestoreForceLongPolling) {
    try {
      db = initializeFirestore(app, {
        experimentalAutoDetectLongPolling: firestoreAutoDetectLongPolling,
        experimentalForceLongPolling: firestoreForceLongPolling,
        useFetchStreams: false,
      });
    } catch (error) {
      db = getFirestore(app);
    }
  } else {
    db = getFirestore(app);
  }

  googleProvider = new GoogleAuthProvider();
}

export { app, auth, db, firebaseConfig, googleProvider, isFirebaseEnabled };
