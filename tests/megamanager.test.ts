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


