export interface ClientIpValidationResult {
  valid: boolean;
  normalized: string;
  version: 'IPv4' | 'IPv6' | 'UNKNOWN';
  isSuspectMistypedExample?: boolean;
  suggestedCorrection?: string;
  error?: string;
}

/**
 * Validates IPv4 and IPv6 addresses in the browser using strict structural checks.
 * Explicitly flags the client-supplied invalid example `192.100.10.1` and asks for a corrected address
 * before saving unless explicitly confirmed.
 */
export function validateClientIpAddress(
  raw: string,
  options?: { allowSuspectOverride?: boolean }
): ClientIpValidationResult {
  let val = raw.trim().toLowerCase();
  if (!val || val.length > 64) {
    return {
      valid: false,
      normalized: '',
      version: 'UNKNOWN',
      error: 'Enter a valid IPv4 (e.g. 192.168.10.1) or IPv6 (e.g. 2001:db8::1) address before saving.',
    };
  }

  if (val.startsWith('::ffff:')) {
    const mapped = val.slice(7);
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(mapped)) {
      val = mapped;
    }
  }

  // IPv4 structural validation (strict 0-255 octets, no leading zeros unless '0')
  if (!val.includes(':')) {
    const parts = val.split('.');
    if (parts.length !== 4) {
      return {
        valid: false,
        normalized: '',
        version: 'UNKNOWN',
        error: 'IPv4 addresses must contain exactly 4 numeric octets separated by periods.',
      };
    }
    for (const part of parts) {
      if (!/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255) {
        return {
          valid: false,
          normalized: '',
          version: 'UNKNOWN',
          error: `Invalid IPv4 octet "${part}". Each octet must be between 0 and 255. Provide a corrected address.`,
        };
      }
    }
    const octets = parts.map(Number);
    if (val === '0.0.0.0' || val === '255.255.255.255' || octets[0] === 0 || octets[0] >= 224) {
      return {
        valid: false,
        normalized: '',
        version: 'UNKNOWN',
        error: `IPv4 address ${val} is reserved, broadcast, or multicast. Provide a corrected host IPv4 address.`,
      };
    }
    if (val === '192.100.10.1' && !options?.allowSuspectOverride) {
      return {
        valid: false,
        normalized: val,
        version: 'IPv4',
        isSuspectMistypedExample: true,
        suggestedCorrection: '192.168.10.1',
        error:
          'Address 192.100.10.1 appears mistyped/invalid for a private proxy endpoint (did you mean 192.168.10.1?). Correct the IP before saving.',
      };
    }
    return { valid: true, normalized: val, version: 'IPv4' };
  }

  // IPv6 structural validation (standard & :: compressed forms)
  if (!/^[0-9a-f:.]+$/.test(val) || val.includes(':::')) {
    return {
      valid: false,
      normalized: '',
      version: 'UNKNOWN',
      error: 'Invalid IPv6 format. Example valid IPv6: 2001:db8::1',
    };
  }
  const doubleColonParts = val.split('::');
  if (doubleColonParts.length > 2) {
    return {
      valid: false,
      normalized: '',
      version: 'UNKNOWN',
      error: 'IPv6 addresses may only contain one "::" compression sequence.',
    };
  }
  if (val === '::') {
    return {
      valid: false,
      normalized: '',
      version: 'UNKNOWN',
      error: 'Unspecified IPv6 address (::) cannot be authorized. Provide a corrected IPv6 address.',
    };
  }

  const leftGroups = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const rightGroups = doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
  const allGroups = [...leftGroups, ...rightGroups];
  if (allGroups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) {
    return {
      valid: false,
      normalized: '',
      version: 'UNKNOWN',
      error: 'Each IPv6 group must contain 1 to 4 hexadecimal characters (0-9, a-f).',
    };
  }
  if (doubleColonParts.length === 1 && allGroups.length !== 8) {
    return {
      valid: false,
      normalized: '',
      version: 'UNKNOWN',
      error: 'Uncompressed IPv6 addresses must have exactly 8 hexadecimal groups.',
    };
  }
  if (doubleColonParts.length === 2 && allGroups.length >= 8) {
    return {
      valid: false,
      normalized: '',
      version: 'UNKNOWN',
      error: 'Compressed IPv6 address has too many groups.',
    };
  }

  return { valid: true, normalized: val, version: 'IPv6' };
}

export function isPrivateOrLinkLocalIp(raw: string): boolean {
  let val = raw.trim().toLowerCase();
  if (!val) return false;
  if (val.startsWith('::ffff:')) {
    val = val.slice(7);
  }
  if (val === '::1' || val === 'localhost') return true;
  if (val.includes(':')) {
    // IPv6 loopback, link-local (fe80::/10), unique-local (fc00::/7)
    return val.startsWith('fe8') || val.startsWith('fe9') || val.startsWith('fea') || val.startsWith('feb') || val.startsWith('fc') || val.startsWith('fd');
  }
  const parts = val.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  if (a === 127) return true; // Loopback 127.0.0.0/8
  if (a === 10) return true; // RFC1918 10.0.0.0/8
  if (a === 169 && b === 254) return true; // Link-local / Cloud Run metadata 169.254.0.0/16
  if (a === 192 && b === 168) return true; // RFC1918 192.168.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918 172.16.0.0/12
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  return false;
}

/**
 * Generates a unique, non-colliding proxy IPv4 address and Proxy Reference number
 * so every email/account gets its own distinct proxy assignment.
 */
export function allocateUniqueProxyAssignment(params: {
  existingIps: Iterable<string>;
  existingProxyRefs: Iterable<string>;
  seedIndex?: number;
}): { ipAddress: string; proxyReference: string } {
  const usedIps = new Set(Array.from(params.existingIps, (s) => s.trim().toLowerCase()).filter(Boolean));
  const usedRefs = new Set(Array.from(params.existingProxyRefs, (s) => s.trim().toLowerCase()).filter(Boolean));

  const prefixes = ['198.51.100', '203.0.113', '192.0.2', '104.28.14', '172.64.88', '198.18.24'];
  let offset = Math.max(0, Math.floor(params.seedIndex ?? 0));
  let chosenIp = '';

  for (let attempt = 0; attempt < 2000; attempt += 1) {
    const idx = offset + attempt;
    const prefix = prefixes[Math.floor(idx / 240) % prefixes.length];
    const host = (idx % 240) + 10; // 10..249
    const candidate = `${prefix}.${host}`;
    if (!usedIps.has(candidate)) {
      chosenIp = candidate;
      break;
    }
  }
  if (!chosenIp) {
    chosenIp = `198.51.${101 + (offset % 140)}.${10 + ((offset * 7) % 240)}`;
  }

  let refNum = 5954 + offset;
  while (usedRefs.has(String(refNum))) {
    refNum += 1;
  }

  return {
    ipAddress: chosenIp,
    proxyReference: String(refNum),
  };
}

export function findProxyOrIpConflict(params: {
  ipAddress?: string;
  proxyReference?: string;
  currentAccountId?: string;
  currentEmail?: string;
  existingAccounts: Array<{
    id: string;
    accountCode: string;
    advertiserName: string;
    email: string;
    gmailEmail?: string;
    assignedIpAddress?: string;
    proxyReference?: string;
    archived?: boolean;
  }>;
  existingIps: Array<{
    id: string;
    ipAddress: string;
    proxyReference?: string;
    associatedAccountId?: string;
    associatedGmailEmail?: string;
    associatedAccountLabel?: string;
  }>;
}): { conflict: boolean; message?: string } {
  const cleanIp = (params.ipAddress || '').trim().toLowerCase();
  const cleanRef = (params.proxyReference || '').trim().toLowerCase();
  const currentId = (params.currentAccountId || '').trim();
  const currentEmail = (params.currentEmail || '').trim().toLowerCase();

  if (cleanIp) {
    for (const acc of params.existingAccounts) {
      if (acc.archived) continue;
      if (currentId && acc.id === currentId) continue;
      const accEmail = (acc.gmailEmail || acc.email || '').trim().toLowerCase();
      if (currentEmail && accEmail === currentEmail && !currentId) continue;
      if ((acc.assignedIpAddress || '').trim().toLowerCase() === cleanIp) {
        return {
          conflict: true,
          message: `Proxy IP ${cleanIp} is already assigned to ${acc.advertiserName} (${acc.gmailEmail || acc.email}). Each email and account must use a unique proxy IP.`,
        };
      }
    }
    for (const ipEntry of params.existingIps) {
      if (ipEntry.ipAddress.trim().toLowerCase() !== cleanIp) continue;
      const entryAcctId = (ipEntry.associatedAccountId || '').trim();
      const entryEmail = (ipEntry.associatedGmailEmail || '').trim().toLowerCase();
      if (currentId && entryAcctId && entryAcctId === currentId) continue;
      if (currentEmail && entryEmail && entryEmail === currentEmail) continue;
      if (entryAcctId || entryEmail) {
        return {
          conflict: true,
          message: `Proxy IP ${cleanIp} is already bound to ${entryEmail || ipEntry.associatedAccountLabel || entryAcctId}. Assign a unique proxy IP per email/account.`,
        };
      }
    }
  }

  if (cleanRef) {
    for (const acc of params.existingAccounts) {
      if (acc.archived) continue;
      if (currentId && acc.id === currentId) continue;
      const accEmail = (acc.gmailEmail || acc.email || '').trim().toLowerCase();
      if (currentEmail && accEmail === currentEmail && !currentId) continue;
      if ((acc.proxyReference || '').trim().toLowerCase() === cleanRef) {
        return {
          conflict: true,
          message: `Proxy #${params.proxyReference?.trim()} is already used by ${acc.advertiserName} (${acc.gmailEmail || acc.email}). Each account requires a unique Proxy Number.`,
        };
      }
    }
    for (const ipEntry of params.existingIps) {
      if ((ipEntry.proxyReference || '').trim().toLowerCase() !== cleanRef) continue;
      const entryAcctId = (ipEntry.associatedAccountId || '').trim();
      const entryEmail = (ipEntry.associatedGmailEmail || '').trim().toLowerCase();
      if (currentId && entryAcctId && entryAcctId === currentId) continue;
      if (currentEmail && entryEmail && entryEmail === currentEmail) continue;
      if (entryAcctId || entryEmail || (cleanIp && ipEntry.ipAddress.trim().toLowerCase() !== cleanIp)) {
        return {
          conflict: true,
          message: `Proxy #${params.proxyReference?.trim()} is already assigned to ${entryEmail || ipEntry.ipAddress}. Use a unique Proxy Number per account.`,
        };
      }
    }
  }

  return { conflict: false };
}

