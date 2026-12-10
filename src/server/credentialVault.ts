import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface SealedEnvelope {
  ciphertext: string;
  iv: string;
  authTag: string;
  algorithm: 'aes-256-gcm';
  keyVersion: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_KEY_PATH = path.resolve(DATA_DIR, 'vault-key.hex');
let cachedLocalKey: Buffer | null = null;

function loadOrCreateLocalVaultKey(): Buffer {
  if (cachedLocalKey) {
    return cachedLocalKey;
  }
  try {
    if (fs.existsSync(LOCAL_KEY_PATH)) {
      const hex = fs.readFileSync(LOCAL_KEY_PATH, 'utf-8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        cachedLocalKey = Buffer.from(hex, 'hex');
        return cachedLocalKey;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(LOCAL_KEY_PATH, generated.toString('hex'), { encoding: 'utf-8', mode: 0o600 });
    cachedLocalKey = generated;
    return generated;
  } catch {
    if (!cachedLocalKey) {
      cachedLocalKey = crypto.randomBytes(32);
    }
    return cachedLocalKey;
  }
}

function resolveEncryptionKey(): { key: Buffer; configured: boolean; keyVersion: string } {
  const envSecret = (process.env.APP_ENCRYPTION_KEY || '').trim();
  if (envSecret.length > 0) {
    return {
      key: crypto.createHash('sha256').update(envSecret, 'utf-8').digest(),
      configured: true,
      keyVersion: 'env-v1',
    };
  }
  return {
    key: loadOrCreateLocalVaultKey(),
    configured: false,
    keyVersion: 'local-vault-v1',
  };
}

export function getCredentialVaultStatus(): {
  configured: boolean;
  keyVersion: string;
  algorithm: 'aes-256-gcm';
  warning: string | null;
} {
  const { configured, keyVersion } = resolveEncryptionKey();
  return {
    configured,
    keyVersion,
    algorithm: 'aes-256-gcm',
    warning: configured
      ? null
      : 'APP_ENCRYPTION_KEY is not configured in Secrets. Credentials are encrypted using a persistent server-local AES-256 key until APP_ENCRYPTION_KEY is added.',
  };
}

export function sealSecret(plaintext: string): SealedEnvelope & { configured: boolean } {
  if (typeof plaintext !== 'string' || plaintext.length === 0 || plaintext.length > 512) {
    throw new Error('Password must be between 1 and 512 characters.');
  }
  const { key, configured, keyVersion } = resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    algorithm: 'aes-256-gcm',
    keyVersion,
    configured,
  };
}

export function revealSecret(envelope: {
  ciphertext: string;
  iv: string;
  authTag: string;
  algorithm?: string;
}): string {
  if (!envelope.ciphertext || !envelope.iv || !envelope.authTag) {
    throw new Error('Incomplete encrypted credential payload.');
  }
  const { key } = resolveEncryptionKey();
  const iv = Buffer.from(envelope.iv, 'base64');
  const authTag = Buffer.from(envelope.authTag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  try {
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf-8');
  } catch {
    throw new Error(
      'Unable to decrypt stored password. If APP_ENCRYPTION_KEY changed or was not set when the credential was saved, re-save the password in Edit Account.'
    );
  }
}
