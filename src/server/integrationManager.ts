import type {
  IntegrationCategory,
  IntegrationConfigurationStatus,
  IntegrationConnectionStatus,
  IntegrationOverviewItem,
} from '../types/megamanager.ts';

export interface IntegrationRuntimeEntry {
  enabled: boolean;
  lastConnectionCheck: string | null;
  lastConnectionStatus: IntegrationConnectionStatus | null;
  lastCheckMessage: string | null;
}

export type IntegrationRuntimeMap = Record<IntegrationCategory, IntegrationRuntimeEntry>;

export function createDefaultIntegrationRuntime(): IntegrationRuntimeMap {
  return {
    SMS_OTP: {
      enabled: true,
      lastConnectionCheck: null,
      lastConnectionStatus: null,
      lastCheckMessage: null,
    },
    AGE_VERIFICATION: {
      enabled: true,
      lastConnectionCheck: null,
      lastConnectionStatus: null,
      lastCheckMessage: null,
    },
    IDENTITY: {
      enabled: true,
      lastConnectionCheck: null,
      lastConnectionStatus: null,
      lastCheckMessage: null,
    },
    KYC: {
      enabled: true,
      lastConnectionCheck: null,
      lastConnectionStatus: null,
      lastCheckMessage: null,
    },
  };
}

const runtimeState: IntegrationRuntimeMap = createDefaultIntegrationRuntime();

export const INTEGRATION_CATEGORIES: IntegrationCategory[] = [
  'SMS_OTP',
  'AGE_VERIFICATION',
  'IDENTITY',
  'KYC',
];

export function isValidIntegrationCategory(val: string): val is IntegrationCategory {
  return INTEGRATION_CATEGORIES.includes(val as IntegrationCategory);
}

export function isSafeProviderHttpsUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

interface ConfigInspection {
  title: string;
  providerName: string;
  configurationStatus: IntegrationConfigurationStatus;
  configured: boolean;
  missingEnvVars: string[];
  optionalEnvVars: string[];
  instructions: string[];
  officialPortalUrl?: string;
}

export function inspectIntegrationConfig(
  category: IntegrationCategory,
  env: Record<string, string | undefined> = process.env
): ConfigInspection {
  if (category === 'SMS_OTP') {
    const optionalEnvVars = [
      'SMS_PROVIDER_NAME',
      'TWILIO_ACCOUNT_SID',
      'TWILIO_AUTH_TOKEN',
      'TWILIO_VERIFY_SERVICE_SID',
    ];
    const missingEnvVars: string[] = [];
    if (!env.TWILIO_ACCOUNT_SID?.trim()) missingEnvVars.push('TWILIO_ACCOUNT_SID');
    if (!env.TWILIO_AUTH_TOKEN?.trim()) missingEnvVars.push('TWILIO_AUTH_TOKEN');
    if (!env.TWILIO_VERIFY_SERVICE_SID?.trim()) missingEnvVars.push('TWILIO_VERIFY_SERVICE_SID');

    const presentCount = 3 - missingEnvVars.length;
    const configurationStatus: IntegrationConfigurationStatus =
      presentCount === 3 ? 'CONFIGURED' : presentCount === 0 ? 'NOT_CONFIGURED' : 'PARTIAL';

    return {
      title: 'SMS and OTP Verification — Twilio',
      providerName: env.SMS_PROVIDER_NAME?.trim() || 'Twilio Verify',
      configurationStatus,
      configured: configurationStatus === 'CONFIGURED',
      missingEnvVars,
      optionalEnvVars,
      instructions: [
        'Optional during development: leave empty to run MegaManager without paid Twilio credentials.',
        'For live SMS OTP delivery, configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID in server environment secrets.',
        'Optionally set SMS_PROVIDER_NAME (defaults to "Twilio Verify"). Never expose these secrets in VITE_ variables.',
      ],
    };
  }

  if (category === 'AGE_VERIFICATION') {
    const optionalEnvVars = ['AGESMART_API_KEY', 'AGESMART_BASE_URL', 'AGESMART_WEBHOOK_SECRET'];
    const rawBaseUrl = env.AGESMART_BASE_URL?.trim();
    const effectiveUrl = rawBaseUrl || 'https://agesmart.eu';
    const urlValid = isSafeProviderHttpsUrl(effectiveUrl);

    const missingEnvVars: string[] = [];
    if (!env.AGESMART_API_KEY?.trim()) missingEnvVars.push('AGESMART_API_KEY');
    if (!env.AGESMART_WEBHOOK_SECRET?.trim()) missingEnvVars.push('AGESMART_WEBHOOK_SECRET');
    if (rawBaseUrl && !urlValid) missingEnvVars.push('AGESMART_BASE_URL (valid https:// URL)');

    const anySecretSet = Boolean(env.AGESMART_API_KEY?.trim() || env.AGESMART_WEBHOOK_SECRET?.trim());
    const configurationStatus: IntegrationConfigurationStatus =
      missingEnvVars.length === 0 ? 'CONFIGURED' : anySecretSet || (rawBaseUrl && !urlValid) ? 'PARTIAL' : 'NOT_CONFIGURED';

    return {
      title: 'Age Verification — AgeSmart',
      providerName: 'AgeSmart.eu',
      configurationStatus,
      configured: configurationStatus === 'CONFIGURED',
      missingEnvVars,
      optionalEnvVars,
      officialPortalUrl: urlValid ? effectiveUrl.replace(/\/$/, '') : 'https://agesmart.eu',
      instructions: [
        'Optional during development: official AgeSmart.eu portal links and Demo Sandbox workflows work without API secrets.',
        'For live API sessions and HMAC webhook verification, set AGESMART_API_KEY and AGESMART_WEBHOOK_SECRET in server secrets.',
        'AGESMART_BASE_URL defaults to https://agesmart.eu and must use HTTPS when overridden.',
      ],
    };
  }

  if (category === 'IDENTITY') {
    const optionalEnvVars = [
      'IDENTITY_PROVIDER_NAME',
      'IDENTITY_PROVIDER_API_KEY',
      'IDENTITY_PROVIDER_BASE_URL',
    ];
    const missingEnvVars: string[] = [];
    if (!env.IDENTITY_PROVIDER_API_KEY?.trim()) missingEnvVars.push('IDENTITY_PROVIDER_API_KEY');
    if (!isSafeProviderHttpsUrl(env.IDENTITY_PROVIDER_BASE_URL)) {
      missingEnvVars.push('IDENTITY_PROVIDER_BASE_URL');
    }

    const anySet = Boolean(
      env.IDENTITY_PROVIDER_API_KEY?.trim() || env.IDENTITY_PROVIDER_BASE_URL?.trim()
    );
    const configurationStatus: IntegrationConfigurationStatus =
      missingEnvVars.length === 0 ? 'CONFIGURED' : anySet ? 'PARTIAL' : 'NOT_CONFIGURED';

    return {
      title: 'Identity Verification — Selected Identity Provider',
      providerName: env.IDENTITY_PROVIDER_NAME?.trim() || 'Selected Identity Provider',
      configurationStatus,
      configured: configurationStatus === 'CONFIGURED',
      missingEnvVars,
      optionalEnvVars,
      instructions: [
        'Optional during development: store provider reference IDs manually or test flows in Demo Sandbox.',
        'For automated provider sync, configure IDENTITY_PROVIDER_NAME, IDENTITY_PROVIDER_API_KEY, and an HTTPS IDENTITY_PROVIDER_BASE_URL.',
        'MegaManager stores provider reference IDs only—never raw identity documents.',
      ],
    };
  }

  const optionalEnvVars = ['KYC_PROVIDER_NAME', 'KYC_PROVIDER_API_KEY', 'KYC_PROVIDER_BASE_URL'];
  const missingEnvVars: string[] = [];
  if (!env.KYC_PROVIDER_API_KEY?.trim()) missingEnvVars.push('KYC_PROVIDER_API_KEY');
  if (!isSafeProviderHttpsUrl(env.KYC_PROVIDER_BASE_URL)) {
    missingEnvVars.push('KYC_PROVIDER_BASE_URL');
  }

  const anySet = Boolean(env.KYC_PROVIDER_API_KEY?.trim() || env.KYC_PROVIDER_BASE_URL?.trim());
  const configurationStatus: IntegrationConfigurationStatus =
    missingEnvVars.length === 0 ? 'CONFIGURED' : anySet ? 'PARTIAL' : 'NOT_CONFIGURED';

  return {
    title: 'KYC Verification — Selected KYC Provider',
    providerName: env.KYC_PROVIDER_NAME?.trim() || 'Selected KYC Provider',
    configurationStatus,
    configured: configurationStatus === 'CONFIGURED',
    missingEnvVars,
    optionalEnvVars,
    instructions: [
      'Optional during development: administrator manual KYC review and Demo Sandbox testing remain available without API keys.',
      'For automated KYC synchronization, configure KYC_PROVIDER_NAME, KYC_PROVIDER_API_KEY, and an HTTPS KYC_PROVIDER_BASE_URL.',
      'All manual and automated KYC decisions write immutable audit trail records.',
    ],
  };
}

export function resolveIntegrationOverviewItem(
  category: IntegrationCategory,
  env: Record<string, string | undefined> = process.env,
  state: IntegrationRuntimeMap = runtimeState
): IntegrationOverviewItem {
  const inspected = inspectIntegrationConfig(category, env);
  const rt = state[category];

  let connectionStatus: IntegrationConnectionStatus;
  let defaultMessage: string;

  if (!rt.enabled) {
    connectionStatus = 'DISABLED';
    defaultMessage = `${inspected.providerName} integration is disabled by administrator.`;
  } else if (inspected.configurationStatus === 'NOT_CONFIGURED') {
    connectionStatus = 'NOT_CONFIGURED';
    defaultMessage = 'Skipped external initialization — optional server credentials not configured.';
  } else if (inspected.configurationStatus === 'PARTIAL') {
    connectionStatus = 'CONFIGURATION_REQUIRED';
    defaultMessage = `Partial configuration detected. Missing: ${inspected.missingEnvVars.join(', ')}.`;
  } else if (rt.lastConnectionStatus === 'CONNECTION_FAILED') {
    connectionStatus = 'CONNECTION_FAILED';
    defaultMessage = rt.lastCheckMessage || 'Last connection check failed.';
  } else {
    connectionStatus = 'CONNECTED';
    defaultMessage = rt.lastCheckMessage || 'Server credentials detected and integration is ready.';
  }

  return {
    category,
    title: inspected.title,
    providerName: inspected.providerName,
    enabled: rt.enabled,
    configured: inspected.configured,
    connectionStatus,
    configurationStatus: inspected.configurationStatus,
    lastConnectionCheck: rt.lastConnectionCheck,
    lastCheckMessage: rt.lastCheckMessage || defaultMessage,
    missingEnvVars: inspected.missingEnvVars,
    optionalEnvVars: inspected.optionalEnvVars,
    instructions: inspected.instructions,
    officialPortalUrl: inspected.officialPortalUrl,
  };
}

export function getIntegrationsOverview(
  env: Record<string, string | undefined> = process.env,
  state: IntegrationRuntimeMap = runtimeState
): IntegrationOverviewItem[] {
  return INTEGRATION_CATEGORIES.map((category) => resolveIntegrationOverviewItem(category, env, state));
}

export function isIntegrationsTabEnabled(
  env: Record<string, string | undefined> = process.env,
  state: IntegrationRuntimeMap = runtimeState
): boolean {
  const flag = env.ENABLE_INTEGRATIONS_TAB?.trim().toLowerCase();
  if (flag === 'false') return false;
  if (flag === 'true') return true;
  return getIntegrationsOverview(env, state).some((item) => item.enabled && item.configured);
}

export function isIntegrationEnabled(
  category: IntegrationCategory,
  state: IntegrationRuntimeMap = runtimeState
): boolean {
  return state[category].enabled;
}

export function setIntegrationEnabled(
  category: IntegrationCategory,
  enabled: boolean,
  env: Record<string, string | undefined> = process.env,
  state: IntegrationRuntimeMap = runtimeState
): IntegrationOverviewItem {
  state[category].enabled = enabled;
  state[category].lastCheckMessage = enabled
    ? null
    : 'Integration disabled by administrator.';
  return resolveIntegrationOverviewItem(category, env, state);
}

export async function checkIntegrationConnection(
  category: IntegrationCategory,
  env: Record<string, string | undefined> = process.env,
  state: IntegrationRuntimeMap = runtimeState
): Promise<IntegrationOverviewItem> {
  const checkedAt = new Date().toISOString();
  state[category].lastConnectionCheck = checkedAt;

  const inspected = inspectIntegrationConfig(category, env);
  if (!state[category].enabled) {
    state[category].lastConnectionStatus = 'DISABLED';
    state[category].lastCheckMessage = 'Integration is disabled by administrator; external check skipped.';
    return resolveIntegrationOverviewItem(category, env, state);
  }

  if (inspected.configurationStatus === 'NOT_CONFIGURED') {
    state[category].lastConnectionStatus = 'NOT_CONFIGURED';
    state[category].lastCheckMessage =
      'NOT CONFIGURED: No external API credentials provided. External initialization skipped without blocking.';
    return resolveIntegrationOverviewItem(category, env, state);
  }

  if (inspected.configurationStatus === 'PARTIAL') {
    state[category].lastConnectionStatus = 'CONFIGURATION_REQUIRED';
    state[category].lastCheckMessage = `CONFIGURATION REQUIRED: Missing ${inspected.missingEnvVars.join(', ')}.`;
    return resolveIntegrationOverviewItem(category, env, state);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    let ok = false;
    let statusCode = 0;

    if (category === 'SMS_OTP') {
      const sid = env.TWILIO_ACCOUNT_SID!.trim();
      const token = env.TWILIO_AUTH_TOKEN!.trim();
      const serviceSid = env.TWILIO_VERIFY_SERVICE_SID!.trim();
      const basic = Buffer.from(`${sid}:${token}`, 'utf8').toString('base64');
      const resp = await fetch(`https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}`, {
        method: 'GET',
        headers: { Authorization: `Basic ${basic}` },
        signal: controller.signal,
      });
      ok = resp.ok;
      statusCode = resp.status;
    } else {
      const baseUrl =
        category === 'AGE_VERIFICATION'
          ? (env.AGESMART_BASE_URL || 'https://agesmart.eu').trim().replace(/\/$/, '')
          : category === 'IDENTITY'
          ? env.IDENTITY_PROVIDER_BASE_URL!.trim().replace(/\/$/, '')
          : env.KYC_PROVIDER_BASE_URL!.trim().replace(/\/$/, '');
      const apiKey =
        category === 'AGE_VERIFICATION'
          ? env.AGESMART_API_KEY!.trim()
          : category === 'IDENTITY'
          ? env.IDENTITY_PROVIDER_API_KEY!.trim()
          : env.KYC_PROVIDER_API_KEY!.trim();

      const resp = await fetch(`${baseUrl}/api/v1/health`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      });
      ok = resp.ok;
      statusCode = resp.status;
    }

    if (ok) {
      state[category].lastConnectionStatus = 'CONNECTED';
      state[category].lastCheckMessage = `${inspected.providerName} responded successfully (HTTP ${statusCode}).`;
    } else {
      state[category].lastConnectionStatus = 'CONNECTION_FAILED';
      state[category].lastCheckMessage = `${inspected.providerName} connection check returned HTTP ${statusCode}.`;
    }
  } catch (err) {
    state[category].lastConnectionStatus = 'CONNECTION_FAILED';
    state[category].lastCheckMessage =
      err instanceof Error ? `Connection error: ${err.message}` : 'Unable to reach external provider endpoint.';
  } finally {
    clearTimeout(timer);
  }

  return resolveIntegrationOverviewItem(category, env, state);
}
