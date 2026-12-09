import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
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
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    const mapped = trimmed.slice(7);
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

export function getTrustedClientIp(req: Request): {
  ipAddress: string;
  ipVersion: 'IPv4' | 'IPv6' | 'UNKNOWN';
} {
  // Rely exclusively on Express req.ip (configured with trusted proxy count) + socket.remoteAddress,
  // never user-submitted headers or JSON body claims.
  const candidates = [req.ip, req.socket?.remoteAddress];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const check = validateIpAddress(candidate);
    if (check.valid) {
      return { ipAddress: check.normalized, ipVersion: check.version };
    }
  }
  return { ipAddress: '127.0.0.1', ipVersion: 'IPv4' };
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
  const existingIdx = cachedState.entries.findIndex(
    (e) => (input.id && e.id === input.id) || e.ipAddress === check.normalized
  );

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
}): {
  allowed: boolean;
  enforcementMode: IpEnforcementMode;
  reason: string;
  matchedEntry: ServerIpEntry | null;
  logEntry: ServerIpAccessLog | null;
} {
  const normalized = normalizeIpAddress(params.ipAddress);
  const now = new Date().toISOString();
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
    ? `Authorized via allowlist entry ${matched.ipAddress} (${matched.proxyLabel}).`
    : `Permitted in Monitor mode (${normalized}).`;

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
  });

  if (!result.allowed) {
    res.status(403).json({
      error: result.reason,
      code: 'IP_NOT_AUTHORIZED',
      clientIp: ipAddress,
      ipVersion,
      enforcementMode: result.enforcementMode,
    });
    return;
  }

  next();
}
