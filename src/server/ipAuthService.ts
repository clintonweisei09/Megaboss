import fs from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import net from 'node:net';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import geoip from 'geoip-lite';
import { isPrivateOrLinkLocalIp } from '../lib/ipValidation.ts';
import type { AuthRequest } from './authMiddleware.ts';

export type IpEnforcementMode = 'MONITOR' | 'ENFORCE';

export interface ServerIpEntry {
  id: string;
  ipAddress: string;
  ipVersion: 'IPv4' | 'IPv6';
  proxyLabel: string;
  proxyReference?: string;
  associatedAccountId?: string;
  associatedAccountLabel?: string;
  associatedGmailId?: string;
  associatedGmailEmail?: string;
  connectionStatus?: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';
  status: 'ACTIVE' | 'REVOKED' | 'BLOCKED';
  enforceLoginRestriction: boolean;
  lastConnectionAt?: string;
  lastConnectionStatus?: 'ALLOWED' | 'REJECTED' | 'NEVER';
  createdAt: string;
  updatedAt: string;
}

export interface ServerIpAccessLog {
  id: string;
  ipAddress: string;
  ipVersion: 'IPv4' | 'IPv6' | 'UNKNOWN';
  actorEmail: string;
  outcome:
    | 'LOGIN_ALLOWED'
    | 'LOGIN_REJECTED'
    | 'RESOURCE_ALLOWED'
    | 'RESOURCE_BLOCKED'
    | 'IP_ADDED'
    | 'IP_REVOKED'
    | 'IP_UPDATED';
  reason: string;
  accountCode?: string;
  recordedAt: string;
}

interface IpSecurityState {
  enforcementMode: IpEnforcementMode;
  entries: ServerIpEntry[];
  logs: ServerIpAccessLog[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'ip-security.json');
const MAX_LOGS = 400;

export function normalizeIpAddress(raw: string): string {
  let trimmed = raw.trim().replace(/^["']+|["']+$/g, '');
  if (!trimmed) return '';

  // Unwrap bracketed IPv6 with optional :port, e.g. "[2001:db8::1]:443" -> "2001:db8::1"
  const bracketedIpv6 = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(trimmed);
  if (bracketedIpv6) {
    trimmed = bracketedIpv6[1].trim();
  }

  // Strip ":port" from IPv4:port (avoid touching raw multi-colon IPv6 strings)
  const ipv4PortMatch = /^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/.exec(trimmed);
  if (ipv4PortMatch) {
    trimmed = ipv4PortMatch[1];
  }

  // Handle IPv4-mapped IPv6 addresses (with optional :port already or trailing)
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    let mapped = trimmed.slice(7);
    const mappedPortMatch = /^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/.exec(mapped);
    if (mappedPortMatch) {
      mapped = mappedPortMatch[1];
    }
    if (net.isIPv4(mapped)) {
      return mapped;
    }
  }
  return trimmed.toLowerCase();
}

export function validateIpAddress(
  raw: string,
  options?: { allowSuspectRange?: boolean }
): {
  valid: boolean;
  normalized: string;
  version: 'IPv4' | 'IPv6' | 'UNKNOWN';
  warning?: string;
  error?: string;
} {
  const normalized = normalizeIpAddress(raw);
  if (!normalized || normalized.length > 64) {
    return {
      valid: false,
      normalized: '',
      version: 'UNKNOWN',
      error: 'Enter a valid corrected IPv4 or IPv6 address before saving.',
    };
  }
  const kind = net.isIP(normalized);
  if (kind === 4) {
    const octets = normalized.split('.').map((part) => Number(part));
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return {
        valid: false,
        normalized: '',
        version: 'UNKNOWN',
        error: 'Each IPv4 octet must be an integer between 0 and 255. Enter a corrected address before saving.',
      };
    }
    if (
      normalized === '0.0.0.0' ||
      normalized === '255.255.255.255' ||
      octets[0] === 0 ||
      octets[0] >= 224
    ) {
      return {
        valid: false,
        normalized: '',
        version: 'UNKNOWN',
        error: `IPv4 address ${normalized} is a reserved, broadcast, or multicast address. Please provide a corrected host IPv4 address.`,
      };
    }
    if (normalized === '192.100.10.1' && !options?.allowSuspectRange) {
      return {
        valid: false,
        normalized,
        version: 'IPv4',
        warning: '192.100.10.1 is flagged as an invalid/mistyped example IPv4 (did you mean 192.168.10.1?).',
        error:
          'Address 192.100.10.1 appears mistyped/invalid for a private proxy endpoint (did you mean 192.168.10.1?). Enter a corrected IPv4 or IPv6 address before saving.',
      };
    }
    return { valid: true, normalized, version: 'IPv4' };
  }
  if (kind === 6) {
    if (normalized === '::') {
      return {
        valid: false,
        normalized: '',
        version: 'UNKNOWN',
        error: 'Unspecified IPv6 address (::) cannot be authorized. Provide a corrected IPv6 address.',
      };
    }
    return { valid: true, normalized, version: 'IPv6' };
  }
  return {
    valid: false,
    normalized: '',
    version: 'UNKNOWN',
    error: 'Address must be a valid IPv4 (e.g. 203.0.113.10) or IPv6 (e.g. 2001:db8::1) address. Provide a corrected address before saving.',
  };
}

function readSingleHeader(headers: IncomingHttpHeaders | undefined, name: string): string {
  if (!headers) return '';
  const val = headers[name.toLowerCase()];
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && val.length > 0) return String(val[0] || '').trim();
  return '';
}

function isLinkLocalContainerIp(ip: string): boolean {
  const norm = normalizeIpAddress(ip);
  return norm.startsWith('169.254.') || norm.startsWith('fe80:');
}

export function getTrustedClientIp(req: Request): {
  ipAddress: string;
  ipVersion: 'IPv4' | 'IPv6' | 'UNKNOWN';
  isContainerProxyFallback?: boolean;
} {
  // Build ordered candidate list: forwarded public client hops first (skipping GCP/Cloud Run
  // 169.254.x.x link-local proxy hops), then Express req.ip, then direct socket address.
  const forwardedRaw = readSingleHeader(req.headers, 'x-forwarded-for');
  const forwardedHops = forwardedRaw
    ? forwardedRaw
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean)
    : [];

  const cfConnecting = readSingleHeader(req.headers, 'cf-connecting-ip');
  const realIp = readSingleHeader(req.headers, 'x-real-ip');

  const prioritizedCandidates = [
    cfConnecting,
    ...forwardedHops,
    realIp,
    req.ip || '',
    req.socket?.remoteAddress || '',
  ].filter(Boolean);

  // Pass 1: Prefer a valid non-private, non-link-local public IP
  for (const candidate of prioritizedCandidates) {
    const check = validateIpAddress(candidate, { allowSuspectRange: true });
    if (check.valid && !isPrivateOrLinkLocalIp(check.normalized)) {
      return { ipAddress: check.normalized, ipVersion: check.version, isContainerProxyFallback: false };
    }
  }

  // Pass 2: Any valid non-link-local IP (e.g., localhost 127.0.0.1 or private LAN)
  for (const candidate of prioritizedCandidates) {
    const check = validateIpAddress(candidate, { allowSuspectRange: true });
    if (check.valid && !isLinkLocalContainerIp(check.normalized)) {
      return { ipAddress: check.normalized, ipVersion: check.version, isContainerProxyFallback: false };
    }
  }

  // Pass 3: Fall back cleanly if container proxy is the only visible hop
  for (const candidate of prioritizedCandidates) {
    const check = validateIpAddress(candidate, { allowSuspectRange: true });
    if (check.valid) {
      return {
        ipAddress: check.normalized,
        ipVersion: check.version,
        isContainerProxyFallback: isLinkLocalContainerIp(check.normalized),
      };
    }
  }

  return { ipAddress: '127.0.0.1', ipVersion: 'IPv4', isContainerProxyFallback: false };
}

export interface UsResidencyCheckResult {
  isUsResident: boolean;
  countryCode: string;
  region: string;
  city: string;
  source: 'EDGE_HEADER' | 'GEOIP_DB' | 'LOCAL_DEV' | 'UNKNOWN_PUBLIC';
  reason: string;
}

export function evaluateUsResidencyFromIp(
  ipAddress: string,
  headers?: IncomingHttpHeaders
): UsResidencyCheckResult {
  const normalized = normalizeIpAddress(ipAddress);

  // Check trusted cloud/edge geo headers when present (e.g. Cloudflare / App Engine / Cloud Run)
  const headerCandidates = [
    readSingleHeader(headers, 'cf-ipcountry'),
    readSingleHeader(headers, 'x-appengine-country'),
    readSingleHeader(headers, 'x-vercel-ip-country'),
    readSingleHeader(headers, 'x-geo-country'),
  ];
  for (const rawHeader of headerCandidates) {
    const code = rawHeader.toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'ZZ' && code !== 'T1') {
      if (code !== 'US') {
        return {
          isUsResident: false,
          countryCode: code,
          region: '',
          city: '',
          source: 'EDGE_HEADER',
          reason: `US Residents Only: Access denied because your network location (${code}, IP ${normalized}) is outside the United States.`,
        };
      }
      return {
        isUsResident: true,
        countryCode: 'US',
        region: '',
        city: '',
        source: 'EDGE_HEADER',
        reason: `Verified United States connection (${normalized}).`,
      };
    }
  }

  // Check GeoLite IP database for public IP addresses
  if (normalized && !isPrivateOrLinkLocalIp(normalized)) {
    const geo = geoip.lookup(normalized);
    if (geo && geo.country) {
      if (geo.country !== 'US') {
        return {
          isUsResident: false,
          countryCode: geo.country,
          region: geo.region || '',
          city: geo.city || '',
          source: 'GEOIP_DB',
          reason: `US Residents Only: Login blocked because IP ${normalized} resolves to ${geo.country}${geo.city ? ` (${geo.city})` : ''}, outside the United States.`,
        };
      }
      return {
        isUsResident: true,
        countryCode: 'US',
        region: geo.region || '',
        city: geo.city || '',
        source: 'GEOIP_DB',
        reason: `Verified United States IP (${normalized}${geo.city ? ` · ${geo.city}, ${geo.region}` : ''}).`,
      };
    }

    return {
      isUsResident: false,
      countryCode: 'UNKNOWN',
      region: '',
      city: '',
      source: 'UNKNOWN_PUBLIC',
      reason: `US Residents Only: Unable to verify a United States location for IP ${normalized}. Non-US or unverified external IPs cannot sign in.`,
    };
  }

  // Local loopback / RFC1918 / Cloud Run internal container hop without external non-US header
  return {
    isUsResident: true,
    countryCode: 'US',
    region: '',
    city: 'Local Preview',
    source: 'LOCAL_DEV',
    reason: `Local / internal preview network (${normalized || '127.0.0.1'}) permitted in US development workspace.`,
  };
}

function loadState(): IpSecurityState {
  try {
    if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
      throw new Error('Invalid IP store path.');
    }
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')) as Partial<IpSecurityState>;
      return {
        enforcementMode: parsed.enforcementMode === 'ENFORCE' ? 'ENFORCE' : 'MONITOR',
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, MAX_LOGS) : [],
      };
    }
  } catch (err) {
    console.warn('Unable to read IP security store, initializing fresh state:', err);
  }
  return {
    enforcementMode: 'MONITOR',
    entries: [],
    logs: [],
  };
}

function saveState(state: IpSecurityState): void {
  try {
    if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
      throw new Error('Invalid IP store path.');
    }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      STORE_PATH,
      JSON.stringify(
        {
          enforcementMode: state.enforcementMode,
          entries: state.entries,
          logs: state.logs.slice(0, MAX_LOGS),
        },
        null,
        2
      ),
      'utf-8'
    );
  } catch (err) {
    console.warn('Unable to persist IP security store:', err);
  }
}

let cachedState: IpSecurityState = loadState();

function appendLog(entry: Omit<ServerIpAccessLog, 'id' | 'recordedAt'>): ServerIpAccessLog {
  const full: ServerIpAccessLog = {
    ...entry,
    id: `iplog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    recordedAt: new Date().toISOString(),
  };
  cachedState.logs = [full, ...cachedState.logs].slice(0, MAX_LOGS);
  saveState(cachedState);
  return full;
}

export function getIpSecuritySnapshot() {
  return {
    enforcementMode: cachedState.enforcementMode,
    entries: cachedState.entries,
    logs: cachedState.logs,
  };
}

export function setIpEnforcementMode(
  mode: IpEnforcementMode,
  actorEmail: string,
  clientIp: string,
  ipVersion: 'IPv4' | 'IPv6' | 'UNKNOWN'
) {
  cachedState.enforcementMode = mode;
  appendLog({
    ipAddress: clientIp,
    ipVersion,
    actorEmail,
    outcome: 'IP_UPDATED',
    reason: `IP authorization mode set to ${mode === 'ENFORCE' ? 'Strict Allowlist Enforcement' : 'Monitor & Audit Only'}.`,
  });
  return cachedState.enforcementMode;
}

export function syncAllowlistEntriesFromClient(entries: ServerIpEntry[]): void {
  const normalized: ServerIpEntry[] = [];
  for (const item of entries) {
    const check = validateIpAddress(item.ipAddress, { allowSuspectRange: true });
    if (!check.valid || check.version === 'UNKNOWN') continue;
    const prev = cachedState.entries.find((e) => e.id === item.id || e.ipAddress === check.normalized);
    normalized.push({
      id: item.id,
      ipAddress: check.normalized,
      ipVersion: check.version,
      proxyLabel: (item.proxyLabel || 'Authorized IP').slice(0, 80),
      proxyReference: item.proxyReference ? String(item.proxyReference).slice(0, 60) : prev?.proxyReference,
      associatedAccountId: item.associatedAccountId,
      associatedAccountLabel: item.associatedAccountLabel,
      associatedGmailId: item.associatedGmailId ?? prev?.associatedGmailId,
      associatedGmailEmail: item.associatedGmailEmail ?? prev?.associatedGmailEmail,
      connectionStatus: item.connectionStatus ?? prev?.connectionStatus ?? (item.status === 'ACTIVE' ? 'ONLINE' : 'OFFLINE'),
      status: item.status,
      enforceLoginRestriction: Boolean(item.enforceLoginRestriction),
      lastConnectionAt: prev?.lastConnectionAt || item.lastConnectionAt,
      lastConnectionStatus: prev?.lastConnectionStatus || item.lastConnectionStatus || 'NEVER',
      createdAt: item.createdAt || prev?.createdAt || new Date().toISOString(),
      updatedAt: item.updatedAt || new Date().toISOString(),
    });
  }
  cachedState.entries = normalized;
  saveState(cachedState);
}

export function upsertServerIpEntry(
  input: {
    id?: string;
    ipAddress: string;
    proxyLabel: string;
    proxyReference?: string;
    associatedAccountId?: string;
    associatedAccountLabel?: string;
    associatedGmailId?: string;
    associatedGmailEmail?: string;
    connectionStatus?: 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN';
    status?: 'ACTIVE' | 'REVOKED' | 'BLOCKED';
    enforceLoginRestriction?: boolean;
    confirmSuspectIpOverride?: boolean;
  },
  actorEmail: string
): ServerIpEntry {
  const check = validateIpAddress(input.ipAddress, {
    allowSuspectRange: Boolean(input.confirmSuspectIpOverride),
  });
  if (!check.valid || check.version === 'UNKNOWN') {
    throw new Error(check.error || 'Invalid IP address.');
  }

  const now = new Date().toISOString();
  const cleanRef = input.proxyReference ? input.proxyReference.trim().slice(0, 60) : undefined;
  const cleanAcctId = input.associatedAccountId?.trim() || undefined;
  const cleanGmailEmail = input.associatedGmailEmail?.trim().toLowerCase() || undefined;

  const existingIdx = cachedState.entries.findIndex(
    (e) => (input.id && e.id === input.id) || e.ipAddress === check.normalized
  );

  // Enforce per-account / per-email proxy uniqueness: two different accounts/emails cannot share a proxy IP or proxy reference
  if (cleanRef) {
    const refCollision = cachedState.entries.find((e, idx) => {
      if (idx === existingIdx) return false;
      if (!e.proxyReference || e.proxyReference.trim().toLowerCase() !== cleanRef.toLowerCase()) return false;
      return true;
    });
    if (refCollision) {
      throw new Error(
        `Proxy #${cleanRef} is already assigned to IP ${refCollision.ipAddress} (${
          refCollision.associatedGmailEmail || refCollision.associatedAccountLabel || refCollision.proxyLabel
        }). Use a unique Proxy Number per email/account.`
      );
    }
  }

  if (existingIdx >= 0 && (cleanAcctId || cleanGmailEmail)) {
    const prev = cachedState.entries[existingIdx];
    const prevAcct = (prev.associatedAccountId || '').trim();
    const prevEmail = (prev.associatedGmailEmail || '').trim().toLowerCase();
    const acctMismatch = Boolean(cleanAcctId && prevAcct && prevAcct !== cleanAcctId);
    const emailMismatch = Boolean(cleanGmailEmail && prevEmail && prevEmail !== cleanGmailEmail);
    if (acctMismatch || emailMismatch) {
      throw new Error(
        `Proxy IP ${check.normalized} is already assigned to ${
          prev.associatedGmailEmail || prev.associatedAccountLabel || prevAcct
        }. Each email and account must use a unique proxy.`
      );
    }
  }

  if (existingIdx >= 0) {
    const prev = cachedState.entries[existingIdx];
    const nextStatus = input.status ?? prev.status;
    const updated: ServerIpEntry = {
      ...prev,
      ipAddress: check.normalized,
      ipVersion: check.version,
      proxyLabel: input.proxyLabel.trim().slice(0, 80) || prev.proxyLabel,
      proxyReference:
        input.proxyReference !== undefined ? input.proxyReference.trim().slice(0, 60) || undefined : prev.proxyReference,
      associatedAccountId:
        input.associatedAccountId !== undefined
          ? input.associatedAccountId.trim() || undefined
          : prev.associatedAccountId,
      associatedAccountLabel:
        input.associatedAccountLabel !== undefined
          ? input.associatedAccountLabel.trim() || undefined
          : prev.associatedAccountLabel,
      associatedGmailId:
        input.associatedGmailId !== undefined
          ? input.associatedGmailId.trim() || undefined
          : prev.associatedGmailId,
      associatedGmailEmail:
        input.associatedGmailEmail !== undefined
          ? input.associatedGmailEmail.trim() || undefined
          : prev.associatedGmailEmail,
      connectionStatus: input.connectionStatus ?? (nextStatus === 'ACTIVE' ? 'ONLINE' : 'OFFLINE'),
      status: nextStatus,
      enforceLoginRestriction:
        typeof input.enforceLoginRestriction === 'boolean'
          ? input.enforceLoginRestriction
          : prev.enforceLoginRestriction,
      updatedAt: now,
    };
    cachedState.entries[existingIdx] = updated;
    appendLog({
      ipAddress: updated.ipAddress,
      ipVersion: updated.ipVersion,
      actorEmail,
      outcome: updated.status === 'REVOKED' || updated.status === 'BLOCKED' ? 'IP_REVOKED' : 'IP_UPDATED',
      reason: `IP ${updated.ipAddress} (${updated.proxyLabel}${updated.proxyReference ? ` · Proxy #${updated.proxyReference}` : ''}) updated to status ${updated.status}.`,
      accountCode: updated.associatedAccountLabel,
    });
    return updated;
  }

  const nextStatus = input.status || 'ACTIVE';
  const created: ServerIpEntry = {
    id: input.id || `ip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ipAddress: check.normalized,
    ipVersion: check.version,
    proxyLabel: input.proxyLabel.trim().slice(0, 80) || 'Primary IP',
    proxyReference: input.proxyReference ? input.proxyReference.trim().slice(0, 60) : undefined,
    associatedAccountId: input.associatedAccountId,
    associatedAccountLabel: input.associatedAccountLabel,
    associatedGmailId: input.associatedGmailId,
    associatedGmailEmail: input.associatedGmailEmail,
    connectionStatus: input.connectionStatus || (nextStatus === 'ACTIVE' ? 'ONLINE' : 'OFFLINE'),
    status: nextStatus,
    enforceLoginRestriction: input.enforceLoginRestriction ?? true,
    lastConnectionStatus: 'NEVER',
    createdAt: now,
    updatedAt: now,
  };
  cachedState.entries = [created, ...cachedState.entries];
  appendLog({
    ipAddress: created.ipAddress,
    ipVersion: created.ipVersion,
    actorEmail,
    outcome: 'IP_ADDED',
    reason: `Registered ${created.ipVersion} address ${created.ipAddress} (${created.proxyLabel}${created.proxyReference ? ` · Proxy #${created.proxyReference}` : ''}).`,
    accountCode: created.associatedAccountLabel,
  });
  return created;
}

export function revokeServerIpEntry(idOrIp: string, actorEmail: string): ServerIpEntry | null {
  const normalizedTarget = normalizeIpAddress(idOrIp);
  const idx = cachedState.entries.findIndex(
    (e) => e.id === idOrIp || e.ipAddress === normalizedTarget
  );
  if (idx < 0) return null;
  const now = new Date().toISOString();
  const updated: ServerIpEntry = {
    ...cachedState.entries[idx],
    status: 'REVOKED',
    updatedAt: now,
  };
  cachedState.entries[idx] = updated;
  appendLog({
    ipAddress: updated.ipAddress,
    ipVersion: updated.ipVersion,
    actorEmail,
    outcome: 'IP_REVOKED',
    reason: `Administrator revoked IP authorization for ${updated.ipAddress} (${updated.proxyLabel}).`,
    accountCode: updated.associatedAccountLabel,
  });
  return updated;
}

export function removeServerIpEntry(idOrIp: string): boolean {
  const normalizedTarget = normalizeIpAddress(idOrIp);
  const before = cachedState.entries.length;
  cachedState.entries = cachedState.entries.filter(
    (e) => e.id !== idOrIp && e.ipAddress !== normalizedTarget
  );
  if (cachedState.entries.length !== before) {
    saveState(cachedState);
    return true;
  }
  return false;
}

export function evaluateIpAccess(params: {
  ipAddress: string;
  ipVersion: 'IPv4' | 'IPv6' | 'UNKNOWN';
  actorEmail: string;
  kind: 'LOGIN' | 'RESOURCE';
  resourcePath?: string;
  headers?: IncomingHttpHeaders;
}): {
  allowed: boolean;
  code?: 'US_RESIDENTS_ONLY' | 'IP_NOT_AUTHORIZED';
  isUsResident: boolean;
  countryCode: string;
  enforcementMode: IpEnforcementMode;
  reason: string;
  matchedEntry: ServerIpEntry | null;
  logEntry: ServerIpAccessLog | null;
} {
  const normalized = normalizeIpAddress(params.ipAddress);
  const now = new Date().toISOString();
  const geo = evaluateUsResidencyFromIp(normalized, params.headers);

  if (!geo.isUsResident) {
    const logEntry = appendLog({
      ipAddress: normalized || 'unknown',
      ipVersion: params.ipVersion,
      actorEmail: params.actorEmail,
      outcome: params.kind === 'LOGIN' ? 'LOGIN_REJECTED' : 'RESOURCE_BLOCKED',
      reason: geo.reason,
    });
    return {
      allowed: false,
      code: 'US_RESIDENTS_ONLY',
      isUsResident: false,
      countryCode: geo.countryCode,
      enforcementMode: cachedState.enforcementMode,
      reason: geo.reason,
      matchedEntry: null,
      logEntry,
    };
  }

  const matched = cachedState.entries.find((e) => e.ipAddress === normalized) || null;
  const hasEnforcedEntries = cachedState.entries.some((e) => e.enforceLoginRestriction && e.status === 'ACTIVE');

  if (matched && (matched.status === 'REVOKED' || matched.status === 'BLOCKED')) {
    matched.lastConnectionAt = now;
    matched.lastConnectionStatus = 'REJECTED';
    const reason = `IP ${normalized} is ${matched.status.toLowerCase()} in the Proxy / IP allowlist.`;
    const logEntry = appendLog({
      ipAddress: normalized || 'unknown',
      ipVersion: params.ipVersion,
      actorEmail: params.actorEmail,
      outcome: params.kind === 'LOGIN' ? 'LOGIN_REJECTED' : 'RESOURCE_BLOCKED',
      reason,
      accountCode: matched.associatedAccountLabel,
    });
    return {
      allowed: false,
      code: 'IP_NOT_AUTHORIZED',
      isUsResident: true,
      countryCode: geo.countryCode,
      enforcementMode: cachedState.enforcementMode,
      reason,
      matchedEntry: matched,
      logEntry,
    };
  }

  if (cachedState.enforcementMode === 'ENFORCE') {
    if (!matched || matched.status !== 'ACTIVE') {
      const reason = hasEnforcedEntries
        ? `Strict IP Allowlist blocked ${normalized} (${params.resourcePath || 'app login'}). IP is not on the active allowlist.`
        : `Strict IP Allowlist blocked ${normalized}: no active allowlist IP entries are configured.`;
      const logEntry = appendLog({
        ipAddress: normalized || 'unknown',
        ipVersion: params.ipVersion,
        actorEmail: params.actorEmail,
        outcome: params.kind === 'LOGIN' ? 'LOGIN_REJECTED' : 'RESOURCE_BLOCKED',
        reason,
      });
      return {
        allowed: false,
        code: 'IP_NOT_AUTHORIZED',
        isUsResident: true,
        countryCode: geo.countryCode,
        enforcementMode: cachedState.enforcementMode,
        reason,
        matchedEntry: matched,
        logEntry,
      };
    }
  }

  if (matched && matched.status === 'ACTIVE') {
    matched.lastConnectionAt = now;
    matched.lastConnectionStatus = 'ALLOWED';
    saveState(cachedState);
  }

  const reason = matched
    ? `Authorized via allowlist entry ${matched.ipAddress} (${matched.proxyLabel}) · ${geo.countryCode}.`
    : `Permitted in Monitor mode (${normalized} · ${geo.countryCode}).`;

  const logEntry =
    params.kind === 'LOGIN'
      ? appendLog({
          ipAddress: normalized || 'unknown',
          ipVersion: params.ipVersion,
          actorEmail: params.actorEmail,
          outcome: 'LOGIN_ALLOWED',
          reason,
          accountCode: matched?.associatedAccountLabel,
        })
      : null;

  return {
    allowed: true,
    isUsResident: true,
    countryCode: geo.countryCode,
    enforcementMode: cachedState.enforcementMode,
    reason,
    matchedEntry: matched,
    logEntry,
  };
}

export function enforceIpAllowlistMiddleware(req: AuthRequest, res: Response, next: NextFunction): void {
  const { ipAddress, ipVersion } = getTrustedClientIp(req);
  const actorEmail = req.user?.email || 'anonymous';
  const result = evaluateIpAccess({
    ipAddress,
    ipVersion,
    actorEmail,
    kind: 'RESOURCE',
    resourcePath: req.path,
    headers: req.headers,
  });

  if (!result.allowed) {
    res.status(403).json({
      error: result.reason,
      code: result.code || 'IP_NOT_AUTHORIZED',
      clientIp: ipAddress,
      ipVersion,
      countryCode: result.countryCode,
      isUsResident: result.isUsResident,
      enforcementMode: result.enforcementMode,
    });
    return;
  }

  next();
}

