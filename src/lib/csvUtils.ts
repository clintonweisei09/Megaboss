import type {
  AccountStatus,
  Advertisement,
  AdvertiserAccount,
  EnvironmentMode,
  VerificationRecord,
} from '../types/megamanager.ts';

export interface ParsedAccountRow {
  accountCode: string;
  advertiserName: string;
  businessIdentifier: string;
  email: string;
  status: AccountStatus;
  primaryState: string;
  primaryCity: string;
  targetZip: string;
  tokenBalance: number;
  mobileNumber?: string;
  notes?: string;
}

export interface CsvParseResult {
  validRows: ParsedAccountRow[];
  errors: string[];
}

export const VARIED_STARTER_TOKEN_POOL = [
  23, 48, 30, 100, 35, 64, 18, 52, 85, 20, 41, 75,
] as const;

export function getVariedStarterTokenBalance(seed?: string | number): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const idx = Math.abs(Math.floor(seed)) % VARIED_STARTER_TOKEN_POOL.length;
    return VARIED_STARTER_TOKEN_POOL[idx];
  }
  const text = String(seed ?? '');
  if (!text) {
    return VARIED_STARTER_TOKEN_POOL[0];
  }
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return VARIED_STARTER_TOKEN_POOL[hash % VARIED_STARTER_TOKEN_POOL.length];
}

const VALID_STATUSES: AccountStatus[] = [
  'ACTIVE',
  'PENDING_VERIFICATION',
  'PENDING_APPROVAL',
  'SUSPENDED',
  'DISABLED',
  'FAILED',
];

const PROHIBITED_CREDENTIAL_HEADERS = [
  'password',
  'plaintextpassword',
  'secret',
  'cookie',
  'sessioncookie',
  'refreshtoken',
];

export function parseAccountsCsv(csvText: string): CsvParseResult {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      validRows: [],
      errors: ['CSV must contain a header row and at least one data row.'],
    };
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());

  for (const h of headers) {
    if (PROHIBITED_CREDENTIAL_HEADERS.includes(h)) {
      return {
        validRows: [],
        errors: [
          `Prohibited credential column "${h}" detected. Plaintext passwords, secrets, and session cookies are strictly forbidden.`,
        ],
      };
    }
  }

  const requiredCols = [
    'accountcode',
    'advertisername',
    'businessidentifier',
    'email',
    'primarystate',
    'primarycity',
    'targetzip',
  ];

  for (const reqCol of requiredCols) {
    if (!headers.includes(reqCol)) {
      return {
        validRows: [],
        errors: [`Missing required CSV column: ${reqCol}`],
      };
    }
  }

  const idx = (name: string) => headers.indexOf(name);
  const tokenColIdx = idx('tokenbalance') >= 0 ? idx('tokenbalance') : idx('tokens');
  const mobileColIdx =
    idx('mobilenumber') >= 0 ? idx('mobilenumber') : idx('mobile') >= 0 ? idx('mobile') : idx('phone');
  const validRows: ParsedAccountRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const accountCode = cols[idx('accountcode')] || '';
    const advertiserName = cols[idx('advertisername')] || '';
    const businessIdentifier = cols[idx('businessidentifier')] || '';
    const email = cols[idx('email')] || '';
    const primaryState = (cols[idx('primarystate')] || '').toUpperCase();
    const primaryCity = cols[idx('primarycity')] || '';
    const targetZip = cols[idx('targetzip')] || '';
    const statusRaw = idx('status') >= 0 ? (cols[idx('status')] || 'PENDING_VERIFICATION').toUpperCase() : 'PENDING_VERIFICATION';
    const notes = idx('notes') >= 0 ? cols[idx('notes')] : '';
    const rawTokenStr = tokenColIdx >= 0 ? (cols[tokenColIdx] || '').trim() : '';
    const rawMobile = mobileColIdx >= 0 ? (cols[mobileColIdx] || '').trim() : '';

    if (!/^[a-zA-Z0-9_-]{3,40}$/.test(accountCode)) {
      errors.push(`Row ${i + 1}: Invalid accountCode "${accountCode}".`);
      continue;
    }
    if (advertiserName.length < 2 || businessIdentifier.length < 2) {
      errors.push(`Row ${i + 1}: advertiserName and businessIdentifier must be at least 2 characters.`);
      continue;
    }
    if (!email.includes('@') || email.length < 5) {
      errors.push(`Row ${i + 1}: Invalid email "${email}".`);
      continue;
    }
    if (!/^[A-Z]{2}$/.test(primaryState) || primaryCity.length < 2) {
      errors.push(`Row ${i + 1}: primaryState must be 2 letters and primaryCity at least 2 characters.`);
      continue;
    }
    if (!/^\d{5}(-\d{4})?$/.test(targetZip)) {
      errors.push(`Row ${i + 1}: Invalid US ZIP code "${targetZip}".`);
      continue;
    }

    let tokenBalance = getVariedStarterTokenBalance(`${accountCode}:${i}`);
    if (rawTokenStr !== '') {
      const parsedTokens = Number(rawTokenStr);
      if (!Number.isFinite(parsedTokens) || parsedTokens < 0 || parsedTokens > 1000000) {
        errors.push(`Row ${i + 1}: Invalid tokenBalance "${rawTokenStr}".`);
        continue;
      }
      tokenBalance = Math.round(parsedTokens);
    }

    if (rawMobile !== '' && !/^[+0-9()\-\s]{7,24}$/.test(rawMobile)) {
      errors.push(`Row ${i + 1}: Invalid mobileNumber "${rawMobile}".`);
      continue;
    }

    const status: AccountStatus = VALID_STATUSES.includes(statusRaw as AccountStatus)
      ? (statusRaw as AccountStatus)
      : 'PENDING_VERIFICATION';

    validRows.push({
      accountCode,
      advertiserName,
      businessIdentifier,
      email,
      status,
      primaryState,
      primaryCity,
      targetZip,
      tokenBalance,
      ...(rawMobile ? { mobileNumber: rawMobile } : {}),
      notes,
    });
  }

  return { validRows, errors };
}

export function exportAccountsToCsv(accounts: AdvertiserAccount[]): string {
  const headers = [
    'accountCode',
    'advertiserName',
    'businessIdentifier',
    'email',
    'mobileNumber',
    'status',
    'verificationStatus',
    'availabilityStatus',
    'primaryState',
    'primaryCity',
    'targetZip',
    'tokenBalance',
    'environment',
  ];

  const escape = (val: string) => `"${String(val ?? '').replace(/"/g, '""')}"`;

  const rows = accounts.map((a) =>
    [
      a.accountCode,
      a.advertiserName,
      a.businessIdentifier,
      a.email,
      a.mobileNumber || '',
      a.status,
      a.verificationStatus,
      a.availabilityStatus,
      a.primaryState,
      a.primaryCity,
      a.targetZip,
      String(a.tokenBalance ?? getVariedStarterTokenBalance(a.accountCode)),
      a.environment,
    ]
      .map(escape)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function exportVerificationsToCsv(records: VerificationRecord[]): string {
  const headers = [
    'id',
    'accountCode',
    'verificationType',
    'providerName',
    'providerRefId',
    'phoneMasked',
    'ageConfirmed18Plus',
    'verificationOrigin',
    'status',
    'verifiedAt',
    'expiresAt',
    'lastCheckedAt',
    'reviewerEmail',
    'environment',
  ];

  const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;

  const rows = records.map((r) =>
    [
      r.id,
      r.accountCode,
      r.verificationType,
      r.providerName,
      r.providerRefId || '',
      r.phoneMasked || '',
      r.ageConfirmed18Plus ? 'true' : 'false',
      r.isDemoSimulated ? 'DEMO ONLY (Simulated)' : 'Live / Manual Record',
      r.status,
      r.verifiedAt || '',
      r.expiresAt || '',
      r.lastCheckedAt || '',
      r.reviewerEmail || '',
      r.environment,
    ]
      .map(escape)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function hasCompletedAgeVerification(
  accountId: string,
  verificationRecords: VerificationRecord[],
  nowMs = Date.now(),
  targetEnvironment: EnvironmentMode = 'production'
): boolean {
  return verificationRecords.some((rec) => {
    if (rec.accountId !== accountId) return false;
    if (rec.verificationType !== 'AGE_18' && rec.verificationType !== 'AGESMART_EU') return false;
    if (rec.status !== 'COMPLETED' && rec.status !== 'APPROVED') return false;
    if (!rec.ageConfirmed18Plus) return false;
    // Never represent a simulated or demo_sandbox verification as genuine production verification
    if (targetEnvironment === 'production' && (rec.isDemoSimulated || rec.environment === 'demo_sandbox')) {
      return false;
    }
    if (rec.expiresAt) {
      const expMs = Date.parse(rec.expiresAt);
      if (!Number.isNaN(expMs) && expMs <= nowMs) return false;
    }
    return true;
  });
}

export const SAMPLE_ACCOUNTS_CSV = [
  'accountCode,advertiserName,businessIdentifier,email,status,primaryState,primaryCity,targetZip,tokenBalance,notes',
  'MP-PROD-201,Aria Vance Studio,BIZ-NY-9021,aria.studio.ops@example.com,PENDING_VERIFICATION,NY,New York City,10019,48,Authorized adult advertiser onboarding',
  'MP-PROD-202,Sienna Luxe Agency,BIZ-FL-4410,sienna.ops@example.com,PENDING_APPROVAL,FL,Miami,33131,100,Awaiting compliance review',
].join('\n');

export function filterByEnvironment<T extends { environment: EnvironmentMode }>(
  items: T[],
  envFilter: 'all' | EnvironmentMode
): T[] {
  if (envFilter === 'all') return items;
  return items.filter((item) => item.environment === envFilter);
}

export function buildStarterWomenSeekMenAd(input: {
  accountId: string;
  accountCode: string;
  advertiserName: string;
  primaryCity: string;
  primaryState: string;
  targetZip: string;
  environment: EnvironmentMode;
}): Omit<Advertisement, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> {
  const cleanCity = input.primaryCity.trim() || 'New York City';
  const cleanState = input.primaryState.trim().toUpperCase() || 'NY';
  const cleanZip = input.targetZip.trim() || '10001';
  const cleanCode = input.accountCode.trim();
  const cleanName = input.advertiserName.trim();

  return {
    title: `Women Seek Men — ${cleanCity}, ${cleanState}`.slice(0, 140),
    category: 'WOMEN SEEK MEN',
    description:
      `Starter Women Seek Men advertisement automatically posted after creating account ${cleanCode} (${cleanName}) in ${cleanCity}, ${cleanState} ${cleanZip}. Manually edit headline, copy, and media anytime before final publishing confirmation.`.slice(
        0,
        2000
      ),
    accountId: input.accountId,
    accountCode: cleanCode,
    targetState: cleanState,
    targetCity: cleanCity,
    targetZip: cleanZip,
    imageUrls: [],
    status: 'MANUAL_PUBLISH_REQUIRED',
    publishMode: 'MANUAL_HANDOFF',
    confirmationRef: '',
    environment: input.environment,
  };
}
