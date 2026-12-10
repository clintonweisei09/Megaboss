/**
 * Browser WebCrypto AES-256-GCM fallback vault and SHA-256 token generator.
 * Used only when the Express API backend is unavailable (e.g., static GitHub Pages
 * deployment without VITE_API_BASE_URL or an upstream proxy returning HTTP 403 HTML).
 *
 * Non-extractable AES-256-GCM CryptoKeys are persisted per owner UID inside IndexedDB
 * (`megamanager_client_vault`) so raw key bytes are never hardcoded or uploaded to Firestore.
 */

export interface SealedEnvelopePayload {
  ciphertext: string;
  iv: string;
  authTag: string;
  algorithm: 'aes-256-gcm';
  keyVersion: string;
}

export interface GeneratedClientProfileToken {
  tokenPrefix: string;
  tokenHash: string;
  plaintextTokenOnce: string;
  expiresAt: string;
  expirationType: 'NEVER_EXPIRES';
  neverExpires: true;
  validityDays: null;
  scopes: string[];
  rateLimitPerMin: number;
}

export const BROWSER_VAULT_KEY_VERSION = 'browser-aesgcm-v1';
const IDB_NAME = 'megamanager_client_vault';
const IDB_STORE = 'aes_keys';

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const memoryFallbackKeys = new Map<string, CryptoKey>();

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB vault.'));
  });
}

async function readStoredCryptoKey(ownerUid: string): Promise<CryptoKey | null> {
  const memKey = memoryFallbackKeys.get(ownerUid);
  if (memKey) return memKey;
  try {
    const db = await openVaultDb();
    return await new Promise<CryptoKey | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(`aesgcm:${ownerUid}`);
      req.onsuccess = () => resolve((req.result as CryptoKey | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeStoredCryptoKey(ownerUid: string, key: CryptoKey): Promise<void> {
  memoryFallbackKeys.set(ownerUid, key);
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(key, `aesgcm:${ownerUid}`);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Keep memory fallback key if IndexedDB write is restricted (e.g. private browsing)
  }
}

async function getOrCreateOwnerAesKey(ownerUid: string): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Browser WebCrypto is required to encrypt credentials when the backend is offline.');
  }
  const existing = await readStoredCryptoKey(ownerUid);
  if (existing) return existing;

  const generated = await subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  await writeStoredCryptoKey(ownerUid, generated);
  return generated;
}

export function isBrowserVaultKeyVersion(keyVersion?: string | null): boolean {
  return typeof keyVersion === 'string' && keyVersion.startsWith('browser-');
}

export async function sealWithBrowserVault(
  ownerUid: string,
  plaintext: string
): Promise<SealedEnvelopePayload> {
  if (!plaintext) {
    throw new Error('Cannot encrypt an empty credential.');
  }
  const key = await getOrCreateOwnerAesKey(ownerUid);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encryptedBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128 },
    key,
    encoded
  );
  const combined = new Uint8Array(encryptedBuffer);
  if (combined.length < 17) {
    throw new Error('AES-GCM encryption produced an unexpected payload length.');
  }
  const ciphertextBytes = combined.slice(0, combined.length - 16);
  const authTagBytes = combined.slice(combined.length - 16);

  return {
    ciphertext: bytesToBase64(ciphertextBytes),
    iv: bytesToBase64(iv),
    authTag: bytesToBase64(authTagBytes),
    algorithm: 'aes-256-gcm',
    keyVersion: BROWSER_VAULT_KEY_VERSION,
  };
}

export async function revealWithBrowserVault(
  ownerUid: string,
  envelope: {
    ciphertext: string;
    iv: string;
    authTag: string;
    algorithm?: string;
  }
): Promise<string> {
  if (envelope.algorithm && envelope.algorithm !== 'aes-256-gcm') {
    throw new Error('Unsupported credential encryption algorithm.');
  }
  const key = await readStoredCryptoKey(ownerUid);
  if (!key) {
    throw new Error(
      'This password was encrypted on a different browser or cleared keystore. Edit or Set a new password in this browser, or connect the Express backend.'
    );
  }
  const iv = base64ToBytes(envelope.iv);
  const ciphertextBytes = base64ToBytes(envelope.ciphertext);
  const authTagBytes = base64ToBytes(envelope.authTag);
  const combined = new Uint8Array(ciphertextBytes.length + authTagBytes.length);
  combined.set(ciphertextBytes, 0);
  combined.set(authTagBytes, ciphertextBytes.length);

  try {
    const ivCopy = new Uint8Array(iv.length);
    ivCopy.set(iv);
    const combinedCopy = new Uint8Array(combined.length);
    combinedCopy.set(combined);
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivCopy, tagLength: 128 },
      key,
      combinedCopy
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    throw new Error(
      'Unable to decrypt this password with the current browser keystore. Re-save the password to re-encrypt it.'
    );
  }
}

export async function generateClientProfileToken(options?: {
  scopes?: string[];
  rateLimitPerMin?: number;
}): Promise<GeneratedClientProfileToken> {
  const randomBytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
  const plaintextTokenOnce = `mm_live_${toBase64Url(randomBytes)}`;
  const digestBuffer = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(plaintextTokenOnce)
  );
  const digestBytes = new Uint8Array(digestBuffer);
  const tokenHash = Array.from(digestBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return {
    tokenPrefix: plaintextTokenOnce.slice(0, 14),
    tokenHash,
    plaintextTokenOnce,
    expiresAt: 'NEVER_EXPIRES',
    expirationType: 'NEVER_EXPIRES',
    neverExpires: true,
    validityDays: null,
    scopes: options?.scopes?.length ? options.scopes : ['profile:tokens', 'ad:women_seek_men', 'gmail:oauth'],
    rateLimitPerMin: options?.rateLimitPerMin ?? 60,
  };
}
