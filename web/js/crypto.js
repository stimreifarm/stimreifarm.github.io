const MAGIC = "STM1";
const SALT_LEN = 16;
const IV_LEN = 12;
const HEADER_LEN = 4 + SALT_LEN + IV_LEN;
const PBKDF2_ITERATIONS = 200000;
const STORAGE_KEY = "stimrei_vault_v1";

let activeKey = null;

export function isCryptoAvailable() {
  return Boolean(
    globalThis.crypto?.subtle &&
      globalThis.TextEncoder &&
      globalThis.TextDecoder
  );
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function parseEnvelope(encBuffer) {
  const bytes = encBuffer instanceof Uint8Array ? encBuffer : new Uint8Array(encBuffer);
  if (bytes.byteLength < HEADER_LEN + 16) {
    throw new Error("Érvénytelen titkosított adatcsomag.");
  }
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== MAGIC) {
    throw new Error("Ismeretlen adatformátum.");
  }
  return {
    header: bytes.subarray(0, HEADER_LEN),
    salt: bytes.subarray(4, 4 + SALT_LEN),
    iv: bytes.subarray(4 + SALT_LEN, HEADER_LEN),
    ciphertext: bytes.subarray(HEADER_LEN),
  };
}

async function deriveKeyFromPassword(password, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    true,
    ["decrypt"]
  );
}

async function decryptWithKey(encBuffer, aesKey) {
  const { header, iv, ciphertext } = parseEnvelope(encBuffer);
  return crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: header,
    },
    aesKey,
    ciphertext
  );
}

function readStoredRecord() {
  for (const store of [globalThis.localStorage, globalThis.sessionStorage]) {
    if (!store) continue;
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.salt === "string" && typeof parsed.key === "string") {
        return parsed;
      }
    } catch {
      // Ignore storage access or parse failures
    }
  }
  return null;
}

function saveStoredRecord(record, remember) {
  const target = remember ? globalThis.localStorage : globalThis.sessionStorage;
  const other = remember ? globalThis.sessionStorage : globalThis.localStorage;
  try {
    other?.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
  try {
    target?.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function clearStoredSession() {
  activeKey = null;
  for (const store of [globalThis.localStorage, globalThis.sessionStorage]) {
    try {
      store?.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export async function tryRestoreSession(sampleEncBuffer) {
  const stored = readStoredRecord();
  if (!stored) return null;

  try {
    const { salt } = parseEnvelope(sampleEncBuffer);
    if (stored.salt !== bytesToBase64(salt)) {
      clearStoredSession();
      return null;
    }
    const rawKeyBytes = base64ToBytes(stored.key);
    const key = await crypto.subtle.importKey(
      "raw",
      rawKeyBytes,
      { name: "AES-GCM", length: 256 },
      true,
      ["decrypt"]
    );
    const plainBuffer = await decryptWithKey(sampleEncBuffer, key);
    activeKey = key;
    return plainBuffer;
  } catch {
    clearStoredSession();
    return null;
  }
}

export async function unlockWithPassword(password, sampleEncBuffer, remember = true) {
  const { salt } = parseEnvelope(sampleEncBuffer);
  const key = await deriveKeyFromPassword(password, salt);
  const plainBuffer = await decryptWithKey(sampleEncBuffer, key);
  const rawKey = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  activeKey = key;
  saveStoredRecord(
    {
      salt: bytesToBase64(salt),
      key: bytesToBase64(rawKey),
    },
    remember
  );
  return plainBuffer;
}

export async function decryptActiveBuffer(encBuffer) {
  if (!activeKey) {
    throw new Error("A munkamenet zárolva van.");
  }
  return decryptWithKey(encBuffer, activeKey);
}
