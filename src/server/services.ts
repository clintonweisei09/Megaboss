import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { allocateUniqueProxyAssignment } from '../lib/ipValidation.ts';
import type { AutomationTaskType, TokenExpirationType } from '../types/megamanager.ts';
import { getIpSecuritySnapshot, validateIpAddress } from './ipAuthService.ts';

export interface GeneratedTokenPayload {
  plaintextTokenOnce: string;
  tokenPrefix: string;
  tokenHash: string;
  expiresAt: string;
  expirationType: TokenExpirationType;
  neverExpires: boolean;
  validityDays: number | null;
  scopes: string[];
  rateLimitPerMin: number;
}

export interface GenerateTokenOptions {
  ttlDays?: number | null;
  expirationType?: TokenExpirationType;
  customExpiresAt?: string;
  neverExpires?: boolean;
  scopes?: string[];
  rateLimitPerMin?: number;
}

const DEFAULT_TOKEN_SCOPES = ['accounts:read', 'ads:draft', 'reports:export'];
const DEFAULT_RATE_LIMIT_PER_MIN = 30;
const REVOKED_TOKEN_HASHES = new Set<string>();
const TOKEN_RATE_BUCKETS = new Map<string, number[]>();

export function revokeServerTokenHash(tokenHash: string): void {
  if (tokenHash && typeof tokenHash === 'string') {
    REVOKED_TOKEN_HASHES.add(tokenHash.trim());
  }
}

export function isServerTokenHashRevoked(tokenHash: string): boolean {
  return REVOKED_TOKEN_HASHES.has((tokenHash || '').trim());
}

export function checkAndConsumeTokenRateLimit(
  bucketKey: string,
  limitPerMin = DEFAULT_RATE_LIMIT_PER_MIN,
  nowMs = Date.now()
): { allowed: boolean; remaining: number; limit: number; retryAfterSeconds: number } {
  const safeLimit = Math.max(1, Math.min(10000, Math.round(limitPerMin || DEFAULT_RATE_LIMIT_PER_MIN)));
  const windowStart = nowMs - 60000;
  const recent = (TOKEN_RATE_BUCKETS.get(bucketKey) || []).filter((ts) => ts > windowStart);

  if (recent.length >= safeLimit) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + 60000 - nowMs) / 1000));
    TOKEN_RATE_BUCKETS.set(bucketKey, recent);
    return {
      allowed: false,
      remaining: 0,
      limit: safeLimit,
      retryAfterSeconds,
    };
  }

  recent.push(nowMs);
  if (TOKEN_RATE_BUCKETS.size > 5000) {
    TOKEN_RATE_BUCKETS.clear();
  }
  TOKEN_RATE_BUCKETS.set(bucketKey, recent);
  return {
    allowed: true,
    remaining: Math.max(0, safeLimit - recent.length),
    limit: safeLimit,
    retryAfterSeconds: 0,
  };
}

export function clearTokenSecurityStateForTests(): void {
  REVOKED_TOKEN_HASHES.clear();
  TOKEN_RATE_BUCKETS.clear();
}

export function generateInternalToken(
  ttlOrOptions: number | GenerateTokenOptions = { expirationType: 'NEVER_EXPIRES', neverExpires: true }
): GeneratedTokenPayload {
  const options: GenerateTokenOptions =
    typeof ttlOrOptions === 'number' ? { ttlDays: ttlOrOptions } : (ttlOrOptions ?? {});

  const hasExplicitDays = typeof options.ttlDays === 'number' && Number.isFinite(options.ttlDays);
  const isCustomDate = options.expirationType === 'CUSTOM_DATE' && Boolean(options.customExpiresAt);
  const neverExpires =
    Boolean(options.neverExpires) ||
    options.expirationType === 'NEVER_EXPIRES' ||
    (!isCustomDate && options.expirationType !== 'DAYS' && !hasExplicitDays && options.neverExpires !== false);

  let expirationType: TokenExpirationType = 'NEVER_EXPIRES';
  let validityDays: number | null = null;
  let expiresAt = '';

  if (neverExpires) {
    expirationType = 'NEVER_EXPIRES';
    validityDays = null;
    expiresAt = 'NEVER_EXPIRES';
  } else if (options.expirationType === 'CUSTOM_DATE' && options.customExpiresAt) {
    const cleanDate = options.customExpiresAt.trim().slice(0, 10);
    const parsedMs = Date.parse(`${cleanDate}T23:59:59.999Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || Number.isNaN(parsedMs)) {
      throw new Error('Custom expiration date must be a valid YYYY-MM-DD date.');
    }
    if (parsedMs <= Date.now()) {
      throw new Error('Custom expiration date must be in the future.');
    }
    expirationType = 'CUSTOM_DATE';
    validityDays = Math.max(1, Math.ceil((parsedMs - Date.now()) / 86400000));
    expiresAt = cleanDate;
  } else {
    const rawDays = hasExplicitDays ? (options.ttlDays as number) : 90;
    const clampedDays = Math.max(1, Math.min(3650, Math.floor(rawDays)));
    expirationType = 'DAYS';
    validityDays = clampedDays;
    expiresAt = new Date(Date.now() + clampedDays * 86400000).toISOString().slice(0, 10);
  }

  const scopes =
    Array.isArray(options.scopes) && options.scopes.length > 0
      ? options.scopes.map((s) => String(s).trim().slice(0, 120)).filter(Boolean).slice(0, 10)
      : DEFAULT_TOKEN_SCOPES;

  const rateLimitPerMin =
    typeof options.rateLimitPerMin === 'number' && Number.isFinite(options.rateLimitPerMin)
      ? Math.max(1, Math.min(10000, Math.round(options.rateLimitPerMin)))
      : DEFAULT_RATE_LIMIT_PER_MIN;

  const rawHex = crypto.randomBytes(24).toString('hex');
  const plaintextTokenOnce = `mm_int_${rawHex}`;
  const tokenPrefix = plaintextTokenOnce.slice(0, 14);
  const tokenHash = crypto
    .createHash('sha256')
    .update(plaintextTokenOnce)
    .digest('hex');

  return {
    plaintextTokenOnce,
    tokenPrefix,
    tokenHash,
    expiresAt,
    expirationType,
    neverExpires,
    validityDays,
    scopes,
    rateLimitPerMin,
  };
}

export function verifyInternalToken(candidate: string, expectedHash: string): boolean {
  if (!candidate || !expectedHash) return false;
  const computed = crypto.createHash('sha256').update(candidate).digest('hex');
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyInternalTokenWithPolicy(input: {
  candidate: string;
  expectedHash: string;
  status?: string;
  expiresAt?: string;
  neverExpires?: boolean;
  scopes?: string[];
  requiredScope?: string;
  rateLimitPerMin?: number;
  bucketKey?: string;
}): {
  valid: boolean;
  outcome: 'ALLOWED' | 'REJECTED' | 'RATE_LIMITED' | 'REVOKED' | 'EXPIRED';
  reason: string;
  neverExpires: boolean;
  expiresAt: string;
  scopeAuthorized: boolean;
  rateLimitRemaining: number;
  rateLimitLimit: number;
  retryAfterSeconds: number;
} {
  const isUnlimited = Boolean(input.neverExpires) || input.expiresAt === 'NEVER_EXPIRES';
  const rate = checkAndConsumeTokenRateLimit(
    input.bucketKey || input.expectedHash.slice(0, 24) || 'global',
    input.rateLimitPerMin || DEFAULT_RATE_LIMIT_PER_MIN
  );

  if (!rate.allowed) {
    return {
      valid: false,
      outcome: 'RATE_LIMITED',
      reason: `API rate limit exceeded (${rate.limit} req/min). Retry in ${rate.retryAfterSeconds}s.`,
      neverExpires: isUnlimited,
      expiresAt: input.expiresAt || (isUnlimited ? 'NEVER_EXPIRES' : ''),
      scopeAuthorized: false,
      rateLimitRemaining: 0,
      rateLimitLimit: rate.limit,
      retryAfterSeconds: rate.retryAfterSeconds,
    };
  }

  if (input.status === 'REVOKED' || isServerTokenHashRevoked(input.expectedHash)) {
    return {
      valid: false,
      outcome: 'REVOKED',
      reason: 'Token has been revoked and cannot be used.',
      neverExpires: isUnlimited,
      expiresAt: input.expiresAt || '',
      scopeAuthorized: false,
      rateLimitRemaining: rate.remaining,
      rateLimitLimit: rate.limit,
      retryAfterSeconds: 0,
    };
  }

  if (!verifyInternalToken(input.candidate, input.expectedHash)) {
    return {
      valid: false,
      outcome: 'REJECTED',
      reason: 'Candidate token does not match the stored SHA-256 hash.',
      neverExpires: isUnlimited,
      expiresAt: input.expiresAt || '',
      scopeAuthorized: false,
      rateLimitRemaining: rate.remaining,
      rateLimitLimit: rate.limit,
      retryAfterSeconds: 0,
    };
  }

  if (!isUnlimited && input.expiresAt) {
    const expMs = Date.parse(
      input.expiresAt.length === 10 ? `${input.expiresAt}T23:59:59.999Z` : input.expiresAt
    );
    if (!Number.isNaN(expMs) && Date.now() > expMs) {
      return {
        valid: false,
        outcome: 'EXPIRED',
        reason: `Token expired on ${input.expiresAt}.`,
        neverExpires: false,
        expiresAt: input.expiresAt,
        scopeAuthorized: false,
        rateLimitRemaining: rate.remaining,
        rateLimitLimit: rate.limit,
        retryAfterSeconds: 0,
      };
    }
  }

  const scopes = Array.isArray(input.scopes) ? input.scopes : [];
  const requiredScope = (input.requiredScope || '').trim();
  const scopeAuthorized = !requiredScope || scopes.includes(requiredScope) || scopes.includes('*');

  if (!scopeAuthorized) {
    return {
      valid: false,
      outcome: 'REJECTED',
      reason: `Token is valid but lacks required permission scope "${requiredScope}".`,
      neverExpires: isUnlimited,
      expiresAt: isUnlimited ? 'NEVER_EXPIRES' : input.expiresAt || '',
      scopeAuthorized: false,
      rateLimitRemaining: rate.remaining,
      rateLimitLimit: rate.limit,
      retryAfterSeconds: 0,
    };
  }

  return {
    valid: true,
    outcome: 'ALLOWED',
    reason: isUnlimited
      ? 'VALID — Timing-safe SHA-256 match (Never Expires; API rate limits remain active).'
      : `VALID — Timing-safe SHA-256 match (expires ${input.expiresAt || 'scheduled'}).`,
    neverExpires: isUnlimited,
    expiresAt: isUnlimited ? 'NEVER_EXPIRES' : input.expiresAt || '',
    scopeAuthorized: true,
    rateLimitRemaining: rate.remaining,
    rateLimitLimit: rate.limit,
    retryAfterSeconds: 0,
  };
}

export function computeRetryBackoffMs(retryCount: number, baseMs = 1000): number {
  const safeCount = Math.max(0, Math.min(10, retryCount));
  return Math.min(60000, baseMs * Math.pow(2, safeCount));
}

export interface TaskEvaluationResult {
  allowed: boolean;
  nextStatus: 'COMPLETED' | 'AWAITING_APPROVAL' | 'FAILED' | 'PAUSED';
  reason: string;
  backoffMs: number;
}

const PERMITTED_TASK_TYPES: AutomationTaskType[] = [
  'ACCOUNT_SYNC',
  'GMAIL_CONFIRMATION_SCAN',
  'DRAFT_PREP',
  'APPROVAL_DISPATCH',
  'RETRY_RECOVERY',
  'VERIFICATION_SYNC',
  'VERIFICATION_REMINDER',
];

export function evaluateTaskCompliance(input: {
  taskType: AutomationTaskType;
  requiresManualApproval: boolean;
  isApproved: boolean;
  retryCount: number;
  maxRetries: number;
  simulateTechnicalError?: boolean;
}): TaskEvaluationResult {
  if (!PERMITTED_TASK_TYPES.includes(input.taskType)) {
    return {
      allowed: false,
      nextStatus: 'FAILED',
      reason: 'Task type is not in the permitted compliance allowlist.',
      backoffMs: 0,
    };
  }

  if (input.taskType === 'APPROVAL_DISPATCH' || input.requiresManualApproval) {
    if (!input.isApproved) {
      return {
        allowed: false,
        nextStatus: 'AWAITING_APPROVAL',
        reason: 'Manual administrator approval checkpoint required before proceeding.',
        backoffMs: 0,
      };
    }
  }

  if (input.simulateTechnicalError) {
    if (input.retryCount >= input.maxRetries) {
      return {
        allowed: false,
        nextStatus: 'FAILED',
        reason: 'Max technical retries reached. Escalated for manual operator review.',
        backoffMs: 0,
      };
    }
    return {
      allowed: false,
      nextStatus: 'PAUSED',
      reason: 'Transient technical failure detected. Safe exponential backoff scheduled.',
      backoffMs: computeRetryBackoffMs(input.retryCount),
    };
  }

  return {
    allowed: true,
    nextStatus: 'COMPLETED',
    reason: 'Compliant task executed and verified.',
    backoffMs: 0,
  };
}

export function checkComplianceRules(title: string, description: string): {
  compliant: boolean;
  issues: string[];
} {
  const text = `${title} ${description}`.toLowerCase();
  const issues: string[] = [];

  const blockedTerms = [
    'bypass verification',
    'fake id',
    'underage',
    'minor',
    'captcha solver',
    'kyc bypass',
    'plaintext password',
  ];

  for (const term of blockedTerms) {
    if (text.includes(term)) {
      issues.push(`Contains prohibited compliance phrase: "${term}"`);
    }
  }

  if (title.trim().length < 3) {
    issues.push('Title must be at least 3 characters.');
  }
  if (description.trim().length < 10) {
    issues.push('Description must be at least 10 characters.');
  }

  return {
    compliant: issues.length === 0,
    issues,
  };
}

export const BULK_ONBOARDING_DAILY_LIMIT = 100;
const BULK_QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
const BULK_QUOTA_DIR = path.resolve(process.cwd(), '.data');
const BULK_QUOTA_PATH = path.resolve(BULK_QUOTA_DIR, 'bulk-onboarding-quota.json');

let bulkOnboardingTimestamps: number[] | null = null;

function loadBulkQuotaTimestamps(): number[] {
  if (bulkOnboardingTimestamps !== null) return bulkOnboardingTimestamps;
  try {
    if (BULK_QUOTA_PATH.startsWith(BULK_QUOTA_DIR + path.sep) && fs.existsSync(BULK_QUOTA_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(BULK_QUOTA_PATH, 'utf-8')) as { timestamps?: unknown };
      if (Array.isArray(parsed.timestamps)) {
        bulkOnboardingTimestamps = parsed.timestamps.filter(
          (t): t is number => typeof t === 'number' && Number.isFinite(t)
        );
        return bulkOnboardingTimestamps;
      }
    }
  } catch {
    // Initialize fresh quota window
  }
  bulkOnboardingTimestamps = [];
  return bulkOnboardingTimestamps;
}

function saveBulkQuotaTimestamps(timestamps: number[]): void {
  bulkOnboardingTimestamps = timestamps;
  try {
    if (!BULK_QUOTA_PATH.startsWith(BULK_QUOTA_DIR + path.sep)) return;
    fs.mkdirSync(BULK_QUOTA_DIR, { recursive: true });
    fs.writeFileSync(BULK_QUOTA_PATH, JSON.stringify({ timestamps }, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only environments
  }
}

export interface BulkOnboardingQuotaStatus {
  limit: number;
  usedLast24h: number;
  remainingToday: number;
  windowHours: number;
  nextResetAt: string | null;
}

export function getBulkOnboardingQuotaStatus(nowMs = Date.now()): BulkOnboardingQuotaStatus {
  const cutoff = nowMs - BULK_QUOTA_WINDOW_MS;
  const active = loadBulkQuotaTimestamps().filter((ts) => ts > cutoff);
  if (active.length !== loadBulkQuotaTimestamps().length) {
    saveBulkQuotaTimestamps(active);
  }
  const oldest = active.length > 0 ? Math.min(...active) : null;
  return {
    limit: BULK_ONBOARDING_DAILY_LIMIT,
    usedLast24h: active.length,
    remainingToday: Math.max(0, BULK_ONBOARDING_DAILY_LIMIT - active.length),
    windowHours: 24,
    nextResetAt: oldest !== null ? new Date(oldest + BULK_QUOTA_WINDOW_MS).toISOString() : null,
  };
}

export function consumeBulkOnboardingQuota(
  requestedCount: number,
  nowMs = Date.now()
): { allowed: boolean; error?: string; quota: BulkOnboardingQuotaStatus } {
  const safeCount = Math.max(0, Math.floor(requestedCount));
  const current = getBulkOnboardingQuotaStatus(nowMs);
  if (safeCount <= 0) {
    return { allowed: false, error: 'At least 1 valid account is required for bulk onboarding.', quota: current };
  }
  if (safeCount > current.remainingToday) {
    return {
      allowed: false,
      error: `Daily bulk onboarding limit is ${BULK_ONBOARDING_DAILY_LIMIT} accounts per 24h (${current.usedLast24h} used, ${current.remainingToday} remaining today). Reduce batch size to ${current.remainingToday} or wait for rolling 24h reset.`,
      quota: current,
    };
  }
  const cutoff = nowMs - BULK_QUOTA_WINDOW_MS;
  const existing = loadBulkQuotaTimestamps().filter((ts) => ts > cutoff);
  const additions = Array.from({ length: safeCount }, () => nowMs);
  saveBulkQuotaTimestamps([...existing, ...additions]);
  return {
    allowed: true,
    quota: getBulkOnboardingQuotaStatus(nowMs),
  };
}

export function clearBulkOnboardingQuotaForTests(): void {
  saveBulkQuotaTimestamps([]);
}

export interface BulkOnboardingInputRow {
  accountCode: string;
  advertiserName: string;
  email: string;
  gmailProvider?: string;
  primaryState: string;
  primaryCity: string;
  targetZip: string;
  mobileNumber?: string;
  ipAddress?: string;
  proxyReference?: string;
}

export interface PreparedBulkOnboardingItem {
  accountCode: string;
  advertiserName: string;
  email: string;
  gmailProvider: string;
  primaryState: string;
  primaryCity: string;
  targetZip: string;
  mobileNumber?: string;
  ipAddress?: string;
  ipVersion?: 'IPv4' | 'IPv6';
  proxyReference?: string;
  profileToken: GeneratedTokenPayload;
  starterAdDraft: {
    title: string;
    category: 'WOMEN SEEK MEN';
    description: string;
    targetCity: string;
    targetState: string;
    targetZip: string;
    age: number;
  };
}

export function prepareBulkOnboardingBatch(
  rows: BulkOnboardingInputRow[],
  options: { nowMs?: number; dryRun?: boolean } = {}
): {
  ok: boolean;
  error?: string;
  quota: BulkOnboardingQuotaStatus;
  accepted: PreparedBulkOnboardingItem[];
  rejected: Array<{ rowIndex: number; email: string; accountCode: string; reason: string }>;
} {
  const nowMs = options.nowMs ?? Date.now();
  const quotaBefore = getBulkOnboardingQuotaStatus(nowMs);
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      ok: false,
      error: 'Provide at least 1 account row to process.',
      quota: quotaBefore,
      accepted: [],
      rejected: [],
    };
  }
  if (rows.length > BULK_ONBOARDING_DAILY_LIMIT) {
    return {
      ok: false,
      error: `Batch contains ${rows.length} rows, exceeding the maximum ${BULK_ONBOARDING_DAILY_LIMIT} accounts per 24h limit.`,
      quota: quotaBefore,
      accepted: [],
      rejected: [],
    };
  }

  const snapshot = getIpSecuritySnapshot();
  const usedIps = new Set<string>(snapshot.entries.map((e) => e.ipAddress.toLowerCase()));
  const usedRefs = new Set<string>(
    snapshot.entries.map((e) => (e.proxyReference || '').trim().toLowerCase()).filter(Boolean)
  );
  const seenEmails = new Set<string>();

  const accepted: PreparedBulkOnboardingItem[] = [];
  const rejected: Array<{ rowIndex: number; email: string; accountCode: string; reason: string }> = [];

  rows.forEach((raw, idx) => {
    const cleanEmail = String(raw.email || '').trim().toLowerCase();
    const cleanCode = String(raw.accountCode || `MP-${(idx + 1).toString().padStart(3, '0')}`).trim();
    const cleanName = String(raw.advertiserName || cleanEmail.split('@')[0] || cleanCode).trim();
    const cleanState = String(raw.primaryState || 'NY').trim().toUpperCase().slice(0, 2);
    const cleanCity = String(raw.primaryCity || 'New York City').trim().slice(0, 80);
    const cleanZip = String(raw.targetZip || '10019').trim().slice(0, 10);
    const rawIp = String(raw.ipAddress || '').trim();
    const rawProxyRef = String(raw.proxyReference || '').trim().slice(0, 60);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      rejected.push({ rowIndex: idx + 1, email: cleanEmail, accountCode: cleanCode, reason: 'Invalid email address.' });
      return;
    }
    if (seenEmails.has(cleanEmail)) {
      rejected.push({ rowIndex: idx + 1, email: cleanEmail, accountCode: cleanCode, reason: `Duplicate email ${cleanEmail} in batch.` });
      return;
    }
    if (cleanName.length < 2) {
      rejected.push({ rowIndex: idx + 1, email: cleanEmail, accountCode: cleanCode, reason: 'Advertiser name must be at least 2 characters.' });
      return;
    }
    if (!/^[A-Z]{2}$/.test(cleanState) || !/^\d{5}(-\d{4})?$/.test(cleanZip)) {
      rejected.push({ rowIndex: idx + 1, email: cleanEmail, accountCode: cleanCode, reason: 'Invalid US state or ZIP code.' });
      return;
    }

    let normalizedIp: string;
    let ipVersion: 'IPv4' | 'IPv6';
    let proxyRef: string;

    if (rawIp) {
      const ipCheck = validateIpAddress(rawIp);
      if (!ipCheck.valid || ipCheck.version === 'UNKNOWN') {
        rejected.push({
          rowIndex: idx + 1,
          email: cleanEmail,
          accountCode: cleanCode,
          reason: ipCheck.error || 'Invalid IPv4/IPv6 address.',
        });
        return;
      }
      if (usedIps.has(ipCheck.normalized.toLowerCase())) {
        rejected.push({
          rowIndex: idx + 1,
          email: cleanEmail,
          accountCode: cleanCode,
          reason: `Proxy IP ${ipCheck.normalized} is already used by another account/email. Each email must have a unique proxy IP.`,
        });
        return;
      }
      normalizedIp = ipCheck.normalized;
      ipVersion = ipCheck.version;
    } else {
      const auto = allocateUniqueProxyAssignment({
        existingIps: usedIps,
        existingProxyRefs: usedRefs,
        seedIndex: idx + snapshot.entries.length,
      });
      normalizedIp = auto.ipAddress;
      ipVersion = 'IPv4';
      proxyRef = rawProxyRef || auto.proxyReference;
    }

    if (!rawIp) {
      // proxyRef already assigned above (or custom rawProxyRef)
      if (rawProxyRef && usedRefs.has(rawProxyRef.toLowerCase())) {
        rejected.push({
          rowIndex: idx + 1,
          email: cleanEmail,
          accountCode: cleanCode,
          reason: `Proxy #${rawProxyRef} is already assigned to another account. Use a unique Proxy Number.`,
        });
        return;
      }
    } else {
      if (rawProxyRef) {
        if (usedRefs.has(rawProxyRef.toLowerCase())) {
          rejected.push({
            rowIndex: idx + 1,
            email: cleanEmail,
            accountCode: cleanCode,
            reason: `Proxy #${rawProxyRef} is already assigned to another account. Use a unique Proxy Number.`,
          });
          return;
        }
        proxyRef = rawProxyRef;
      } else {
        const auto = allocateUniqueProxyAssignment({
          existingIps: usedIps,
          existingProxyRefs: usedRefs,
          seedIndex: idx + snapshot.entries.length,
        });
        proxyRef = auto.proxyReference;
      }
    }

    const adTitle = `${cleanName} — Verified Companion in ${cleanCity}, ${cleanState}`.slice(0, 140);
    const adDescription =
      `Verified adult directory profile (${cleanCode}) welcoming respectful inquiries in ${cleanCity}, ${cleanState} (${cleanZip}). Category: Women seek men. Consenting adults 18+ only.`;
    const compliance = checkComplianceRules(adTitle, adDescription);
    if (!compliance.compliant) {
      rejected.push({
        rowIndex: idx + 1,
        email: cleanEmail,
        accountCode: cleanCode,
        reason: compliance.issues.join(' '),
      });
      return;
    }

    seenEmails.add(cleanEmail);
    usedIps.add(normalizedIp.toLowerCase());
    usedRefs.add(proxyRef!.toLowerCase());

    const profileToken = generateInternalToken({
      expirationType: 'NEVER_EXPIRES',
      neverExpires: true,
      scopes: ['profile:tokens', 'ad:women_seek_men', 'gmail:oauth'],
      rateLimitPerMin: 60,
    });

    accepted.push({
      accountCode: cleanCode,
      advertiserName: cleanName,
      email: cleanEmail,
      gmailProvider: String(raw.gmailProvider || cleanEmail.split('@')[1] || 'gmail.com').trim(),
      primaryState: cleanState,
      primaryCity: cleanCity,
      targetZip: cleanZip,
      mobileNumber: raw.mobileNumber ? String(raw.mobileNumber).trim().slice(0, 24) : undefined,
      ipAddress: normalizedIp,
      ipVersion,
      proxyReference: proxyRef!,
      profileToken,
      starterAdDraft: {
        title: adTitle,
        category: 'WOMEN SEEK MEN',
        description: adDescription,
        targetCity: cleanCity,
        targetState: cleanState,
        targetZip: cleanZip,
        age: 24,
      },
    });
  });

  if (accepted.length === 0) {
    return {
      ok: false,
      error: rejected[0]?.reason || 'No valid rows found in batch.',
      quota: quotaBefore,
      accepted: [],
      rejected,
    };
  }

  if (options.dryRun) {
    const allowed = accepted.length <= quotaBefore.remainingToday;
    return {
      ok: allowed,
      error: allowed
        ? undefined
        : `Daily bulk onboarding limit is ${BULK_ONBOARDING_DAILY_LIMIT} accounts per 24h (${quotaBefore.remainingToday} remaining today).`,
      quota: quotaBefore,
      accepted,
      rejected,
    };
  }

  const consumed = consumeBulkOnboardingQuota(accepted.length, nowMs);
  if (!consumed.allowed) {
    return {
      ok: false,
      error: consumed.error,
      quota: consumed.quota,
      accepted: [],
      rejected,
    };
  }

  return {
    ok: true,
    quota: consumed.quota,
    accepted,
    rejected,
  };
}

