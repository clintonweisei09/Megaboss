import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  AUTHORIZED_ADMIN_EMAIL,
  formatUserRoleLabel,
  isAuthorizedAdminEmail,
  normalizeUserRole,
} from './src/lib/accessControl.ts';

const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8'));

describe('Firestore Security Rules & Blueprint Invariants (Single-Admin Lock)', () => {
  it('enforces global default-deny catch-all rule', () => {
    expect(rulesContent).toContain('match /{document=**}');
    expect(rulesContent).toContain('allow read, write: if false;');
  });

  it('requires verified email on all authenticated operations', () => {
    expect(rulesContent).toContain('request.auth.token.email_verified == true');
  });

  it('authorizes exclusively verified adminmegaproads@gmail.com as admin with no legacy admin email', () => {
    expect(rulesContent).toContain("request.auth.token.email == 'adminmegaproads@gmail.com'");
    expect(rulesContent).not.toContain('clintonweisei02@gmail.com');
    expect(rulesContent).toContain('function isAuthorizedAdmin()');
    const superAdminBlock = rulesContent.slice(
      rulesContent.indexOf('function isSuperAdmin()'),
      rulesContent.indexOf('function isValidId(')
    );
    expect(superAdminBlock).not.toContain('get(');
    expect(superAdminBlock).not.toContain('exists(');
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const collections = Object.keys(blueprint.firestore).map((p) => p.split('/')[1]);
    for (const col of collections) {
      expect(rulesContent).toContain(`match /${col}/`);
    }
  });

  it('blocks shadow fields and plaintext password keys via strict keys().hasOnly', () => {
    expect(rulesContent).toContain('data.keys().hasOnly(');
    expect(rulesContent).not.toContain('plaintextPassword');
    expect(rulesContent).not.toContain('bypassedKyc');
  });

  it('enforces path ID hardening and temporal integrity', () => {
    expect(rulesContent).toContain('isValidId(');
    expect(rulesContent).toContain('incoming().createdAt == request.time');
    expect(rulesContent).toContain('incoming().updatedAt == request.time');
    expect(rulesContent).toContain('incoming().createdAt == existing().createdAt');
  });

  it('prevents list scraping and avoids get()/exists() in allow list blocks', () => {
    const listLines = rulesContent.split('\n').filter((line) => line.trim().startsWith('allow list:'));
    expect(listLines.length).toBeGreaterThanOrEqual(10);
    for (const line of listLines) {
      expect(line).not.toContain('get(');
      expect(line).not.toContain('exists(');
    }
  });

  it('keeps audit_logs and automation_logs append-only and admin-only on create', () => {
    const auditBlock = rulesContent.slice(
      rulesContent.indexOf('match /audit_logs/{auditId}'),
      rulesContent.indexOf('// Notifications')
    );
    expect(auditBlock).toContain('allow create: if isValidId(auditId) && isSuperAdmin()');
    expect(auditBlock).toContain('allow update, delete: if false;');

    const autoLogBlock = rulesContent.slice(
      rulesContent.indexOf('match /automation_logs/{logId}'),
      rulesContent.indexOf('// Integration credentials')
    );
    expect(autoLogBlock).toContain('allow create: if isValidId(logId) && isSuperAdmin()');
    expect(autoLogBlock).toContain('allow update, delete: if false;');
  });

  it('validates non-secret advertiser profile tokenBalance, profileTokenPrefix, and megaCredentialId in rules and blueprint', () => {
    expect(rulesContent).toContain("'tokenBalance'");
    expect(rulesContent).toContain("'profileTokenPrefix'");
    expect(rulesContent).toContain("'megaCredentialId'");
    const accountProps = blueprint.entities.AdvertiserAccount.properties;
    expect(accountProps.tokenBalance).toBeDefined();
    expect(accountProps.profileTokenPrefix).toBeDefined();
    expect(accountProps.megaCredentialId).toBeDefined();
  });

  it('restricts all user signup role assignment to read-only subscriber and blocks promotion of other users', () => {
    expect(blueprint.entities.UserProfile.properties.role.enum).toContain('subscriber');
    expect(rulesContent).toContain("data.role in ['super_admin', 'subscriber', 'admin', 'reviewer']");
    const usersBlock = rulesContent.slice(
      rulesContent.indexOf('match /users/{userId}'),
      rulesContent.indexOf('match /private/{docId}')
    );
    expect(usersBlock).toContain("incoming().role == 'subscriber' && incoming().status == 'ACTIVE'");
    expect(usersBlock).toContain('allow update: if isValidId(userId) && isSuperAdmin()');
    expect(usersBlock).toContain('allow delete: if isValidId(userId) && isSuperAdmin();');
  });

  it('isolates persisted Gmail OAuth tokens to adminmegaproads@gmail.com owner-private subcollection', () => {
    expect(rulesContent).toContain('function isValidUserPrivateOAuth(data, userId)');
    expect(rulesContent).toContain('match /private/{docId}');
    expect(rulesContent).toContain(
      "allow get: if isValidId(userId) && docId == 'gmail_oauth' && isOwner(userId) && isSuperAdmin();"
    );
    expect(rulesContent).toContain('allow list: if false;');
    expect(blueprint.entities.UserPrivateOAuth).toBeDefined();
    expect(blueprint.firestore['/users/{userId}/private/{docId}']).toBeDefined();
  });

  it('validates optional adult age (18..99), mobileNumber, and bounded profilePhotoUrl on advertiser_accounts', () => {
    expect(rulesContent).toContain("'age'");
    expect(rulesContent).toContain("'mobileNumber'");
    expect(rulesContent).toContain("'profilePhotoUrl'");
    expect(rulesContent).toContain('data.age >= 18 && data.age <= 99');
    expect(rulesContent).toContain('data.mobileNumber.size() <= 24');
    expect(rulesContent).toContain('data.profilePhotoUrl.size() <= 200000');
    const accountProps = blueprint.entities.AdvertiserAccount.properties;
    expect(accountProps.age).toEqual({ type: 'integer' });
    expect(accountProps.mobileNumber).toEqual({ type: 'string', maxLength: 24 });
    expect(accountProps.profilePhotoUrl).toEqual({ type: 'string', maxLength: 200000 });
  });

  it('locks site_metrics/global writes to adminmegaproads@gmail.com with no list scraping', () => {
    const metricsBlock = rulesContent.slice(rulesContent.indexOf('match /site_metrics/{metricId}'));
    expect(rulesContent).toContain('function isValidSiteMetrics(data)');
    expect(metricsBlock).toContain("allow get: if isValidId(metricId) && metricId == 'global' && isVerifiedUser();");
    expect(metricsBlock).toContain('allow list: if false;');
    expect(metricsBlock).toContain("allow create: if isValidId(metricId) && metricId == 'global' && isSuperAdmin()");
    expect(metricsBlock).toContain("allow update: if isValidId(metricId) && metricId == 'global' && isSuperAdmin()");
    expect(metricsBlock).toContain('allow delete: if isValidId(metricId) && isSuperAdmin();');
    expect(blueprint.entities.SiteMetrics).toBeDefined();
    expect(blueprint.firestore['/site_metrics/{metricId}']).toBeDefined();
  });

  it('restricts create, update, and delete on all operational collections exclusively to adminmegaproads@gmail.com', () => {
    const operationalCollections = [
      'advertiser_accounts',
      'email_connections',
      'advertisements',
      'advertisement_templates',
      'advertisement_locations',
      'automation_tasks',
      'integration_credentials',
      'approval_requests',
      'notifications',
      'verification_records',
      'gmail_accounts',
      'us_mail_accounts',
      'authorized_ips',
      'account_credentials',
      'automation_workflows',
    ];

    for (const col of operationalCollections) {
      const start = rulesContent.indexOf(`match /${col}/`);
      const nextMatch = rulesContent.indexOf('\n    match /', start + 1);
      const block = nextMatch === -1 ? rulesContent.slice(start) : rulesContent.slice(start, nextMatch);
      expect(block).toContain('&& isSuperAdmin() &&');
      expect(block).toMatch(/allow create: if isValidId\([a-zA-Z]+\) && isSuperAdmin\(\)/);
      expect(block).toMatch(/allow update: if isValidId\([a-zA-Z]+\) && isSuperAdmin\(\)/);
      expect(block).toMatch(/allow delete: if isValidId\([a-zA-Z]+\) && isSuperAdmin\(\);/);
      expect(block).toContain('incoming().ownerId == existing().ownerId');
      expect(block).toContain('incoming().createdAt == existing().createdAt');
    }

    const ipLogBlock = rulesContent.slice(
      rulesContent.indexOf('match /ip_access_logs/{logId}'),
      rulesContent.indexOf('match /account_credentials/{credentialId}')
    );
    expect(ipLogBlock).toContain('allow create: if isValidId(logId) && isSuperAdmin()');
    expect(ipLogBlock).toContain('allow update, delete: if false;');

    const credBlock = rulesContent.slice(
      rulesContent.indexOf('match /account_credentials/{credentialId}'),
      rulesContent.indexOf('match /automation_workflows/{workflowId}')
    );
    expect(credBlock).toContain('allow get: if isValidId(credentialId) && isSuperAdmin();');
    expect(credBlock).toContain('allow list: if isSuperAdmin();');
    expect(credBlock).toContain('isValidEncryptedCredential(incoming())');
    expect(rulesContent).toContain("data.algorithm == 'aes-256-gcm'");
  });

  it('enforces append-only immutability on automation_executions, token_revocations, and token_usage_logs plus proxy/unlimited-token schemas', () => {
    const appendOnlyCollections = [
      'automation_executions',
      'token_revocations',
      'token_usage_logs',
    ];
    for (const col of appendOnlyCollections) {
      const start = rulesContent.indexOf(`match /${col}/`);
      const nextMatch = rulesContent.indexOf('\n    match /', start + 1);
      const block = nextMatch === -1 ? rulesContent.slice(start) : rulesContent.slice(start, nextMatch);
      expect(block).toContain('&& isSuperAdmin() &&');
      expect(block).toContain('allow update, delete: if false;');
    }

    expect(rulesContent).toContain("'proxyReference'");
    expect(rulesContent).toContain("'associatedGmailEmail'");
    expect(rulesContent).toContain("'connectionStatus'");
    expect(rulesContent).toContain("'neverExpires'");
    expect(rulesContent).toContain("'NEVER_EXPIRES'");
    expect(rulesContent).toContain("'rateLimitPerMin'");

    expect(blueprint.entities.AutomationWorkflow).toBeDefined();
    expect(blueprint.entities.AutomationExecution).toBeDefined();
    expect(blueprint.entities.TokenRevocation).toBeDefined();
    expect(blueprint.entities.TokenUsageLog).toBeDefined();
    expect(blueprint.entities.AuthorizedIp.properties.proxyReference).toBeDefined();
    expect(blueprint.entities.IntegrationCredential.properties.neverExpires).toBeDefined();
  });

  it('enforces single-admin check and Subscriber role labels in accessControl helper', () => {
    expect(AUTHORIZED_ADMIN_EMAIL).toBe('adminmegaproads@gmail.com');
    expect(isAuthorizedAdminEmail('adminmegaproads@gmail.com')).toBe(true);
    expect(isAuthorizedAdminEmail('  AdminMegaProAds@Gmail.com ')).toBe(true);
    expect(isAuthorizedAdminEmail('shillahkerubo83@gmail.com')).toBe(false);
    expect(isAuthorizedAdminEmail('clintonweisei02@gmail.com')).toBe(false);
    expect(isAuthorizedAdminEmail(null)).toBe(false);

    expect(normalizeUserRole('adminmegaproads@gmail.com')).toBe('super_admin');
    expect(normalizeUserRole('other@gmail.com')).toBe('subscriber');

    expect(formatUserRoleLabel('super_admin', 'adminmegaproads@gmail.com')).toBe('Super Admin');
    expect(formatUserRoleLabel('reviewer', 'other@gmail.com')).toBe('Subscriber');
    expect(formatUserRoleLabel('admin', 'other@gmail.com')).toBe('Subscriber');
    expect(formatUserRoleLabel('subscriber', 'other@gmail.com')).toBe('Subscriber');
  });
});
