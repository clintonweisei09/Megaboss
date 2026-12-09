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
