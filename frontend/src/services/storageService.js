const STORAGE_PREFIX = "revieworbit";

export const storageKeys = {
  authUsers: `${STORAGE_PREFIX}:authUsers`,
  demoSession: `${STORAGE_PREFIX}:demoSession`,
  profiles: `${STORAGE_PREFIX}:profiles`,
  reviewLinks: `${STORAGE_PREFIX}:reviewLinks`,
  reviewSubmissions: `${STORAGE_PREFIX}:reviewSubmissions`,
  payments: `${STORAGE_PREFIX}:payments`,
};

function hasWindow() {
  return typeof window !== "undefined";
}

export function readJSON(key, fallbackValue) {
  if (!hasWindow()) {
    return fallbackValue;
  }

  const rawValue = window.localStorage.getItem(key);
  if (!rawValue) {
    return fallbackValue;
  }

  try {
    return JSON.parse(rawValue);
  } catch (error) {
    return fallbackValue;
  }
}

export function writeJSON(key, value) {
  if (!hasWindow()) {
    return;
  }

  window.localStorage.setItem(key, JSON.stringify(value));
}

export function upsertRecord(collectionKey, id, value) {
  const collection = readJSON(collectionKey, {});
  collection[id] = {
    ...(collection[id] || {}),
    ...value,
  };
  writeJSON(collectionKey, collection);
  return collection[id];
}

export function listRecords(collectionKey) {
  const collection = readJSON(collectionKey, {});
  return Object.values(collection);
}

export function createLocalId(prefix = "id") {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}
