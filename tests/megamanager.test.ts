import { describe, expect, it } from 'vitest';
import {
  exportAccountsToCsv,
  getTargetEnvironments,
  MAX_CSV_FILE_BYTES,
  parseAccountsCsv,
  SAMPLE_ACCOUNTS_CSV,
} from '../src/lib/csvUtils.ts';
import { MAX_INPUT_FILE_BYTES } from '../src/lib/imageUtils.ts';
import type { AdvertiserAccount } from '../src/types/megamanager.ts';

describe('Account CSV import/export', () => {
  it('parses the bundled sample CSV cleanly', () => {
    const res = parseAccountsCsv(SAMPLE_ACCOUNTS_CSV);
    expect(res.errors).toEqual([]);
    expect(res.validRows).toHaveLength(2);
    expect(res.validRows[0]).toMatchObject({
      accountCode: 'MP-PROD-201',
      advertiserName: 'Aria Vance Studio',
      businessIdentifier: 'BIZ-NY-9021',
      email: 'aria.studio.ops@example.com',
      primaryState: 'NY',
      primaryCity: 'New York City',
      targetZip: '10019',
      tokenBalance: 48,
    });
  });

  it('round-trips quoted exportAccountsToCsv output without errors', () => {
    const sample: AdvertiserAccount[] = [
      {
        id: 'acct-1',
        ownerId: 'uid-1',
        accountCode: 'MP-RT-001',
        advertiserName: 'Vance, Luxe & Co.',
        businessIdentifier: 'BIZ-CA-8812',
        email: 'vance@example.com',
        mobileNumber: '+1 (310) 555-0199',
        status: 'ACTIVE',
        verificationStatus: 'VERIFIED_MANUAL',
        availabilityStatus: 'AVAILABLE',
        primaryState: 'CA',
        primaryCity: 'Los Angeles',
        targetZip: '90028',
        tokenBalance: 75,
        environment: 'production',
      },
    ];
    const exported = exportAccountsToCsv(sample);
    const parsed = parseAccountsCsv(`\uFEFF${exported}`, { fillMissingDefaults: false });
    expect(parsed.errors).toEqual([]);
    expect(parsed.validRows).toHaveLength(1);
    expect(parsed.validRows[0]).toMatchObject({
      accountCode: 'MP-RT-001',
      advertiserName: 'Vance, Luxe & Co.',
      email: 'vance@example.com',
      mobileNumber: '+1 (310) 555-0199',
      status: 'ACTIVE',
      verificationStatus: 'VERIFIED_MANUAL',
      availabilityStatus: 'AVAILABLE',
      primaryState: 'CA',
      primaryCity: 'Los Angeles',
      targetZip: '90028',
      tokenBalance: 75,
      environment: 'production',
    });
  });

  it('supports header aliases, full US state names, escaped quotes, semicolon delimiters, and 4-digit Northeast ZIPs', () => {
    const csv = [
      'Account ID;Full Name;Company ID;Email Address;Phone;Age;State;City;ZIP;Tokens;Notes',
      'MP-BOS-01;"Elena ""VIP"" Studio";BIZ-MA-10;elena@example.com;617-555-0122;27;Massachusetts;Boston;2116;"1,250";"VIP; verified onboarding"',
    ].join('\n');

    const res = parseAccountsCsv(csv, { fillMissingDefaults: false });
    expect(res.errors).toEqual([]);
    expect(res.detectedDelimiter).toBe(';');
    expect(res.validRows[0]).toMatchObject({
      accountCode: 'MP-BOS-01',
      advertiserName: 'Elena "VIP" Studio',
      businessIdentifier: 'BIZ-MA-10',
      email: 'elena@example.com',
      mobileNumber: '617-555-0122',
      age: 27,
      primaryState: 'MA',
      primaryCity: 'Boston',
      targetZip: '02116',
      tokenBalance: 1250,
      notes: 'VIP; verified onboarding',
    });
  });

  it('supports tab-separated spreadsheet pastes and auto-fills omitted columns when enabled', () => {
    const tsv = ['Name\tEmail\tCity', 'Maya Lin\tmaya.lin@example.com\tMiami'].join('\n');
    const res = parseAccountsCsv(tsv, { fillMissingDefaults: true });
    expect(res.errors).toEqual([]);
    expect(res.warnings?.length).toBeGreaterThan(0);
    expect(res.validRows).toHaveLength(1);
    expect(res.validRows[0].email).toBe('maya.lin@example.com');
    expect(res.validRows[0].advertiserName).toBe('Maya Lin');
    expect(res.validRows[0].primaryState).toBe('FL');
    expect(res.validRows[0].primaryCity).toBe('Miami');
    expect(res.validRows[0].targetZip).toMatch(/^\d{5}$/);
    expect(res.validRows[0].accountCode).toMatch(/^[a-zA-Z0-9_-]{3,40}$/);
  });

  it('rejects omitted required columns in strict mode', () => {
    const csv = 'email\nuser@example.com';
    const res = parseAccountsCsv(csv, { fillMissingDefaults: false });
    expect(res.validRows).toHaveLength(0);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('blocks prohibited credential columns even with spaces or underscores', () => {
    const csv = 'accountCode,email,Plaintext_Password\nMP-100,a@example.com,secret123';
    const res = parseAccountsCsv(csv);
    expect(res.validRows).toHaveLength(0);
    expect(res.errors[0]).toMatch(/Prohibited credential column/i);
  });

  it('reports invalid rows while keeping valid rows in the same batch', () => {
    const csv = [
      'email,age,mobileNumber',
      'valid@example.com,25,+14155550101',
      'not-an-email,25,+14155550102',
      'underage@example.com,16,+14155550103',
    ].join('\n');
    const res = parseAccountsCsv(csv);
    expect(res.validRows).toHaveLength(1);
    expect(res.validRows[0].email).toBe('valid@example.com');
    expect(res.errors).toHaveLength(2);
  });

  it('enforces 20 MB upload limits for CSV files and profile images', () => {
    expect(MAX_CSV_FILE_BYTES).toBe(20 * 1024 * 1024);
    expect(MAX_INPUT_FILE_BYTES).toBe(20 * 1024 * 1024);
  });

  it('resolves target environments for dual-environment default imports and single-environment overrides', () => {
    expect(getTargetEnvironments('both')).toEqual(['production', 'demo_sandbox']);
    expect(getTargetEnvironments('both', 'production')).toEqual(['production', 'demo_sandbox']);
    expect(getTargetEnvironments('production')).toEqual(['production']);
    expect(getTargetEnvironments('production', 'demo_sandbox')).toEqual(['demo_sandbox']);
    expect(getTargetEnvironments('demo_sandbox')).toEqual(['demo_sandbox']);
  });

  it('parses headerless email lists and multi-column headerless rows when auto-filling defaults', () => {
    const raw = [
      'alice@example.com',
      'bob@example.com,Bob Smith,212.555.0199,Miami,FL,33131',
    ].join('\n');
    const res = parseAccountsCsv(raw, { fillMissingDefaults: true });
    expect(res.errors).toEqual([]);
    expect(res.validRows).toHaveLength(2);
    expect(res.validRows[0].email).toBe('alice@example.com');
    expect(res.validRows[1]).toMatchObject({
      email: 'bob@example.com',
      advertiserName: 'Bob Smith',
      mobileNumber: '212-555-0199',
      primaryCity: 'Miami',
      primaryState: 'FL',
      targetZip: '33131',
    });
  });

  it('supports pipe-delimited rows, sanitizes messy account codes in default mode, and normalizes dotted phone numbers', () => {
    const pipeCsv = [
      'accountCode|email|mobileNumber|city|state',
      'VIP Studio #04!|studio.four@example.com|212.555.0148|New York City|NY',
    ].join('\n');
    const res = parseAccountsCsv(pipeCsv, { fillMissingDefaults: true });
    expect(res.errors).toEqual([]);
    expect(res.detectedDelimiter).toBe('|');
    expect(res.validRows).toHaveLength(1);
    expect(res.validRows[0].accountCode).toMatch(/^[a-zA-Z0-9_-]{3,40}$/);
    expect(res.validRows[0].mobileNumber).toBe('212-555-0148');

    const strict = parseAccountsCsv(pipeCsv, { fillMissingDefaults: false });
    expect(strict.validRows).toHaveLength(0);
    expect(strict.errors.length).toBeGreaterThan(0);
  });

  it('auto-detects email columns under custom/unrecognized headers, Google Contacts headers, and angle-bracket values', () => {
    const customHeaderCsv = [
      'Login,Full Name,City,State',
      '"Maya <maya.ops@gmail.com>",Maya Ops,Austin,TX',
      'mailto:liam@example.com,Liam Studio,Miami,FL',
    ].join('\n');
    const res1 = parseAccountsCsv(customHeaderCsv, { fillMissingDefaults: true });
    expect(res1.errors).toEqual([]);
    expect(res1.validRows).toHaveLength(2);
    expect(res1.validRows[0]).toMatchObject({ email: 'maya.ops@gmail.com', primaryCity: 'Austin', primaryState: 'TX' });
    expect(res1.validRows[1]).toMatchObject({ email: 'liam@example.com', primaryCity: 'Miami', primaryState: 'FL' });

    const googleContactsCsv = [
      'Name,E-mail 1 - Value,Phone 1 - Value',
      'Chloe Hart,chloe.hart@gmail.com,+1 305 555 0188',
    ].join('\n');
    const res2 = parseAccountsCsv(googleContactsCsv, { fillMissingDefaults: true });
    expect(res2.errors).toEqual([]);
    expect(res2.validRows).toHaveLength(1);
    expect(res2.validRows[0]).toMatchObject({
      advertiserName: 'Chloe Hart',
      email: 'chloe.hart@gmail.com',
      mobileNumber: '+1 305 555 0188',
    });
  });

  it('handles Excel sep= directive lines and report title preamble rows above headers', () => {
    const excelCsv = [
      'sep=;',
      'Advertiser Accounts Export 2026',
      'Account Name;Primary E-mail;City;State',
      'Nova Studio;nova@example.com;Chicago;IL',
    ].join('\r\n');
    const res = parseAccountsCsv(excelCsv, { fillMissingDefaults: true });
    expect(res.errors).toEqual([]);
    expect(res.detectedDelimiter).toBe(';');
    expect(res.validRows).toHaveLength(1);
    expect(res.validRows[0]).toMatchObject({
      advertiserName: 'Nova Studio',
      email: 'nova@example.com',
      primaryCity: 'Chicago',
      primaryState: 'IL',
    });
  });

  it('reports detected headers when no email exists and supports optional placeholder email generation', () => {
    const noEmailCsv = [
      'Advertiser,Phone,City,State',
      'Sienna Luxe,305-555-0192,Miami,FL',
    ].join('\n');
    const missing = parseAccountsCsv(noEmailCsv, { fillMissingDefaults: true });
    expect(missing.validRows).toHaveLength(0);
    expect(missing.missingEmailColumn).toBe(true);
    expect(missing.detectedRawHeaders).toEqual(['Advertiser', 'Phone', 'City', 'State']);
    expect(missing.errors[0]).toContain('"Advertiser"');

    const generated = parseAccountsCsv(noEmailCsv, {
      fillMissingDefaults: true,
      allowGeneratedEmail: true,
    });
    expect(generated.errors).toEqual([]);
    expect(generated.validRows).toHaveLength(1);
    expect(generated.validRows[0].email).toMatch(/@placeholder\.megamanager\.local$/);
    expect(generated.validRows[0].advertiserName).toBe('Sienna Luxe');
  });
});

import { validateClientIpAddress } from '../src/lib/ipValidation.ts';
import { revealSecret, sealSecret } from '../src/server/credentialVault.ts';
import {
  evaluateIpAccess,
  normalizeIpAddress,
  revokeServerIpEntry,
  syncAllowlistEntriesFromClient,
  upsertServerIpEntry,
  validateIpAddress,
} from '../src/server/ipAuthService.ts';
import {
  checkAndConsumeTokenRateLimit,
  clearTokenSecurityStateForTests,
  generateInternalToken,
  isServerTokenHashRevoked,
  revokeServerTokenHash,
  verifyInternalTokenWithPolicy,
} from '../src/server/services.ts';

describe('AES-256-GCM Credential Vault & Server IP Authorization', () => {
  it('seals and reveals passwords with aes-256-gcm and rejects tampered auth tags', () => {
    const sealed = sealSecret('MegaSecret#2026!');
    expect(sealed.algorithm).toBe('aes-256-gcm');
    expect(sealed.ciphertext).not.toContain('MegaSecret');
    expect(revealSecret(sealed)).toBe('MegaSecret#2026!');

    expect(() =>
      revealSecret({
        ...sealed,
        authTag: Buffer.alloc(16, 0).toString('base64'),
      })
    ).toThrow(/Unable to decrypt/i);
  });

  it('validates IPv4 and IPv6 strictly, strips ::ffff:, and flags 192.100.10.1 for correction', () => {
    expect(normalizeIpAddress('::ffff:203.0.113.45')).toBe('203.0.113.45');
    expect(validateIpAddress('198.51.100.10')).toMatchObject({
      valid: true,
      normalized: '198.51.100.10',
      version: 'IPv4',
    });
    expect(validateIpAddress('2001:db8::1')).toMatchObject({
      valid: true,
      normalized: '2001:db8::1',
      version: 'IPv6',
    });

    // Reject invalid, broadcast, unspecified, and multicast addresses
    expect(validateIpAddress('999.999.1.1').valid).toBe(false);
    expect(validateIpAddress('0.0.0.0').valid).toBe(false);
    expect(validateIpAddress('255.255.255.255').valid).toBe(false);
    expect(validateIpAddress('224.0.0.1').valid).toBe(false);
    expect(validateIpAddress('::').valid).toBe(false);

    // Client-supplied invalid example 192.100.10.1 must be flagged unless confirmed
    const serverSuspect = validateIpAddress('192.100.10.1');
    expect(serverSuspect.valid).toBe(false);
    expect(serverSuspect.warning).toContain('192.168.10.1');

    const clientSuspect = validateClientIpAddress('192.100.10.1');
    expect(clientSuspect.valid).toBe(false);
    expect(clientSuspect.isSuspectMistypedExample).toBe(true);
    expect(clientSuspect.suggestedCorrection).toBe('192.168.10.1');

    expect(validateClientIpAddress('192.168.10.1')).toMatchObject({
      valid: true,
      normalized: '192.168.10.1',
      version: 'IPv4',
    });
    expect(validateClientIpAddress('192.100.10.1', { allowSuspectOverride: true }).valid).toBe(true);
    expect(validateClientIpAddress('2001:db8:85a3::8a2e:370:7334')).toMatchObject({
      valid: true,
      version: 'IPv6',
    });
  });

  it('tracks proxy references, Gmail/Mega associations, allowlisted logins, and revocation', () => {
    syncAllowlistEntriesFromClient([]);
    expect(() =>
      upsertServerIpEntry(
        {
          ipAddress: '192.100.10.1',
          proxyLabel: 'Flagged Proxy',
          proxyReference: '5954',
        },
        'adminmegaproads@gmail.com'
      )
    ).toThrow(/192\.168\.10\.1/);

    const added = upsertServerIpEntry(
      {
        ipAddress: '192.168.10.1',
        proxyLabel: 'Test Office Static IP',
        proxyReference: '5954',
        associatedGmailId: 'gmail-1',
        associatedGmailEmail: 'ops@gmail.com',
        associatedAccountId: 'acct-1',
        associatedAccountLabel: 'MP-PROD-201',
        connectionStatus: 'ONLINE',
        status: 'ACTIVE',
        enforceLoginRestriction: true,
      },
      'adminmegaproads@gmail.com'
    );
    expect(added.ipVersion).toBe('IPv4');
    expect(added.proxyReference).toBe('5954');
    expect(added.associatedGmailEmail).toBe('ops@gmail.com');
    expect(added.connectionStatus).toBe('ONLINE');

    const allowed = evaluateIpAccess({
      ipAddress: '192.168.10.1',
      ipVersion: 'IPv4',
      actorEmail: 'adminmegaproads@gmail.com',
      kind: 'LOGIN',
    });
    expect(allowed.allowed).toBe(true);
    expect(allowed.logEntry?.outcome).toBe('LOGIN_ALLOWED');
    expect(allowed.matchedEntry?.lastConnectionStatus).toBe('ALLOWED');

    const revoked = revokeServerIpEntry(added.id, 'adminmegaproads@gmail.com');
    expect(revoked?.status).toBe('REVOKED');

    const blocked = evaluateIpAccess({
      ipAddress: '192.168.10.1',
      ipVersion: 'IPv4',
      actorEmail: 'adminmegaproads@gmail.com',
      kind: 'LOGIN',
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.logEntry?.outcome).toBe('LOGIN_REJECTED');

    syncAllowlistEntriesFromClient([]);
  });
});

describe('Token Management — Unlimited Validity, Scopes, Revocation, and Rate Limiting', () => {
  it('defaults to Never Expires tokens while supporting explicit day limits and custom future dates without breaking verification', () => {
    clearTokenSecurityStateForTests();

    const defaultToken = generateInternalToken();
    expect(defaultToken.expirationType).toBe('NEVER_EXPIRES');
    expect(defaultToken.neverExpires).toBe(true);
    expect(defaultToken.validityDays).toBeNull();
    expect(defaultToken.expiresAt).toBe('NEVER_EXPIRES');
    expect(defaultToken.plaintextTokenOnce).toMatch(/^mm_int_[0-9a-f]{48}$/);

    const explicitNinetyDays = generateInternalToken(90);
    expect(explicitNinetyDays.expirationType).toBe('DAYS');
    expect(explicitNinetyDays.neverExpires).toBe(false);
    expect(explicitNinetyDays.validityDays).toBe(90);

    const unlimited = generateInternalToken({
      expirationType: 'NEVER_EXPIRES',
      neverExpires: true,
      scopes: ['accounts:read', 'workflows:run'],
      rateLimitPerMin: 5,
    });
    expect(unlimited.expirationType).toBe('NEVER_EXPIRES');
    expect(unlimited.neverExpires).toBe(true);
    expect(unlimited.validityDays).toBeNull();
    expect(unlimited.expiresAt).toBe('NEVER_EXPIRES');
    expect(unlimited.rateLimitPerMin).toBe(5);

    const verified = verifyInternalTokenWithPolicy({
      candidate: unlimited.plaintextTokenOnce,
      expectedHash: unlimited.tokenHash,
      status: 'ACTIVE',
      expiresAt: unlimited.expiresAt,
      neverExpires: unlimited.neverExpires,
      scopes: unlimited.scopes,
      requiredScope: 'workflows:run',
      rateLimitPerMin: unlimited.rateLimitPerMin,
      bucketKey: 'test-unlimited-ok',
    });
    expect(verified.valid).toBe(true);
    expect(verified.outcome).toBe('ALLOWED');
    expect(verified.neverExpires).toBe(true);
    expect(verified.scopeAuthorized).toBe(true);

    // Reject missing scope even on valid Never Expires token
    const missingScope = verifyInternalTokenWithPolicy({
      candidate: unlimited.plaintextTokenOnce,
      expectedHash: unlimited.tokenHash,
      status: 'ACTIVE',
      expiresAt: unlimited.expiresAt,
      neverExpires: unlimited.neverExpires,
      scopes: unlimited.scopes,
      requiredScope: 'ip:audit',
      rateLimitPerMin: unlimited.rateLimitPerMin,
      bucketKey: 'test-unlimited-scope',
    });
    expect(missingScope.valid).toBe(false);
    expect(missingScope.outcome).toBe('REJECTED');
    expect(missingScope.scopeAuthorized).toBe(false);

    // Reject past custom expiration dates
    expect(() =>
      generateInternalToken({
        expirationType: 'CUSTOM_DATE',
        customExpiresAt: '2020-01-01',
      })
    ).toThrow(/in the future/i);

    clearTokenSecurityStateForTests();
  });

  it('enforces immediate server revocation and sliding-window API rate limits on Never Expires tokens', () => {
    clearTokenSecurityStateForTests();
    const unlimited = generateInternalToken({
      neverExpires: true,
      expirationType: 'NEVER_EXPIRES',
      scopes: ['accounts:read'],
      rateLimitPerMin: 2,
    });

    // Consume rate limit quota (limit = 2)
    expect(checkAndConsumeTokenRateLimit('bucket-rl', 2, 100000).allowed).toBe(true);
    expect(checkAndConsumeTokenRateLimit('bucket-rl', 2, 100500).allowed).toBe(true);
    const throttled = checkAndConsumeTokenRateLimit('bucket-rl', 2, 101000);
    expect(throttled.allowed).toBe(false);
    expect(throttled.retryAfterSeconds).toBeGreaterThan(0);

    // Verify policy throttling on token verification
    const first = verifyInternalTokenWithPolicy({
      candidate: unlimited.plaintextTokenOnce,
      expectedHash: unlimited.tokenHash,
      status: 'ACTIVE',
      expiresAt: 'NEVER_EXPIRES',
      neverExpires: true,
      scopes: unlimited.scopes,
      rateLimitPerMin: 1,
      bucketKey: 'verify-rl-bucket',
    });
    expect(first.valid).toBe(true);

    const second = verifyInternalTokenWithPolicy({
      candidate: unlimited.plaintextTokenOnce,
      expectedHash: unlimited.tokenHash,
      status: 'ACTIVE',
      expiresAt: 'NEVER_EXPIRES',
      neverExpires: true,
      scopes: unlimited.scopes,
      rateLimitPerMin: 1,
      bucketKey: 'verify-rl-bucket',
    });
    expect(second.valid).toBe(false);
    expect(second.outcome).toBe('RATE_LIMITED');

    // Immediate revocation blocks further use
    revokeServerTokenHash(unlimited.tokenHash);
    expect(isServerTokenHashRevoked(unlimited.tokenHash)).toBe(true);

    const afterRevoke = verifyInternalTokenWithPolicy({
      candidate: unlimited.plaintextTokenOnce,
      expectedHash: unlimited.tokenHash,
      status: 'ACTIVE',
      expiresAt: 'NEVER_EXPIRES',
      neverExpires: true,
      scopes: unlimited.scopes,
      rateLimitPerMin: 50,
      bucketKey: 'verify-revoke-bucket',
    });
    expect(afterRevoke.valid).toBe(false);
    expect(afterRevoke.outcome).toBe('REVOKED');

    clearTokenSecurityStateForTests();
  });
});

import { buildStarterWomenSeekMenAd } from '../src/lib/csvUtils.ts';
import {
  collectSecurityAlerts,
  isUrgentIpOutcome,
  isUrgentTokenOutcome,
} from '../src/lib/alertAudio.ts';
import {
  BULK_ONBOARDING_DAILY_LIMIT,
  clearBulkOnboardingQuotaForTests,
  consumeBulkOnboardingQuota,
  getBulkOnboardingQuotaStatus,
  prepareBulkOnboardingBatch,
} from '../src/server/services.ts';

describe('Bulk Authorized Onboarding (100/24h Quota) & WOMEN SEEK MEN Starter Ads', () => {
  it('enforces rolling 100 accounts per 24h limit and resets after 24 hours', () => {
    clearBulkOnboardingQuotaForTests();
    const baseMs = 1_780_000_000_000;
    expect(BULK_ONBOARDING_DAILY_LIMIT).toBe(100);

    const first = consumeBulkOnboardingQuota(60, baseMs);
    expect(first.allowed).toBe(true);
    expect(first.quota.usedLast24h).toBe(60);
    expect(first.quota.remainingToday).toBe(40);

    const overLimit = consumeBulkOnboardingQuota(41, baseMs + 1000);
    expect(overLimit.allowed).toBe(false);
    expect(overLimit.error).toMatch(/100 accounts per 24h/i);

    const exactRemaining = consumeBulkOnboardingQuota(40, baseMs + 2000);
    expect(exactRemaining.allowed).toBe(true);
    expect(exactRemaining.quota.remainingToday).toBe(0);

    // 24h + 1ms later, quota is replenished
    const afterDay = getBulkOnboardingQuotaStatus(baseMs + 24 * 60 * 60 * 1000 + 5000);
    expect(afterDay.usedLast24h).toBe(0);
    expect(afterDay.remainingToday).toBe(100);

    clearBulkOnboardingQuotaForTests();
  });

  it('prepares bulk onboarding items with NEVER_EXPIRES SHA-256 profile tokens and WOMEN SEEK MEN ads while rejecting invalid IPs', () => {
    clearBulkOnboardingQuotaForTests();
    const nowMs = 1_780_000_000_000;

    const result = prepareBulkOnboardingBatch(
      [
        {
          accountCode: 'MP-BULK-001',
          advertiserName: 'Aria Studio',
          email: 'aria.bulk@gmail.com',
          primaryState: 'NY',
          primaryCity: 'New York City',
          targetZip: '10019',
          ipAddress: '198.51.100.14',
          proxyReference: '5954',
        },
        {
          accountCode: 'MP-BULK-BADIP',
          advertiserName: 'Invalid IP Studio',
          email: 'badip@gmail.com',
          primaryState: 'FL',
          primaryCity: 'Miami',
          targetZip: '33131',
          ipAddress: '192.100.10.1',
          proxyReference: '5954',
        },
      ],
      { nowMs }
    );

    expect(result.ok).toBe(true);
    expect(result.accepted).toHaveLength(1);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].reason).toMatch(/192\.168\.10\.1/);

    const item = result.accepted[0];
    expect(item.profileToken.expirationType).toBe('NEVER_EXPIRES');
    expect(item.profileToken.neverExpires).toBe(true);
    expect(item.profileToken.plaintextTokenOnce).toMatch(/^mm_int_/);
    expect(item.starterAdDraft.category).toBe('WOMEN SEEK MEN');
    expect(result.quota.usedLast24h).toBe(1);

    const starter = buildStarterWomenSeekMenAd({
      accountId: 'acct-xyz',
      accountCode: 'MP-BULK-001',
      advertiserName: 'Aria Studio',
      primaryCity: 'New York City',
      primaryState: 'NY',
      targetZip: '10019',
      environment: 'production',
    });
    expect(starter.category).toBe('WOMEN SEEK MEN');
    expect(starter.accountId).toBe('acct-xyz');
    expect(starter.status).toBe('MANUAL_PUBLISH_REQUIRED');

    clearBulkOnboardingQuotaForTests();
  });
});

describe('Security & IP Enforcement Alert Collector', () => {
  it('identifies urgent IP/token outcomes and collects deduplicated alerts', () => {
    expect(isUrgentIpOutcome('LOGIN_REJECTED')).toBe(true);
    expect(isUrgentIpOutcome('RESOURCE_BLOCKED')).toBe(true);
    expect(isUrgentIpOutcome('IP_REVOKED')).toBe(true);
    expect(isUrgentIpOutcome('LOGIN_ALLOWED')).toBe(false);

    expect(isUrgentTokenOutcome('REVOKED')).toBe(true);
    expect(isUrgentTokenOutcome('RATE_LIMITED')).toBe(true);
    expect(isUrgentTokenOutcome('ALLOWED')).toBe(false);

    const alerts = collectSecurityAlerts({
      ipLogs: [
        {
          id: '1',
          ownerId: 'u1',
          ipAddress: '203.0.113.99',
          ipVersion: 'IPv4',
          actorEmail: 'unknown@example.com',
          outcome: 'LOGIN_REJECTED',
          reason: 'IP not on allowlist',
          recordedAt: '2026-12-09T01:00:00.000Z',
        },
        {
          id: '2',
          ownerId: 'u1',
          ipAddress: '198.51.100.14',
          ipVersion: 'IPv4',
          actorEmail: 'adminmegaproads@gmail.com',
          outcome: 'LOGIN_ALLOWED',
          reason: 'Allowed session',
          recordedAt: '2026-12-09T01:01:00.000Z',
        },
      ],
      tokenUsageLogs: [
        {
          id: 't1',
          ownerId: 'u1',
          tokenId: 'tok-1',
          tokenLabel: 'API Token 1',
          action: 'VERIFY_TOKEN',
          outcome: 'RATE_LIMITED',
          actorEmail: 'adminmegaproads@gmail.com',
          details: 'Exceeded 60 req/min',
          recordedAt: '2026-12-09T01:02:00.000Z',
        },
      ],
      notifications: [
        {
          id: 'n1',
          ownerId: 'u1',
          title: 'Urgent Block',
          message: 'Blocked unauthorized probe',
          severity: 'error',
          read: false,
          createdAt: '2026-12-09T01:03:00.000Z',
        },
      ],
      urgentOnly: true,
    });

    expect(alerts).toHaveLength(3);
    expect(alerts.map((a) => a.outcome)).toEqual(['ERROR', 'RATE_LIMITED', 'LOGIN_REJECTED']);
  });
});





