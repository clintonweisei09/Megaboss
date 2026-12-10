import { US_STATES } from '../data/usLocations.ts';
import type {
  AccountStatus,
  Advertisement,
  AdvertiserAccount,
  AvailabilityStatus,
  EnvironmentMode,
  VerificationRecord,
  VerificationStatus,
} from '../types/megamanager.ts';

export interface ParsedAccountRow {
  accountCode: string;
  advertiserName: string;
  businessIdentifier: string;
  email: string;
  status: AccountStatus;
  verificationStatus?: VerificationStatus;
  availabilityStatus?: AvailabilityStatus;
  primaryState: string;
  primaryCity: string;
  targetZip: string;
  environment?: EnvironmentMode;
  tokenBalance: number;
  age?: number;
  mobileNumber?: string;
  notes?: string;
  autoFilledFields?: string[];
}

export interface CsvParseOptions {
  fillMissingDefaults?: boolean;
  defaultEnvironment?: EnvironmentMode;
  maxRows?: number;
  emailColumnIndex?: number;
  allowGeneratedEmail?: boolean;
}

export interface CsvParseResult {
  validRows: ParsedAccountRow[];
  errors: string[];
  warnings?: string[];
  detectedDelimiter?: string;
  detectedColumns?: string[];
  detectedRawHeaders?: string[];
  totalDataRows?: number;
  missingEmailColumn?: boolean;
}

export type CsvImportTargetEnv = 'both' | EnvironmentMode;

export const MAX_CSV_FILE_BYTES = 20 * 1024 * 1024; // 20 MB CSV/TSV/TXT upload limit
export const MAX_CSV_IMPORT_ROWS = 1000;

export function getTargetEnvironments(
  targetMode: CsvImportTargetEnv,
  rowEnvironment?: EnvironmentMode
): EnvironmentMode[] {
  if (targetMode === 'both') {
    return ['production', 'demo_sandbox'];
  }
  return [rowEnvironment || targetMode];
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

const VALID_VERIFICATION_STATUSES: VerificationStatus[] = [
  'VERIFIED_MANUAL',
  'PENDING_CONFIRMATION',
  'UNVERIFIED',
  'REJECTED',
];

const VALID_AVAILABILITY_STATUSES: AvailabilityStatus[] = [
  'AVAILABLE',
  'PAUSED',
  'RESTRICTED',
];

const PROHIBITED_CREDENTIAL_HEADERS = new Set([
  'password',
  'passwd',
  'pwd',
  'plaintextpassword',
  'userpassword',
  'accountpassword',
  'secret',
  'apisecret',
  'clientsecret',
  'cookie',
  'cookies',
  'sessioncookie',
  'sessionid',
  'refreshtoken',
  'accesstoken',
  'privatekey',
]);

type CanonicalField =
  | 'accountCode'
  | 'advertiserName'
  | 'businessIdentifier'
  | 'email'
  | 'status'
  | 'verificationStatus'
  | 'availabilityStatus'
  | 'primaryState'
  | 'primaryCity'
  | 'targetZip'
  | 'environment'
  | 'tokenBalance'
  | 'age'
  | 'mobileNumber'
  | 'notes';

const HEADER_ALIASES: Record<CanonicalField, string[]> = {
  accountCode: [
    'accountcode',
    'accountid',
    'uniqueaccountid',
    'code',
    'id',
    'accountnumber',
    'acctid',
    'acctcode',
    'profileid',
    'handle',
    'userid',
    'memberid',
  ],
  advertiserName: [
    'advertisername',
    'advertiser',
    'name',
    'fullname',
    'displayname',
    'profilename',
    'accountname',
    'title',
    'firstname',
    'contactname',
    'clientname',
    'customername',
    'studio',
    'studioname',
    'label',
    'alias',
    'nickname',
  ],
  businessIdentifier: [
    'businessidentifier',
    'businessid',
    'bizid',
    'business',
    'company',
    'companyid',
    'companyname',
    'agency',
    'agencyid',
    'ein',
    'registrationid',
    'organization',
    'org',
    'brand',
  ],
  email: [
    'email',
    'emails',
    'emailaddress',
    'emailaddr',
    'associatedemail',
    'contactemail',
    'mail',
    'mailaddress',
    'gmail',
    'gmailaddress',
    'accountemail',
    'useremail',
    'workemail',
    'businessemail',
    'primaryemail',
    'personalemail',
    'loginemail',
    'owneremail',
    'advertiseremail',
    'clientemail',
    'customeremail',
    'recoveryemail',
    'verifiedemail',
    'profileemail',
    'emailid',
    'email1',
    'email1value',
    'email2',
    'eaddress',
    'googleaccount',
    'googleemail',
    'correo',
    'correoelectronico',
    'courriel',
  ],
  status: ['status', 'accountstatus', 'stateofaccount', 'activestatus'],
  verificationStatus: ['verificationstatus', 'verification', 'verifiedstatus', 'verified', 'kycstatus'],
  availabilityStatus: ['availabilitystatus', 'availability', 'activeavailability'],
  primaryState: ['primarystate', 'state', 'statecode', 'usstate', 'targetstate', 'region', 'province', 'st'],
  primaryCity: ['primarycity', 'city', 'targetcity', 'market', 'metro', 'location', 'town', 'area'],
  targetZip: ['targetzip', 'zip', 'zipcode', 'postalcode', 'postal', 'primaryzip', 'postcode'],
  environment: ['environment', 'env', 'mode', 'workspace'],
  tokenBalance: ['tokenbalance', 'tokens', 'balance', 'credits', 'initialtokens', 'profiletokens', 'bumps'],
  age: ['age', 'advertiserage', 'years'],
  mobileNumber: [
    'mobilenumber',
    'mobile',
    'phone',
    'phonenumber',
    'phone1',
    'phone1value',
    'telephone',
    'tel',
    'cell',
    'cellphone',
    'contactnumber',
    'whatsapp',
    'smsnumber',
  ],
  notes: ['notes', 'note', 'comments', 'comment', 'description', 'memo', 'remarks', 'bio', 'details'],
};

const EMAIL_STRICT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_INLINE_REGEX = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

function extractEmailFromCell(raw: string): string {
  const cleaned = raw.replace(/^\uFEFF/, '').replace(/\u0000/g, '').trim();
  if (!cleaned) return '';
  const withoutMailto = cleaned.replace(/^mailto:/i, '').trim();
  if (EMAIL_STRICT_REGEX.test(withoutMailto)) {
    return withoutMailto;
  }
  // Support contact format like "Aria Vance <aria@example.com>" or quoted/punctuated cells
  const angleMatch = withoutMailto.match(/<\s*([^\s<>@]+@[^\s<>@]+\.[^\s<>@]{2,})\s*>/);
  if (angleMatch && EMAIL_STRICT_REGEX.test(angleMatch[1])) {
    return angleMatch[1];
  }
  const stripped = withoutMailto.replace(/^["'()\[\],;\s]+|["'()\[\],;\s]+$/g, '');
  if (EMAIL_STRICT_REGEX.test(stripped)) {
    return stripped;
  }
  const inlineMatch = stripped.match(EMAIL_INLINE_REGEX);
  if (inlineMatch && stripped.length <= 200) {
    return inlineMatch[1];
  }
  return '';
}

function derivePlaceholderEmail(seed: string, rowNum: number): string {
  const slug = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 32);
  const local = slug.length >= 2 ? `${slug}.${rowNum}` : `account.${rowNum}`;
  return `${local}@placeholder.megamanager.local`;
}

const STATE_NAME_TO_CODE = new Map<string, string>(
  US_STATES.flatMap((s) => [
    [s.code.toLowerCase(), s.code],
    [s.name.toLowerCase().replace(/[^a-z]/g, ''), s.code],
  ])
);
STATE_NAME_TO_CODE.set('dc', 'DC');
STATE_NAME_TO_CODE.set('districtofcolumbia', 'DC');
STATE_NAME_TO_CODE.set('washingtondc', 'DC');

function normalizeHeaderKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function countDelimitersInLine(line: string): Record<string, number> {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0, '|': 0 };
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch in counts) {
      counts[ch] += 1;
    }
  }
  return counts;
}

function detectDelimiter(csvText: string): string {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 10);
  const firstLine = lines[0] || '';
  let counts = countDelimitersInLine(firstLine);
  const firstTotal = counts[','] + counts[';'] + counts['\t'] + counts['|'];

  if (firstTotal === 0 && lines.length > 1) {
    for (let i = 1; i < lines.length; i += 1) {
      const next = countDelimitersInLine(lines[i]);
      counts[','] += next[','];
      counts[';'] += next[';'];
      counts['\t'] += next['\t'];
      counts['|'] += next['|'];
    }
  }

  if (counts['\t'] > counts[','] && counts['\t'] >= counts[';'] && counts['\t'] >= counts['|']) return '\t';
  if (counts[';'] > counts[','] && counts[';'] >= counts['|']) return ';';
  if (counts['|'] > counts[',']) return '|';
  return ',';
}

export function parseCsvMatrix(rawText: string): { rows: string[][]; delimiter: string } {
  let cleaned = rawText.replace(/^\uFEFF/, '').replace(/\u0000/g, '');
  let forcedDelimiter: string | null = null;

  // Support Microsoft Excel's explicit separator directive line (e.g. "sep=;" or "sep=,")
  const sepMatch = cleaned.match(/^sep=(,|;|\||\t|\\t)[ \t]*(?:\r?\n|$)/i);
  if (sepMatch) {
    forcedDelimiter = sepMatch[1].toLowerCase() === '\\t' ? '\t' : sepMatch[1];
    cleaned = cleaned.slice(sepMatch[0].length);
  }

  const delimiter = forcedDelimiter || detectDelimiter(cleaned);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
    } else if (ch === '"' && currentCell.trim() === '') {
      inQuotes = true;
      currentCell = '';
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return { rows, delimiter };
}

function resolveUsStateCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z]{2}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const normalized = trimmed.toLowerCase().replace(/[^a-z]/g, '');
  return STATE_NAME_TO_CODE.get(normalized) || '';
}

function inferStateFromCity(city: string): string {
  const target = city.trim().toLowerCase();
  if (!target) return '';
  for (const state of US_STATES) {
    if (state.cities.some((c) => c.name.toLowerCase() === target)) {
      return state.code;
    }
  }
  return '';
}

function getDefaultCityAndZip(stateCode: string, cityInput?: string): { city: string; zip: string } {
  const state = US_STATES.find((s) => s.code === stateCode);
  if (!state || state.cities.length === 0) {
    return { city: cityInput?.trim() || 'New York City', zip: '10019' };
  }
  if (cityInput && cityInput.trim()) {
    const matched = state.cities.find((c) => c.name.toLowerCase() === cityInput.trim().toLowerCase());
    if (matched) {
      return { city: matched.name, zip: matched.zipCodes[0] || '10001' };
    }
    return { city: cityInput.trim(), zip: state.cities[0].zipCodes[0] || '10001' };
  }
  return {
    city: state.cities[0].name,
    zip: state.cities[0].zipCodes[0] || '10001',
  };
}

function normalizeZip(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}$/.test(trimmed)) {
    return `0${trimmed}`;
  }
  return trimmed;
}

function deriveNameFromEmail(email: string, rowNum: number): string {
  const local = (email.split('@')[0] || '').replace(/[._-]+/g, ' ').trim();
  if (local.length >= 2) {
    return local
      .split(/\s+/)
      .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
      .join(' ')
      .slice(0, 120);
  }
  return `Advertiser ${rowNum}`;
}

function deriveAccountCode(email: string, rowNum: number): string {
  const rawPrefix = (email.split('@')[0] || 'ACCT').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
  const suffix = String(rowNum).padStart(3, '0');
  const code = `MP-${rawPrefix || 'IMP'}-${suffix}`;
  return code.slice(0, 40);
}

export function parseAccountsCsv(csvText: string, options: CsvParseOptions = {}): CsvParseResult {
  const fillMissingDefaults = options.fillMissingDefaults ?? true;
  const maxRows = options.maxRows ?? MAX_CSV_IMPORT_ROWS;

  if (!csvText || !csvText.trim()) {
    return {
      validRows: [],
      errors: ['CSV input is empty. Upload a .csv file or paste rows with a header line.'],
      warnings: [],
    };
  }

  // Catch binary Excel files (.xlsx / .xls) accidentally uploaded with a .csv extension
  if (csvText.startsWith('PK\u0003\u0004') || csvText.startsWith('\u00d0\u00cf\u0011\u00e0')) {
    return {
      validRows: [],
      errors: [
        'This file appears to be a binary Excel workbook (.xlsx/.xls) rather than plain CSV text. In Excel or Google Sheets, choose File → Export / Save As → CSV (UTF-8) and upload that .csv file.',
      ],
      warnings: [],
    };
  }

  const { rows, delimiter } = parseCsvMatrix(csvText);

  if (rows.length === 0) {
    return {
      validRows: [],
      errors: ['CSV input is empty. Upload a .csv file or paste rows with a header line.'],
      warnings: [],
      detectedDelimiter: delimiter,
    };
  }

  const matchHeadersInRow = (rawHeaders: string[]): Partial<Record<CanonicalField, number>> => {
    const normalizedHeaders = rawHeaders.map(normalizeHeaderKey);
    const map: Partial<Record<CanonicalField, number>> = {};

    (Object.keys(HEADER_ALIASES) as CanonicalField[]).forEach((field) => {
      const aliases = HEADER_ALIASES[field];
      const found = normalizedHeaders.findIndex((h) => aliases.includes(h));
      if (found >= 0) {
        map[field] = found;
      }
    });

    // Substring fallback for exported headers like "E-mail 1 - Value", "Primary Gmail (Work)", "Mobile Phone 1"
    const isClaimed = (idx: number) => Object.values(map).includes(idx);
    const findBySubstring = (patterns: string[]): number =>
      normalizedHeaders.findIndex(
        (h, idx) =>
          !isClaimed(idx) &&
          !PROHIBITED_CREDENTIAL_HEADERS.has(h) &&
          patterns.some((p) => h.includes(p))
      );

    if (map.email === undefined) {
      const idx = findBySubstring(['email', 'gmail', 'correo', 'courriel']);
      if (idx >= 0) map.email = idx;
    }
    if (map.mobileNumber === undefined) {
      const idx = findBySubstring(['phone', 'mobile', 'cell', 'whatsapp', 'telephone']);
      if (idx >= 0) map.mobileNumber = idx;
    }
    if (map.targetZip === undefined) {
      const idx = findBySubstring(['zipcode', 'postal', 'zip']);
      if (idx >= 0) map.targetZip = idx;
    }
    if (map.primaryState === undefined) {
      const idx = findBySubstring(['usstate', 'targetstate', 'primarystate', 'province']);
      if (idx >= 0) map.primaryState = idx;
    }
    if (map.primaryCity === undefined) {
      const idx = findBySubstring(['city', 'metro', 'town']);
      if (idx >= 0) map.primaryCity = idx;
    }
    if (map.tokenBalance === undefined) {
      const idx = findBySubstring(['token', 'credit', 'balance']);
      if (idx >= 0) map.tokenBalance = idx;
    }
    if (map.advertiserName === undefined) {
      const idx = findBySubstring(['advertiser', 'fullname', 'displayname', 'profilename', 'name']);
      if (idx >= 0) map.advertiserName = idx;
    }
    if (map.accountCode === undefined) {
      const idx = findBySubstring(['accountcode', 'accountid', 'profileid', 'username', 'handle']);
      if (idx >= 0) map.accountCode = idx;
    }

    return map;
  };

  // Detect Excel/Sheets report title preamble rows above the real header row
  let headerRowIdx = 0;
  const warnings: string[] = [];
  const firstRowHasEmailValue = rows[0].some((cell) => Boolean(extractEmailFromCell(cell)));
  let isHeaderlessMode = fillMissingDefaults && firstRowHasEmailValue;

  if (!isHeaderlessMode && rows.length > 2) {
    const row0Matches = matchHeadersInRow(rows[0]);
    if (row0Matches.email === undefined && Object.keys(row0Matches).length <= 1) {
      const scanLimit = Math.min(rows.length - 1, 10);
      for (let rIdx = 1; rIdx < scanLimit; rIdx += 1) {
        const candidate = rows[rIdx];
        if (candidate.some((cell) => Boolean(extractEmailFromCell(cell)))) {
          // Stop scanning once we hit actual data rows with emails
          if (rIdx === 1 && rows[0].length === 1 && candidate.length > 1) {
            // Single-cell title on row 0 followed directly by headerless multi-column data
            headerRowIdx = rIdx;
            isHeaderlessMode = fillMissingDefaults;
            warnings.push(`Skipped title line "${rows[0][0].slice(0, 60)}" above the account rows.`);
          }
          break;
        }
        const candidateMatches = matchHeadersInRow(candidate);
        if (
          candidateMatches.email !== undefined ||
          Object.keys(candidateMatches).length >= Math.max(2, Object.keys(row0Matches).length + 1)
        ) {
          headerRowIdx = rIdx;
          warnings.push(`Skipped ${rIdx} preamble/title row${rIdx === 1 ? '' : 's'} above the CSV header row.`);
          break;
        }
      }
    }
  }

  if (!isHeaderlessMode && rows.length - headerRowIdx < 2) {
    return {
      validRows: [],
      errors: ['CSV must contain a header row and at least one data row.'],
      warnings,
      detectedDelimiter: delimiter,
    };
  }

  const colIndex: Partial<Record<CanonicalField, number>> = {};
  const rawHeaders = isHeaderlessMode ? [] : rows[headerRowIdx];

  const inferUnmappedColumnsFromRows = (sampleRows: string[][], skipCols: Set<number>) => {
    const maxCols = sampleRows.reduce((max, r) => Math.max(max, r.length), 0);
    for (let cIdx = 0; cIdx < maxCols; cIdx += 1) {
      if (skipCols.has(cIdx)) continue;
      let sample = '';
      for (const sRow of sampleRows) {
        const candidate = (sRow[cIdx] || '').trim();
        if (candidate) {
          sample = candidate;
          break;
        }
      }
      if (!sample) continue;
      if (colIndex.targetZip === undefined && /^\d{4,5}(-\d{4})?$/.test(sample)) {
        colIndex.targetZip = cIdx;
        skipCols.add(cIdx);
      } else if (colIndex.primaryState === undefined && resolveUsStateCode(sample)) {
        colIndex.primaryState = cIdx;
        skipCols.add(cIdx);
      } else if (
        colIndex.mobileNumber === undefined &&
        /^[+0-9().\-\s]{7,24}$/.test(sample) &&
        sample.replace(/\D/g, '').length >= 7
      ) {
        colIndex.mobileNumber = cIdx;
        skipCols.add(cIdx);
      } else if (colIndex.advertiserName === undefined) {
        colIndex.advertiserName = cIdx;
        skipCols.add(cIdx);
      } else if (colIndex.primaryCity === undefined) {
        colIndex.primaryCity = cIdx;
        skipCols.add(cIdx);
      }
    }
  };

  if (isHeaderlessMode) {
    const emailIdx = rows[headerRowIdx].findIndex((cell) => Boolean(extractEmailFromCell(cell)));
    colIndex.email = emailIdx;
    const sampleRows = rows.slice(headerRowIdx, headerRowIdx + 25);
    inferUnmappedColumnsFromRows(sampleRows, new Set([emailIdx]));
    warnings.push(
      'No header row detected — imported as a direct account list using inferred columns and safe defaults.'
    );
  } else {
    const normalizedHeaders = rawHeaders.map(normalizeHeaderKey);

    for (let hIdx = 0; hIdx < normalizedHeaders.length; hIdx += 1) {
      const norm = normalizedHeaders[hIdx];
      if (PROHIBITED_CREDENTIAL_HEADERS.has(norm)) {
        return {
          validRows: [],
          errors: [
            `Prohibited credential column "${rawHeaders[hIdx].trim()}" detected. Plaintext passwords, secrets, and session cookies are strictly forbidden.`,
          ],
          warnings: [],
          detectedDelimiter: delimiter,
          detectedRawHeaders: rawHeaders.map((h) => h.trim()),
        };
      }
    }

    const matched = matchHeadersInRow(rawHeaders);
    Object.assign(colIndex, matched);

    // Apply explicit user column mapping override when provided
    if (
      typeof options.emailColumnIndex === 'number' &&
      Number.isInteger(options.emailColumnIndex) &&
      options.emailColumnIndex >= 0 &&
      options.emailColumnIndex < rawHeaders.length
    ) {
      for (const key of Object.keys(colIndex) as CanonicalField[]) {
        if (key !== 'email' && colIndex[key] === options.emailColumnIndex) {
          delete colIndex[key];
        }
      }
      colIndex.email = options.emailColumnIndex;
      const chosenLabel = rawHeaders[options.emailColumnIndex]?.trim() || `Column ${options.emailColumnIndex + 1}`;
      warnings.push(`Using selected column "${chosenLabel}" as the email address field.`);
    }

    // Data-driven fallback: scan data rows for actual email addresses when the header name was custom/unrecognized
    if (colIndex.email === undefined && fillMissingDefaults) {
      const dataSample = rows.slice(headerRowIdx + 1, headerRowIdx + 101);
      const maxCols = Math.max(
        rawHeaders.length,
        dataSample.reduce((max, r) => Math.max(max, r.length), 0)
      );
      let bestCol = -1;
      let bestHits = 0;

      for (let cIdx = 0; cIdx < maxCols; cIdx += 1) {
        let hits = 0;
        for (const sRow of dataSample) {
          if (extractEmailFromCell(sRow[cIdx] || '')) {
            hits += 1;
          }
        }
        if (hits > bestHits) {
          bestHits = hits;
          bestCol = cIdx;
        }
      }

      if (bestCol >= 0 && bestHits > 0) {
        // Clear any conflicting auto-assigned column (e.g. "Account" or "User" header holding emails)
        for (const key of Object.keys(colIndex) as CanonicalField[]) {
          if (key !== 'email' && colIndex[key] === bestCol) {
            delete colIndex[key];
          }
        }
        colIndex.email = bestCol;
        const headerLabel = rawHeaders[bestCol]?.trim() || `Column ${bestCol + 1}`;
        warnings.push(
          `Auto-detected email addresses in column "${headerLabel}" (column ${bestCol + 1}).`
        );
        const claimed = new Set<number>(
          Object.values(colIndex).filter((v): v is number => typeof v === 'number')
        );
        inferUnmappedColumnsFromRows(dataSample.slice(0, 25), claimed);
      }
    }
  }

  const detectedColumns = Object.keys(colIndex) as CanonicalField[];
  const detectedRawHeaders = rawHeaders.map((h, idx) => h.trim() || `Column ${idx + 1}`);
  const allowGeneratedEmail = Boolean(options.allowGeneratedEmail && fillMissingDefaults);

  if (colIndex.email === undefined && !allowGeneratedEmail) {
    const headerSummary =
      detectedRawHeaders.length > 0
        ? ` Found headers: ${detectedRawHeaders.slice(0, 10).map((h) => `"${h}"`).join(', ')}${
            detectedRawHeaders.length > 10 ? ` (+${detectedRawHeaders.length - 10} more)` : ''
          }.`
        : '';
    return {
      validRows: [],
      errors: [
        `Missing required CSV column: email (no email header or @ email addresses detected in rows).${headerSummary} Select an email column below, include an email column, or enable placeholder emails for rows without one.`,
      ],
      warnings,
      detectedDelimiter: delimiter,
      detectedColumns,
      detectedRawHeaders,
      missingEmailColumn: true,
    };
  }

  if (colIndex.email === undefined && allowGeneratedEmail) {
    warnings.push(
      'No email column detected — generated temporary @placeholder.megamanager.local emails so accounts can be imported and edited later.'
    );
  }

  const strictRequiredCols: CanonicalField[] = [
    'accountCode',
    'advertiserName',
    'businessIdentifier',
    'email',
    'primaryState',
    'primaryCity',
    'targetZip',
  ];

  if (!fillMissingDefaults) {
    const missing = strictRequiredCols.filter((c) => colIndex[c] === undefined);
    if (missing.length > 0) {
      return {
        validRows: [],
        errors: missing.map((reqCol) => `Missing required CSV column: ${reqCol}`),
        warnings: [],
        detectedDelimiter: delimiter,
        detectedColumns,
        detectedRawHeaders,
      };
    }
  }

  const omittedDefaulted = strictRequiredCols.filter((c) => c !== 'email' && colIndex[c] === undefined);
  if (!isHeaderlessMode && fillMissingDefaults && omittedDefaulted.length > 0) {
    warnings.push(
      `Auto-filled missing column(s) with safe defaults: ${omittedDefaulted.join(', ')}. Review values in the preview table before importing.`
    );
  }

  const dataStartIndex = isHeaderlessMode ? headerRowIdx : headerRowIdx + 1;
  const totalDataRows = rows.length - dataStartIndex;
  const rowsToProcess = Math.min(totalDataRows, maxRows);
  if (totalDataRows > maxRows) {
    warnings.push(
      `CSV has ${totalDataRows.toLocaleString()} rows. The first ${maxRows.toLocaleString()} rows are queued for this batch to stay within safe database write limits.`
    );
  }

  const readCell = (cols: string[], field: CanonicalField): string => {
    const idx = colIndex[field];
    if (idx === undefined) return '';
    return (cols[idx] || '').trim();
  };

  const validRows: ParsedAccountRow[] = [];
  const errors: string[] = [];

  for (let offset = 0; offset < rowsToProcess; offset += 1) {
    const i = offset + 1;
    const cols = rows[dataStartIndex + offset];
    const rowNumber = dataStartIndex + offset + 1;
    const autoFilledFields: string[] = [];

    const rawEmailCell = readCell(cols, 'email');
    let email = extractEmailFromCell(rawEmailCell).slice(0, 160);
    if (!email && fillMissingDefaults && colIndex.email === undefined && allowGeneratedEmail) {
      const seed =
        readCell(cols, 'accountCode') ||
        readCell(cols, 'advertiserName') ||
        readCell(cols, 'businessIdentifier') ||
        readCell(cols, 'mobileNumber') ||
        cols.find((c) => c.trim().length > 0) ||
        `row-${i}`;
      email = derivePlaceholderEmail(seed, i);
      autoFilledFields.push('email');
    } else if (!email && rawEmailCell && allowGeneratedEmail) {
      email = derivePlaceholderEmail(rawEmailCell, i);
      autoFilledFields.push('email');
    } else if (!email && !rawEmailCell && allowGeneratedEmail) {
      const seed =
        readCell(cols, 'accountCode') ||
        readCell(cols, 'advertiserName') ||
        cols.find((c) => c.trim().length > 0) ||
        `row-${i}`;
      email = derivePlaceholderEmail(seed, i);
      autoFilledFields.push('email');
    }

    if (!email || !EMAIL_STRICT_REGEX.test(email) || email.length < 5) {
      errors.push(`Row ${rowNumber}: Invalid email "${rawEmailCell}".`);
      continue;
    }

    let accountCode = readCell(cols, 'accountCode');
    if (!accountCode && fillMissingDefaults) {
      accountCode = deriveAccountCode(email, i);
      autoFilledFields.push('accountCode');
    } else if (accountCode) {
      if (fillMissingDefaults && !/^[a-zA-Z0-9_-]{3,40}$/.test(accountCode)) {
        const sanitized = accountCode
          .replace(/[^a-zA-Z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 40);
        accountCode = sanitized.length >= 3 ? sanitized : deriveAccountCode(email, i);
        autoFilledFields.push('accountCode');
      } else {
        accountCode = accountCode.slice(0, 40);
      }
    }

    if (!/^[a-zA-Z0-9_-]{3,40}$/.test(accountCode)) {
      errors.push(
        `Row ${rowNumber}: Invalid accountCode "${accountCode}" (use 3-40 letters, numbers, hyphens, or underscores).`
      );
      continue;
    }

    let advertiserName = readCell(cols, 'advertiserName').slice(0, 120);
    if (!advertiserName && fillMissingDefaults) {
      advertiserName = deriveNameFromEmail(email, i);
      autoFilledFields.push('advertiserName');
    }
    if (advertiserName.length < 2) {
      errors.push(`Row ${rowNumber}: advertiserName must be at least 2 characters.`);
      continue;
    }

    const rawCity = readCell(cols, 'primaryCity').slice(0, 80);
    const rawState = readCell(cols, 'primaryState');
    let primaryState = rawState ? resolveUsStateCode(rawState) : '';
    if (!rawState && fillMissingDefaults) {
      primaryState = inferStateFromCity(rawCity) || 'NY';
      autoFilledFields.push('primaryState');
    }
    if (!/^[A-Z]{2}$/.test(primaryState)) {
      errors.push(
        `Row ${rowNumber}: Invalid US state "${rawState}" (use a 2-letter code like NY or full state name).`
      );
      continue;
    }

    const stateDefaults = getDefaultCityAndZip(primaryState, rawCity);
    let primaryCity = rawCity;
    if (!primaryCity && fillMissingDefaults) {
      primaryCity = stateDefaults.city;
      autoFilledFields.push('primaryCity');
    }
    if (primaryCity.length < 2) {
      errors.push(`Row ${rowNumber}: primaryCity must be at least 2 characters.`);
      continue;
    }

    const rawZip = readCell(cols, 'targetZip');
    let targetZip = rawZip ? normalizeZip(rawZip).slice(0, 10) : '';
    if (!rawZip && fillMissingDefaults) {
      targetZip = stateDefaults.zip;
      autoFilledFields.push('targetZip');
    }
    if (!/^\d{5}(-\d{4})?$/.test(targetZip)) {
      errors.push(`Row ${rowNumber}: Invalid US ZIP code "${rawZip}".`);
      continue;
    }

    let businessIdentifier = readCell(cols, 'businessIdentifier').slice(0, 120);
    if (!businessIdentifier && fillMissingDefaults) {
      businessIdentifier = `BIZ-${primaryState}-${String(100 + i)}`;
      autoFilledFields.push('businessIdentifier');
    }
    if (businessIdentifier.length < 2) {
      errors.push(`Row ${rowNumber}: businessIdentifier must be at least 2 characters.`);
      continue;
    }

    const rawTokenStr = readCell(cols, 'tokenBalance');
    let tokenBalance = getVariedStarterTokenBalance(`${accountCode}:${i}`);
    if (rawTokenStr !== '') {
      const parsedTokens = Number(rawTokenStr.replace(/,/g, ''));
      if (!Number.isFinite(parsedTokens) || parsedTokens < 0 || parsedTokens > 1000000) {
        errors.push(`Row ${rowNumber}: Invalid tokenBalance "${rawTokenStr}".`);
        continue;
      }
      tokenBalance = Math.round(parsedTokens);
    }

    const rawMobileInput = readCell(cols, 'mobileNumber');
    const rawMobile = rawMobileInput.replace(/\./g, '-').replace(/\s+/g, ' ').trim();
    if (rawMobile !== '' && !/^[+0-9()\-\s]{7,24}$/.test(rawMobile)) {
      errors.push(`Row ${rowNumber}: Invalid mobileNumber "${rawMobileInput}".`);
      continue;
    }

    const rawAge = readCell(cols, 'age');
    let parsedAge: number | undefined;
    if (rawAge !== '') {
      const numAge = Number(rawAge);
      if (!Number.isInteger(numAge) || numAge < 18 || numAge > 99) {
        errors.push(`Row ${rowNumber}: Invalid age "${rawAge}" (must be an integer from 18 to 99).`);
        continue;
      }
      parsedAge = numAge;
    }

    const statusRaw = readCell(cols, 'status').toUpperCase().replace(/\s+/g, '_');
    const status: AccountStatus = VALID_STATUSES.includes(statusRaw as AccountStatus)
      ? (statusRaw as AccountStatus)
      : 'PENDING_VERIFICATION';

    const verificationRaw = readCell(cols, 'verificationStatus').toUpperCase().replace(/\s+/g, '_');
    const verificationStatus: VerificationStatus | undefined = VALID_VERIFICATION_STATUSES.includes(
      verificationRaw as VerificationStatus
    )
      ? (verificationRaw as VerificationStatus)
      : undefined;

    const availabilityRaw = readCell(cols, 'availabilityStatus').toUpperCase().replace(/\s+/g, '_');
    const availabilityStatus: AvailabilityStatus | undefined = VALID_AVAILABILITY_STATUSES.includes(
      availabilityRaw as AvailabilityStatus
    )
      ? (availabilityRaw as AvailabilityStatus)
      : undefined;

    const envRaw = readCell(cols, 'environment').toLowerCase().replace(/\s+/g, '_');
    const environment: EnvironmentMode | undefined =
      envRaw === 'demo_sandbox' || envRaw === 'sandbox' || envRaw === 'demo'
        ? 'demo_sandbox'
        : envRaw === 'production' || envRaw === 'prod' || envRaw === 'live'
        ? 'production'
        : options.defaultEnvironment;

    const notes = readCell(cols, 'notes').slice(0, 1000);

    validRows.push({
      accountCode,
      advertiserName,
      businessIdentifier,
      email,
      status,
      ...(verificationStatus ? { verificationStatus } : {}),
      ...(availabilityStatus ? { availabilityStatus } : {}),
      primaryState,
      primaryCity,
      targetZip,
      ...(environment ? { environment } : {}),
      tokenBalance,
      ...(parsedAge !== undefined ? { age: parsedAge } : {}),
      ...(rawMobile ? { mobileNumber: rawMobile.slice(0, 24) } : {}),
      notes,
      ...(autoFilledFields.length > 0 ? { autoFilledFields } : {}),
    });
  }

  return {
    validRows,
    errors,
    warnings,
    detectedDelimiter: delimiter,
    detectedColumns,
    totalDataRows,
  };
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

export interface DashboardImportRow {
  accountCode: string;
  advertiserName: string;
  businessIdentifier: string;
  gmailEmail: string;
  gmailProvider: string;
  gmailPassword?: string;
  megaPassword?: string;
  usMailEmail: string;
  usMailPassword?: string;
  assignedIpAddress?: string;
  proxyReference?: string;
  status: AccountStatus;
  primaryState: string;
  primaryCity: string;
  targetZip: string;
  mobileNumber?: string;
  environment: EnvironmentMode;
  notes: string;
}

export interface DashboardImportParseResult {
  validRows: DashboardImportRow[];
  errors: string[];
  warnings: string[];
}

export const DASHBOARD_SAMPLE_CSV = [
  'gmailEmail,gmailPassword,usMailEmail,usMailPassword,advertiserName,accountCode,assignedIpAddress,proxyReference,primaryState,primaryCity,targetZip,status',
  'amber.lane.ny@gmail.com,VaultPass!2026,amber.lane.ny@usmail.com,UsMailPass!2026,Amber Lane Studio,MP-IMP-101,198.51.100.41,5954,NY,New York City,10019,ACTIVE',
  'chloe.hart.fl@gmail.com,VaultPass!2027,chloe.hart.fl@usmail.com,UsMailPass!2027,Chloe Hart VIP,MP-IMP-102,198.51.100.42,5955,FL,Miami,33131,ACTIVE',
].join('\n');

export function parseDashboardImportRows(
  rawText: string,
  options?: { defaultEnvironment?: EnvironmentMode; maxRows?: number }
): DashboardImportParseResult {
  if (!rawText || !rawText.trim()) {
    return {
      validRows: [],
      errors: ['Paste account rows or upload a CSV/TSV/TXT file first.'],
      warnings: [],
    };
  }
  if (rawText.startsWith('PK\u0003\u0004') || rawText.startsWith('\u00d0\u00cf\u0011\u00e0')) {
    return {
      validRows: [],
      errors: ['Binary Excel (.xlsx/.xls) files are not supported directly. Export as UTF-8 CSV first.'],
      warnings: [],
    };
  }

  const maxRows = options?.maxRows ?? 100;
  const defaultEnv: EnvironmentMode = options?.defaultEnvironment || 'production';
  const { rows } = parseCsvMatrix(rawText);
  if (rows.length === 0) {
    return { validRows: [], errors: ['No rows found in import input.'], warnings: [] };
  }

  const warnings: string[] = [];
  const errors: string[] = [];
  const validRows: DashboardImportRow[] = [];

  const firstRowHasEmail = rows[0].some((cell) => Boolean(extractEmailFromCell(cell)));
  const normalizedHeaders = firstRowHasEmail ? [] : rows[0].map(normalizeHeaderKey);
  const startRowIdx = firstRowHasEmail ? 0 : 1;

  if (!firstRowHasEmail && rows.length < 2) {
    return {
      validRows: [],
      errors: ['Header row found without any data rows below it.'],
      warnings: [],
    };
  }

  const findHeader = (candidates: string[]): number => {
    for (const alias of candidates) {
      const idx = normalizedHeaders.indexOf(alias);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  let gmailCol = findHeader([
    'gmailemail',
    'gmail',
    'email',
    'emailaddress',
    'primaryemail',
    'googleemail',
    'mail',
  ]);
  let gmailPassCol = findHeader(['gmailpassword', 'password', 'gmailpwd', 'gmailpass', 'pwd', 'pass']);
  let megaPassCol = findHeader(['megapassword', 'accountpassword', 'megapwd', 'megapass']);
  let usMailCol = findHeader(['usmailemail', 'usmail', 'usmailaccount', 'secondaryemail']);
  let usMailPassCol = findHeader(['usmailpassword', 'usmailpwd', 'usmailpass', 'password2']);
  let nameCol = findHeader(['advertisername', 'name', 'megapersonalsaccount', 'megapersonals', 'accountname', 'profilename']);
  let codeCol = findHeader(['accountcode', 'code', 'accountid', 'profileid']);
  let ipCol = findHeader(['assignedipaddress', 'ipaddress', 'ip', 'proxyip']);
  let proxyRefCol = findHeader(['proxyreference', 'proxyref', 'proxynumber', 'proxy']);
  let stateCol = findHeader(['primarystate', 'state', 'usstate', 'st']);
  let cityCol = findHeader(['primarycity', 'city', 'location']);
  let zipCol = findHeader(['targetzip', 'zip', 'zipcode', 'postalcode']);
  let phoneCol = findHeader(['mobilenumber', 'phone', 'mobile']);
  let statusCol = findHeader(['status', 'accountstatus']);
  let envCol = findHeader(['environment', 'env']);
  let notesCol = findHeader(['notes', 'note']);

  if (firstRowHasEmail) {
    // Headerless support: infer email column(s) and optional password/IP columns
    const first = rows[0];
    const firstEmailIdx = first.findIndex((c) => Boolean(extractEmailFromCell(c)));
    gmailCol = firstEmailIdx >= 0 ? firstEmailIdx : 0;
    if (first.length >= 2) {
      const secondEmail = extractEmailFromCell(first[1] || '');
      if (secondEmail) {
        usMailCol = 1;
      } else {
        gmailPassCol = 1;
      }
    }
    if (first.length >= 3) {
      const thirdEmail = extractEmailFromCell(first[2] || '');
      if (thirdEmail && usMailCol < 0) usMailCol = 2;
    }
    if (first.length >= 4 && usMailCol === 2 && !extractEmailFromCell(first[3] || '')) {
      usMailPassCol = 3;
    }
    warnings.push('No header line detected — imported using automatic email, password set, and proxy defaults.');
  } else if (gmailCol < 0) {
    // Scan first 10 data rows for emails in any column
    const sample = rows.slice(startRowIdx, startRowIdx + 10);
    const maxCols = sample.reduce((m, r) => Math.max(m, r.length), 0);
    for (let c = 0; c < maxCols; c += 1) {
      if (sample.some((r) => Boolean(extractEmailFromCell(r[c] || '')))) {
        gmailCol = c;
        break;
      }
    }
    if (gmailCol < 0) {
      return {
        validRows: [],
        errors: ['Could not find a Gmail / email column. Include a "gmailEmail" or "email" column header.'],
        warnings: [],
      };
    }
  }

  const dataRows = rows.slice(startRowIdx, startRowIdx + maxRows);
  if (rows.length - startRowIdx > maxRows) {
    warnings.push(`Import capped to first ${maxRows} rows per batch.`);
  }

  const seenEmails = new Set<string>();
  const getCell = (cols: string[], idx: number): string => (idx >= 0 ? (cols[idx] || '').trim() : '');

  dataRows.forEach((cols, idx) => {
    const lineNum = startRowIdx + idx + 1;
    const rawGmail = getCell(cols, gmailCol);
    const gmailEmail = extractEmailFromCell(rawGmail).slice(0, 160);
    if (!gmailEmail || !EMAIL_STRICT_REGEX.test(gmailEmail)) {
      errors.push(`Row ${lineNum}: Invalid or missing Gmail email "${rawGmail}".`);
      return;
    }
    const lowerEmail = gmailEmail.toLowerCase();
    if (seenEmails.has(lowerEmail)) {
      errors.push(`Row ${lineNum}: Duplicate email "${gmailEmail}" within import file.`);
      return;
    }
    seenEmails.add(lowerEmail);

    const gmailDomain = gmailEmail.split('@')[1] || 'gmail.com';
    const localPart = gmailEmail.split('@')[0] || `acct${idx + 1}`;

    let accountCode = getCell(cols, codeCol);
    if (!accountCode) {
      accountCode = deriveAccountCode(gmailEmail, idx + 1);
    } else {
      accountCode = accountCode.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
      if (accountCode.length < 3) accountCode = deriveAccountCode(gmailEmail, idx + 1);
    }

    const advertiserName = (getCell(cols, nameCol) || deriveNameFromEmail(gmailEmail, idx + 1)).slice(0, 120);
    const rawUsMail = getCell(cols, usMailCol);
    const extractedUsMail = extractEmailFromCell(rawUsMail);
    const usMailEmail = extractedUsMail || `${localPart.replace(/[^a-zA-Z0-9._-]/g, '') || `user${idx + 1}`}@usmail.com`;

    const gmailPassword = getCell(cols, gmailPassCol).slice(0, 200) || undefined;
    const megaPassword = getCell(cols, megaPassCol).slice(0, 200) || undefined;
    const usMailPassword = getCell(cols, usMailPassCol).slice(0, 200) || undefined;
    const assignedIpAddress = getCell(cols, ipCol) || undefined;
    const proxyReference = getCell(cols, proxyRefCol).slice(0, 60) || undefined;

    const rawCity = getCell(cols, cityCol).slice(0, 80);
    const rawState = getCell(cols, stateCol);
    const primaryState = (rawState ? resolveUsStateCode(rawState) : inferStateFromCity(rawCity)) || 'NY';
    const cityDefaults = getDefaultCityAndZip(primaryState, rawCity);
    const primaryCity = rawCity || cityDefaults.city;
    const rawZip = normalizeZip(getCell(cols, zipCol));
    const targetZip = /^\d{5}(-\d{4})?$/.test(rawZip) ? rawZip : cityDefaults.zip;

    const statusRaw = getCell(cols, statusCol).toUpperCase().replace(/\s+/g, '_');
    const status: AccountStatus = VALID_STATUSES.includes(statusRaw as AccountStatus)
      ? (statusRaw as AccountStatus)
      : 'ACTIVE';

    const envRaw = getCell(cols, envCol).toLowerCase().replace(/\s+/g, '_');
    const environment: EnvironmentMode =
      envRaw === 'demo_sandbox' || envRaw === 'sandbox' ? 'demo_sandbox' : defaultEnv;

    const mobileNumber = getCell(cols, phoneCol).slice(0, 24) || undefined;
    const notes = getCell(cols, notesCol).slice(0, 500) || 'Imported via Dashboard Account Importer';

    validRows.push({
      accountCode,
      advertiserName,
      businessIdentifier: `BIZ-${primaryState}-${String(100 + idx + 1)}`,
      gmailEmail,
      gmailProvider: gmailDomain,
      ...(gmailPassword ? { gmailPassword } : {}),
      ...(megaPassword ? { megaPassword } : {}),
      usMailEmail,
      ...(usMailPassword ? { usMailPassword } : {}),
      ...(assignedIpAddress ? { assignedIpAddress } : {}),
      ...(proxyReference ? { proxyReference } : {}),
      status,
      primaryState,
      primaryCity,
      targetZip,
      ...(mobileNumber ? { mobileNumber } : {}),
      environment,
      notes,
    });
  });

  return { validRows, errors, warnings };
}

