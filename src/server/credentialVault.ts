import crypto from 'node:crypto';

export interface SealedEnvelope {
  ciphertext: string;
  iv: string;
  authTag: string;
  algorithm: 'aes-256-gcm';
  keyVersion: string;
}

let ephemeralSessionKey: Buffer | null = null;

function resolveEncryptionKey(): { key: Buffer; configured: boolean; keyVersion: string } {
  const envSecret = (process.env.APP_ENCRYPTION_KEY || '').trim();
  if (envSecret.length > 0) {
    return {
      key: crypto.createHash('sha256').update(envSecret, 'utf-8').digest(),
      configured: true,
      keyVersion: 'env-v1',
    };
  }
  if (!ephemeralSessionKey) {
    ephemeralSessionKey = crypto.randomBytes(32);
  }
  return {
    key: ephemeralSessionKey,
    configured: false,
    keyVersion: 'ephemeral-session-v1',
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
      : 'APP_ENCRYPTION_KEY is not configured in Secrets. Credentials sealed in this session use a temporary server memory key until APP_ENCRYPTION_KEY is added.',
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
