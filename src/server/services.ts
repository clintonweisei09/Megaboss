import crypto from 'node:crypto';
import type { AutomationTaskType } from '../types/megamanager.ts';

export interface GeneratedTokenPayload {
  plaintextTokenOnce: string;
  tokenPrefix: string;
  tokenHash: string;
  expiresAt: string;
}

export function generateInternalToken(ttlDays = 90): GeneratedTokenPayload {
  const clampedDays = Math.max(1, Math.min(365, Math.floor(ttlDays)));
  const rawHex = crypto.randomBytes(24).toString('hex');
  const plaintextTokenOnce = `mm_int_${rawHex}`;
  const tokenPrefix = plaintextTokenOnce.slice(0, 14);
  const tokenHash = crypto
    .createHash('sha256')
    .update(plaintextTokenOnce)
    .digest('hex');
  const expiresAt = new Date(Date.now() + clampedDays * 86400000).toISOString().slice(0, 10);

  return {
    plaintextTokenOnce,
    tokenPrefix,
    tokenHash,
    expiresAt,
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
