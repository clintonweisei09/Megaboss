import crypto from 'node:crypto';
import {
  getIntegrationsOverview,
  isSafeProviderHttpsUrl,
  type IntegrationRuntimeMap,
} from './integrationManager.ts';
import type {
  EnvironmentMode,
  IntegrationCategory,
  VerificationProviderStatusItem,
  VerificationRecordStatus,
  VerificationType,
} from '../types/megamanager.ts';

export { isSafeProviderHttpsUrl };

export interface PhoneValidationResult {
  valid: boolean;
  e164: string;
  masked: string;
  error?: string;
}

export function maskPhoneNumber(e164OrRaw: string): string {
  const digits = e164OrRaw.replace(/\D/g, '');
  if (digits.length < 4) return '•••-••••';
  const last4 = digits.slice(-4);
  return `***-***-${last4}`;
}

export function validatePhoneNumber(raw: string): PhoneValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, e164: '', masked: '', error: 'Phone number is required.' };
  }

  const stripped = trimmed.replace(/[\s().-]/g, '');
  let normalized = stripped;

  if (/^\d{10}$/.test(stripped)) {
    normalized = `+1${stripped}`;
  } else if (/^1\d{10}$/.test(stripped)) {
    normalized = `+${stripped}`;
  } else if (!/^\+[1-9]\d{7,14}$/.test(stripped)) {
    return {
      valid: false,
      e164: '',
      masked: '',
      error: 'Enter a valid US 10-digit or E.164 phone number (e.g. +14155550199).',
    };
  }

  return {
    valid: true,
    e164: normalized,
    masked: maskPhoneNumber(normalized),
  };
}

export function mapChannelToIntegrationCategory(channel: VerificationType): IntegrationCategory {
  if (channel === 'PHONE') return 'SMS_OTP';
  if (channel === 'AGE_18' || channel === 'AGESMART_EU') return 'AGE_VERIFICATION';
  if (channel === 'IDENTITY') return 'IDENTITY';
  return 'KYC';
}

export function getVerificationProvidersStatus(
  env: Record<string, string | undefined> = process.env,
  runtimeOverride?: IntegrationRuntimeMap
): VerificationProviderStatusItem[] {
  const overview = getIntegrationsOverview(env, runtimeOverride);
  const byCat = (cat: IntegrationCategory) => overview.find((item) => item.category === cat)!;

  const sms = byCat('SMS_OTP');
  const age = byCat('AGE_VERIFICATION');
  const id = byCat('IDENTITY');
  const kyc = byCat('KYC');

  return [
    {
      channel: 'PHONE',
      integrationCategory: 'SMS_OTP',
      providerName: sms.providerName,
      enabled: sms.enabled,
      configured: sms.configured,
      status: sms.connectionStatus,
      configurationStatus: sms.configurationStatus,
      lastConnectionCheck: sms.lastConnectionCheck,
      missingEnvVars: sms.missingEnvVars,
      notes: sms.lastCheckMessage,
    },
    {
      channel: 'AGE_18',
      integrationCategory: 'AGE_VERIFICATION',
      providerName: env.AGE_VERIFIER_PROVIDER_NAME?.trim() || age.providerName,
      enabled: age.enabled,
      configured: age.configured,
      status: age.connectionStatus,
      configurationStatus: age.configurationStatus,
      lastConnectionCheck: age.lastConnectionCheck,
      missingEnvVars: age.missingEnvVars,
      officialPortalUrl: age.officialPortalUrl,
      notes: age.lastCheckMessage,
    },
    {
      channel: 'AGESMART_EU',
      integrationCategory: 'AGE_VERIFICATION',
      providerName: age.providerName,
      enabled: age.enabled,
      configured: age.configured,
      status: age.connectionStatus,
      configurationStatus: age.configurationStatus,
      lastConnectionCheck: age.lastConnectionCheck,
      missingEnvVars: age.missingEnvVars,
      officialPortalUrl: age.officialPortalUrl,
      notes: age.lastCheckMessage,
    },
    {
      channel: 'IDENTITY',
      integrationCategory: 'IDENTITY',
      providerName: id.providerName,
      enabled: id.enabled,
      configured: id.configured,
      status: id.connectionStatus,
      configurationStatus: id.configurationStatus,
      lastConnectionCheck: id.lastConnectionCheck,
      missingEnvVars: id.missingEnvVars,
      notes: id.lastCheckMessage,
    },
    {
      channel: 'KYC',
      integrationCategory: 'KYC',
      providerName: kyc.providerName,
      enabled: kyc.enabled,
      configured: kyc.configured,
      status: kyc.connectionStatus,
      configurationStatus: kyc.configurationStatus,
      lastConnectionCheck: kyc.lastConnectionCheck,
      missingEnvVars: kyc.missingEnvVars,
      notes: kyc.lastCheckMessage,
    },
  ];
}

const otpLastSentMap = new Map<string, number>();

export function checkOtpRateLimit(
  rateKey: string,
  cooldownSeconds = 60,
  nowMs = Date.now()
): { allowed: boolean; retryAfterSeconds: number } {
  const lastMs = otpLastSentMap.get(rateKey);
  if (!lastMs) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  const elapsedMs = nowMs - lastMs;
  const cooldownMs = cooldownSeconds * 1000;
  if (elapsedMs < cooldownMs) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((cooldownMs - elapsedMs) / 1000),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordOtpRequest(rateKey: string, nowMs = Date.now()): void {
  otpLastSentMap.set(rateKey, nowMs);
}

export function verifyAgeSmartWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string
): boolean {
  if (!rawBody || !signatureHeader || !secret) return false;
  const cleanHeader = signatureHeader.trim().replace(/^sha256=/i, '');
  if (!/^[a-fA-F0-9]{64}$/.test(cleanHeader)) return false;

  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const a = Buffer.from(cleanHeader, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function mapProviderStatusToRecordStatus(rawStatus: string): VerificationRecordStatus {
  const norm = rawStatus.trim().toUpperCase();
  if (norm === 'APPROVED' || norm === 'VERIFIED') return 'APPROVED';
  if (norm === 'COMPLETED' || norm === 'SUCCESS' || norm === 'PASSED') return 'COMPLETED';
  if (norm === 'REJECTED' || norm === 'DENIED') return 'REJECTED';
  if (norm === 'EXPIRED' || norm === 'TIMED_OUT') return 'EXPIRED';
  if (norm === 'FAILED' || norm === 'CANCELED' || norm === 'ERROR') return 'FAILED';
  return 'PENDING';
}

export async function requestSmsOtp(input: {
  phoneRaw: string;
  accountCode: string;
  env?: Record<string, string | undefined>;
  runtimeOverride?: IntegrationRuntimeMap;
}): Promise<{
  httpStatus: number;
  configured: boolean;
  disabled?: boolean;
  status: VerificationRecordStatus | 'DISABLED';
  providerName: string;
  providerRefId?: string;
  phoneMasked: string;
  missingEnvVars?: string[];
  retryAfterSeconds?: number;
  message: string;
}> {
  const env = input.env || process.env;
  const validation = validatePhoneNumber(input.phoneRaw);
  const providerStatus = getVerificationProvidersStatus(env, input.runtimeOverride).find(
    (p) => p.channel === 'PHONE'
  )!;

  if (!validation.valid) {
    return {
      httpStatus: 400,
      configured: providerStatus.configured,
      status: 'FAILED',
      providerName: providerStatus.providerName,
      phoneMasked: '',
      message: validation.error || 'Invalid phone number.',
    };
  }

  if (!providerStatus.enabled) {
    return {
      httpStatus: 200,
      configured: providerStatus.configured,
      disabled: true,
      status: 'DISABLED',
      providerName: providerStatus.providerName,
      phoneMasked: validation.masked,
      message: `${providerStatus.providerName} integration is DISABLED by administrator. Enable it on the Integrations page or use Demo Sandbox.`,
    };
  }

  if (!providerStatus.configured) {
    const honestStatus: VerificationRecordStatus =
      providerStatus.status === 'CONFIGURATION_REQUIRED' ? 'CONFIGURATION_REQUIRED' : 'NOT_CONFIGURED';
    return {
      httpStatus: 200,
      configured: false,
      status: honestStatus,
      providerName: providerStatus.providerName,
      phoneMasked: validation.masked,
      missingEnvVars: providerStatus.missingEnvVars,
      message: `${providerStatus.providerName} is ${honestStatus.replace(/_/g, ' ')}. Skipped live SMS dispatch without blocking; configure optional Twilio credentials or run a DEMO ONLY test in Demo Sandbox.`,
    };
  }

  const rateKey = `${input.accountCode}:${validation.e164}`;
  const limit = checkOtpRateLimit(rateKey, 60);
  if (!limit.allowed) {
    return {
      httpStatus: 429,
      configured: true,
      status: 'PENDING',
      providerName: providerStatus.providerName,
      phoneMasked: validation.masked,
      retryAfterSeconds: limit.retryAfterSeconds,
      message: `OTP rate limit active. Wait ${limit.retryAfterSeconds}s before requesting another code.`,
    };
  }

  const sid = env.TWILIO_ACCOUNT_SID!;
  const authToken = env.TWILIO_AUTH_TOKEN!;
  const serviceSid = env.TWILIO_VERIFY_SERVICE_SID!;
  const basicAuth = Buffer.from(`${sid}:${authToken}`, 'utf8').toString('base64');

  const body = new URLSearchParams({
    To: validation.e164,
    Channel: 'sms',
  });

  const resp = await fetch(`https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const data = (await resp.json().catch(() => ({}))) as { sid?: string; status?: string; message?: string };
  if (!resp.ok) {
    return {
      httpStatus: resp.status,
      configured: true,
      status: 'FAILED',
      providerName: providerStatus.providerName,
      phoneMasked: validation.masked,
      message: data.message || `SMS provider rejected OTP request (${resp.status}).`,
    };
  }

  recordOtpRequest(rateKey);
  return {
    httpStatus: 200,
    configured: true,
    status: 'PENDING',
    providerName: providerStatus.providerName,
    providerRefId: data.sid || '',
    phoneMasked: validation.masked,
    message: `Authorized OTP dispatched to ${validation.masked}.`,
  };
}

export async function confirmSmsOtp(input: {
  phoneRaw: string;
  code: string;
  env?: Record<string, string | undefined>;
  runtimeOverride?: IntegrationRuntimeMap;
}): Promise<{
  httpStatus: number;
  configured: boolean;
  disabled?: boolean;
  status: VerificationRecordStatus | 'DISABLED';
  providerRefId?: string;
  phoneMasked: string;
  missingEnvVars?: string[];
  verifiedAt?: string;
  message: string;
}> {
  const env = input.env || process.env;
  const validation = validatePhoneNumber(input.phoneRaw);
  const providerStatus = getVerificationProvidersStatus(env, input.runtimeOverride).find(
    (p) => p.channel === 'PHONE'
  )!;

  if (!validation.valid) {
    return {
      httpStatus: 400,
      configured: providerStatus.configured,
      status: 'FAILED',
      phoneMasked: '',
      message: validation.error || 'Invalid phone number.',
    };
  }

  const cleanCode = input.code.trim();
  if (!/^\d{4,10}$/.test(cleanCode)) {
    return {
      httpStatus: 400,
      configured: providerStatus.configured,
      status: 'FAILED',
      phoneMasked: validation.masked,
      message: 'OTP code must be 4 to 10 numeric digits.',
    };
  }

  if (!providerStatus.enabled) {
    return {
      httpStatus: 200,
      configured: providerStatus.configured,
      disabled: true,
      status: 'DISABLED',
      phoneMasked: validation.masked,
      message: `${providerStatus.providerName} integration is DISABLED by administrator.`,
    };
  }

  if (!providerStatus.configured) {
    const honestStatus: VerificationRecordStatus =
      providerStatus.status === 'CONFIGURATION_REQUIRED' ? 'CONFIGURATION_REQUIRED' : 'NOT_CONFIGURED';
    return {
      httpStatus: 200,
      configured: false,
      status: honestStatus,
      phoneMasked: validation.masked,
      missingEnvVars: providerStatus.missingEnvVars,
      message: `${providerStatus.providerName} is ${honestStatus.replace(/_/g, ' ')}. External OTP confirmation skipped cleanly.`,
    };
  }

  const sid = env.TWILIO_ACCOUNT_SID!;
  const authToken = env.TWILIO_AUTH_TOKEN!;
  const serviceSid = env.TWILIO_VERIFY_SERVICE_SID!;
  const basicAuth = Buffer.from(`${sid}:${authToken}`, 'utf8').toString('base64');

  const body = new URLSearchParams({
    To: validation.e164,
    Code: cleanCode,
  });

  const resp = await fetch(
    `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    }
  );

  const data = (await resp.json().catch(() => ({}))) as { sid?: string; status?: string; message?: string };
  if (!resp.ok) {
    return {
      httpStatus: resp.status,
      configured: true,
      status: 'FAILED',
      phoneMasked: validation.masked,
      message: data.message || `SMS provider verification check failed (${resp.status}).`,
    };
  }

  const verified = data.status === 'approved';
  return {
    httpStatus: 200,
    configured: true,
    status: verified ? 'COMPLETED' : 'FAILED',
    providerRefId: data.sid || '',
    phoneMasked: validation.masked,
    verifiedAt: verified ? new Date().toISOString() : undefined,
    message: verified ? 'Phone number OTP verified by authorized provider.' : 'OTP code did not match provider check.',
  };
}

export async function createAgeSmartSession(input: {
  accountCode: string;
  returnUrl?: string;
  env?: Record<string, string | undefined>;
  runtimeOverride?: IntegrationRuntimeMap;
}): Promise<{
  httpStatus: number;
  configured: boolean;
  disabled?: boolean;
  status: VerificationRecordStatus | 'DISABLED';
  officialPortalUrl: string;
  verificationUrl?: string;
  providerRefId?: string;
  missingEnvVars?: string[];
  message: string;
}> {
  const env = input.env || process.env;
  const ageSmart = getVerificationProvidersStatus(env, input.runtimeOverride).find(
    (p) => p.channel === 'AGESMART_EU'
  )!;
  const officialPortalUrl = ageSmart.officialPortalUrl || 'https://agesmart.eu';

  if (!ageSmart.enabled) {
    return {
      httpStatus: 200,
      configured: ageSmart.configured,
      disabled: true,
      status: 'DISABLED',
      officialPortalUrl,
      message: 'AgeSmart.eu integration is DISABLED by administrator.',
    };
  }

  if (!ageSmart.configured) {
    const honestStatus: VerificationRecordStatus =
      ageSmart.status === 'CONFIGURATION_REQUIRED' ? 'CONFIGURATION_REQUIRED' : 'NOT_CONFIGURED';
    return {
      httpStatus: 200,
      configured: false,
      status: honestStatus,
      officialPortalUrl,
      missingEnvVars: ageSmart.missingEnvVars,
      message: `AgeSmart.eu API is ${honestStatus.replace(/_/g, ' ')}. Use the official AgeSmart.eu portal directly or run a DEMO ONLY check in Demo Sandbox.`,
    };
  }

  const resp = await fetch(`${officialPortalUrl}/api/v1/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.AGESMART_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      referenceId: input.accountCode,
      returnUrl: isSafeProviderHttpsUrl(input.returnUrl) ? input.returnUrl : undefined,
    }),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    sessionId?: string;
    verificationUrl?: string;
    status?: string;
    message?: string;
  };

  if (!resp.ok) {
    return {
      httpStatus: resp.status,
      configured: true,
      status: 'FAILED',
      officialPortalUrl,
      message: data.message || `AgeSmart.eu API returned ${resp.status}.`,
    };
  }

  return {
    httpStatus: 200,
    configured: true,
    status: mapProviderStatusToRecordStatus(data.status || 'PENDING'),
    officialPortalUrl,
    verificationUrl: data.verificationUrl || officialPortalUrl,
    providerRefId: data.sessionId || '',
    message: 'AgeSmart.eu official verification session created.',
  };
}

export async function syncVerificationWithProvider(input: {
  verificationType: VerificationType;
  providerRefId?: string;
  env?: Record<string, string | undefined>;
  runtimeOverride?: IntegrationRuntimeMap;
}): Promise<{
  httpStatus: number;
  configured: boolean;
  disabled?: boolean;
  status: VerificationRecordStatus | 'DISABLED';
  checkedAt: string;
  missingEnvVars?: string[];
  message: string;
}> {
  const env = input.env || process.env;
  const checkedAt = new Date().toISOString();
  const provider = getVerificationProvidersStatus(env, input.runtimeOverride).find(
    (p) => p.channel === input.verificationType
  )!;

  if (!provider.enabled) {
    return {
      httpStatus: 200,
      configured: provider.configured,
      disabled: true,
      status: 'DISABLED',
      checkedAt,
      message: `${provider.providerName} integration is DISABLED by administrator; skipped sync.`,
    };
  }

  if (!provider.configured) {
    const honestStatus: VerificationRecordStatus =
      provider.status === 'CONFIGURATION_REQUIRED' ? 'CONFIGURATION_REQUIRED' : 'NOT_CONFIGURED';
    return {
      httpStatus: 200,
      configured: false,
      status: honestStatus,
      checkedAt,
      missingEnvVars: provider.missingEnvVars,
      message: `${provider.providerName} is ${honestStatus.replace(/_/g, ' ')}. External provider sync skipped without blocking.`,
    };
  }

  if (!input.providerRefId || !input.providerRefId.trim()) {
    return {
      httpStatus: 400,
      configured: true,
      status: 'PENDING',
      checkedAt,
      message: 'A provider reference ID is required to synchronize status.',
    };
  }

  const ref = encodeURIComponent(input.providerRefId.trim());

  if (input.verificationType === 'PHONE') {
    const basicAuth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`, 'utf8').toString('base64');
    const resp = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(env.TWILIO_VERIFY_SERVICE_SID!)}/Verifications/${ref}`,
      { headers: { Authorization: `Basic ${basicAuth}` } }
    );
    const data = (await resp.json().catch(() => ({}))) as { status?: string; message?: string };
    if (!resp.ok) {
      return {
        httpStatus: resp.status,
        configured: true,
        status: 'FAILED',
        checkedAt,
        message: data.message || `SMS Verify sync failed (${resp.status}).`,
      };
    }
    const mapped = mapProviderStatusToRecordStatus(data.status || 'PENDING');
    return {
      httpStatus: 200,
      configured: true,
      status: mapped,
      checkedAt,
      message: `Synchronized SMS verification status: ${mapped}.`,
    };
  }

  let baseUrl = '';
  let apiKey = '';
  if (input.verificationType === 'AGESMART_EU' || input.verificationType === 'AGE_18') {
    baseUrl = (env.AGESMART_BASE_URL || 'https://agesmart.eu').trim().replace(/\/$/, '');
    apiKey = env.AGESMART_API_KEY || env.AGE_VERIFIER_API_KEY || '';
  } else if (input.verificationType === 'IDENTITY') {
    baseUrl = (env.IDENTITY_PROVIDER_BASE_URL || '').trim().replace(/\/$/, '');
    apiKey = env.IDENTITY_PROVIDER_API_KEY || '';
  } else if (input.verificationType === 'KYC') {
    baseUrl = (env.KYC_PROVIDER_BASE_URL || '').trim().replace(/\/$/, '');
    apiKey = env.KYC_PROVIDER_API_KEY || '';
  }

  if (!isSafeProviderHttpsUrl(baseUrl) || !apiKey) {
    return {
      httpStatus: 200,
      configured: false,
      status: 'NOT_CONFIGURED',
      checkedAt,
      missingEnvVars: provider.missingEnvVars,
      message: 'Valid HTTPS provider base URL and API key not configured.',
    };
  }

  const resp = await fetch(`${baseUrl}/api/v1/verifications/${ref}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  const data = (await resp.json().catch(() => ({}))) as { status?: string; message?: string };
  if (!resp.ok) {
    return {
      httpStatus: resp.status,
      configured: true,
      status: 'FAILED',
      checkedAt,
      message: data.message || `${provider.providerName} sync failed (${resp.status}).`,
    };
  }

  const mapped = mapProviderStatusToRecordStatus(data.status || 'PENDING');
  return {
    httpStatus: 200,
    configured: true,
    status: mapped,
    checkedAt,
    message: `Synchronized ${provider.providerName} status: ${mapped}.`,
  };
}

export function runDemoVerificationSimulation(input: {
  environment: EnvironmentMode;
  verificationType: VerificationType;
  accountCode: string;
  phoneRaw?: string;
  outcome?: 'COMPLETED' | 'APPROVED' | 'PENDING' | 'FAILED' | 'EXPIRED';
}): {
  httpStatus: number;
  allowed: boolean;
  isDemoSimulated: boolean;
  demoLabel: 'DEMO ONLY';
  status: VerificationRecordStatus;
  providerName: string;
  providerRefId: string;
  phoneMasked?: string;
  ageConfirmed18Plus: boolean;
  verifiedAt?: string;
  expiresAt?: string;
  demoOtpCode?: string;
  message: string;
} {
  if (input.environment !== 'demo_sandbox') {
    return {
      httpStatus: 400,
      allowed: false,
      isDemoSimulated: false,
      demoLabel: 'DEMO ONLY',
      status: 'FAILED',
      providerName: 'SIMULATION_BLOCKED',
      providerRefId: '',
      ageConfirmed18Plus: false,
      message: 'Simulated verifications are strictly restricted to Demo Sandbox records and never permitted for production.',
    };
  }

  const nowIso = new Date().toISOString();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const status: VerificationRecordStatus = input.outcome || (input.verificationType === 'KYC' ? 'APPROVED' : 'COMPLETED');
  const isSuccess = status === 'COMPLETED' || status === 'APPROVED';
  const isAgeChannel = input.verificationType === 'AGE_18' || input.verificationType === 'AGESMART_EU';

  let phoneMasked: string | undefined;
  if (input.verificationType === 'PHONE') {
    const phoneCheck = validatePhoneNumber(input.phoneRaw || '+14155550100');
    phoneMasked = phoneCheck.valid ? phoneCheck.masked : '***-***-0100';
  }

  const providerLabelMap: Record<VerificationType, string> = {
    PHONE: 'Twilio Verify (DEMO ONLY)',
    AGE_18: 'Age Verification (DEMO ONLY)',
    AGESMART_EU: 'AgeSmart.eu (DEMO ONLY)',
    IDENTITY: 'Identity Provider (DEMO ONLY)',
    KYC: 'KYC Provider (DEMO ONLY)',
  };

  return {
    httpStatus: 200,
    allowed: true,
    isDemoSimulated: true,
    demoLabel: 'DEMO ONLY',
    status,
    providerName: providerLabelMap[input.verificationType],
    providerRefId: `DEMO-${input.verificationType}-${suffix}`,
    phoneMasked,
    ageConfirmed18Plus: isAgeChannel ? isSuccess : false,
    verifiedAt: isSuccess ? nowIso : undefined,
    expiresAt:
      status === 'EXPIRED'
        ? new Date(Date.now() - 86400000).toISOString().slice(0, 10)
        : isSuccess
        ? new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
        : undefined,
    demoOtpCode: input.verificationType === 'PHONE' ? '000000' : undefined,
    message: `DEMO ONLY: Simulated ${input.verificationType} workflow outcome (${status}) generated for ${input.accountCode}. Not a genuine verification.`,
  };
}
