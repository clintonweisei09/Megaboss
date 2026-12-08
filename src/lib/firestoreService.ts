import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  ADMIN_ONLY_ERROR_MESSAGE,
  isAuthorizedAdminEmail,
} from './accessControl.ts';
import { getVariedStarterTokenBalance } from './csvUtils.ts';
import { isSafeProfilePhotoUrl } from './imageUtils.ts';
import type {
  Advertisement,
  AdvertisementLocation,
  AdvertisementTemplate,
  AdvertiserAccount,
  ApprovalRequest,
  AuditLog,
  AutomationLog,
  AutomationTask,
  EmailConnection,
  IntegrationCredential,
  NotificationItem,
  UserProfile,
  VerificationRecord,
} from '../types/megamanager.ts';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function getTimestampSeconds(val: unknown): number {
  if (val && typeof val === 'object' && 'seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
    return (val as { seconds: number }).seconds;
  }
  return 0;
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message || '') : '';
  return (
    code === 'permission-denied' ||
    code === 'firestore/permission-denied' ||
    message.includes('Missing or insufficient permissions')
  );
}

function assertAuthorizedAdmin(): void {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !isAuthorizedAdminEmail(currentUser.email)) {
    throw new Error(ADMIN_ONLY_ERROR_MESSAGE);
  }
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<{ rulesPublishRequired: boolean }> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  const isAdminUser = isAuthorizedAdminEmail(email);
  const cleanName = (displayName || email.split('@')[0] || 'Subscriber').slice(0, 120);
  const userRef = doc(db, 'users', safeUid);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: safeUid,
        email: email.slice(0, 160),
        displayName: cleanName,
        role: isAdminUser ? 'super_admin' : 'subscriber',
        status: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (isAdminUser) {
      const existing = snap.data() as Partial<UserProfile>;
      if (existing.role !== 'super_admin' || existing.status !== 'ACTIVE' || existing.displayName !== cleanName) {
        await updateDoc(userRef, {
          displayName: cleanName,
          role: 'super_admin',
          status: 'ACTIVE',
          updatedAt: serverTimestamp(),
        });
      }
    }
    // Existing Subscriber profiles are strictly read-only and never modified on sign-in.
    return { rulesPublishRequired: false };
  } catch (err) {
    if (!isAdminUser) {
      // Allow read-only Subscribers to sign in cleanly even if legacy rules reject initial profile creation.
      console.warn('Subscriber profile sync skipped (read-only mode):', err);
      return { rulesPublishRequired: false };
    }
    if (isPermissionDeniedError(err)) {
      // Live Firestore rules on the external project still need publishing for adminmegaproads@gmail.com.
      return { rulesPublishRequired: true };
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

const DEFAULT_COLLECTION_LIMIT = 500;

export function subscribeCollection<T>(
  collectionName: string,
  ownerId: string,
  isBootstrappedAdmin: boolean,
  onData: (items: T[]) => void,
  onError?: (err: Error) => void,
  onAdminRulesSyncNeeded?: () => void
): Unsubscribe {
  const colRef = collection(db, collectionName);
  const filterField = collectionName === 'users' ? 'uid' : 'ownerId';
  let disposed = false;
  let activeUnsub: Unsubscribe = () => {};

  const mapAndEmit = (docs: Array<{ id: string; data: () => unknown }>) => {
    const rows = docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Record<string, unknown>),
      }) as Record<string, unknown>)
      .sort((a, b) => getTimestampSeconds(b.createdAt) - getTimestampSeconds(a.createdAt)) as T[];
    onData(rows);
  };

  const attachOwnerScoped = () => {
    if (disposed) return;
    const scopedQuery = query(
      colRef,
      where(filterField, '==', ownerId),
      limit(DEFAULT_COLLECTION_LIMIT)
    );
    activeUnsub = onSnapshot(
      scopedQuery,
      (snapshot) => mapAndEmit(snapshot.docs),
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, collectionName);
        } catch (e) {
          if (onError && e instanceof Error) onError(e);
        }
      }
    );
  };

  if (!isBootstrappedAdmin) {
    attachOwnerScoped();
  } else {
    const adminQuery = query(
      colRef,
      orderBy('createdAt', 'desc'),
      limit(DEFAULT_COLLECTION_LIMIT)
    );
    activeUnsub = onSnapshot(
      adminQuery,
      (snapshot) => mapAndEmit(snapshot.docs),
      (error) => {
        if (isPermissionDeniedError(error)) {
          // If live Firestore rules have not been published yet for the new admin email,
          // seamlessly fall back to owner-scoped listening and surface one clear rules-sync notice.
          activeUnsub();
          onAdminRulesSyncNeeded?.();
          attachOwnerScoped();
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, collectionName);
        } catch (e) {
          if (onError && e instanceof Error) onError(e);
        }
      }
    );
  }

  return () => {
    disposed = true;
    activeUnsub();
  };
}

export async function recordAuditLog(
  ownerId: string,
  actorUid: string,
  actorEmail: string,
  action: string,
  resourceType: string,
  resourceId: string,
  summary: string
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    await addDoc(collection(db, 'audit_logs'), {
      ownerId,
      actorUid,
      actorEmail: actorEmail.slice(0, 160),
      action: action.slice(0, 80),
      resourceType: resourceType.slice(0, 60),
      resourceId: resourceId.slice(0, 128),
      summary: summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'audit_logs');
  }
}

export async function addNotification(
  ownerId: string,
  title: string,
  message: string,
  severity: NotificationItem['severity'] = 'info'
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    await addDoc(collection(db, 'notifications'), {
      ownerId,
      title: title.slice(0, 120),
      message: message.slice(0, 400),
      severity,
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'notifications');
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  assertAuthorizedAdmin();
  try {
    await updateDoc(doc(db, 'notifications', id), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function createAdvertiserAccount(
  ownerId: string,
  actorEmail: string,
  payload: Omit<AdvertiserAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertAuthorizedAdmin();
  const cleanCode = payload.accountCode.trim().slice(0, 40);
  const cleanName = payload.advertiserName.trim().slice(0, 120);
  const cleanBiz = payload.businessIdentifier.trim().slice(0, 120);
  const cleanEmail = payload.email.trim().slice(0, 160);
  const cleanState = payload.primaryState.trim().slice(0, 2).toUpperCase();
  const cleanCity = payload.primaryCity.trim().slice(0, 80);
  const cleanZip = payload.targetZip.trim().slice(0, 10);

  if (!/^[a-zA-Z0-9_-]{3,40}$/.test(cleanCode)) {
    throw new Error('Unique Account ID must be 3-40 alphanumeric, hyphen, or underscore characters.');
  }
  if (cleanName.length < 2) {
    throw new Error('Advertiser Name must be at least 2 characters.');
  }
  if (cleanBiz.length < 2) {
    throw new Error('Business Identifier must be at least 2 characters.');
  }
  if (cleanEmail.length < 5 || !cleanEmail.includes('@')) {
    throw new Error('A valid Associated Email (at least 5 characters) is required.');
  }
  if (cleanState.length !== 2) {
    throw new Error('US State must be a 2-letter state code.');
  }
  if (cleanCity.length < 2) {
    throw new Error('City must be at least 2 characters.');
  }
  if (cleanZip.length < 5) {
    throw new Error('ZIP Code must be at least 5 characters.');
  }

  try {
    const tokenBalance =
      typeof payload.tokenBalance === 'number' && Number.isFinite(payload.tokenBalance)
        ? Math.max(0, Math.min(1000000, Math.round(payload.tokenBalance)))
        : getVariedStarterTokenBalance(cleanCode);
    const accountDoc: Record<string, unknown> = {
      ownerId,
      accountCode: cleanCode,
      advertiserName: cleanName,
      businessIdentifier: cleanBiz,
      email: cleanEmail,
      status: payload.status,
      verificationStatus: payload.verificationStatus,
      availabilityStatus: payload.availabilityStatus,
      primaryState: cleanState,
      primaryCity: cleanCity,
      targetZip: cleanZip,
      environment: payload.environment,
      tokenBalance,
      notes: (payload.notes || '').slice(0, 1000),
      lastSyncedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (payload.profileTokenPrefix) {
      accountDoc.profileTokenPrefix = payload.profileTokenPrefix.slice(0, 40);
    }
    if (typeof payload.mobileNumber === 'string' && payload.mobileNumber.trim()) {
      const cleanMobile = payload.mobileNumber.trim().slice(0, 24);
      if (/^[+0-9()\-\s]{7,24}$/.test(cleanMobile)) {
        accountDoc.mobileNumber = cleanMobile;
      }
    }
    if (
      typeof payload.age === 'number' &&
      Number.isInteger(payload.age) &&
      payload.age >= 18 &&
      payload.age <= 99
    ) {
      accountDoc.age = payload.age;
    }
    if (typeof payload.profilePhotoUrl === 'string' && payload.profilePhotoUrl.trim()) {
      const cleanPhoto = payload.profilePhotoUrl.trim();
      if (!isSafeProfilePhotoUrl(cleanPhoto)) {
        throw new Error('Profile photo must be a compressed JPG/PNG/WebP image under the Firestore size limit or an HTTPS URL.');
      }
      accountDoc.profilePhotoUrl = cleanPhoto;
    }

    const docRef = await addDoc(collection(db, 'advertiser_accounts'), accountDoc);
    try {
      await recordAuditLog(
        ownerId,
        ownerId,
        actorEmail,
        'CREATE_ACCOUNT',
        'advertiser_accounts',
        docRef.id,
        `Added authorized account ${cleanCode} (${cleanName}) [${payload.environment}] with ${tokenBalance} tokens.`
      );
    } catch (auditErr) {
      console.warn('Account saved, audit log entry skipped:', auditErr);
    }
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'advertiser_accounts');
  }
}

export async function updateAdvertiserAccount(
  id: string,
  ownerId: string,
  actorEmail: string,
  updates: Partial<AdvertiserAccount>
): Promise<void> {
  assertAuthorizedAdmin();
  const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (updates.advertiserName !== undefined) {
    const cleanName = updates.advertiserName.trim().slice(0, 120);
    if (cleanName.length < 2) {
      throw new Error('Advertiser Name must be at least 2 characters.');
    }
    allowed.advertiserName = cleanName;
  }
  if (updates.businessIdentifier !== undefined) {
    const cleanBiz = updates.businessIdentifier.trim().slice(0, 120);
    if (cleanBiz.length < 2) {
      throw new Error('Business Identifier must be at least 2 characters.');
    }
    allowed.businessIdentifier = cleanBiz;
  }
  if (updates.email !== undefined) {
    const cleanEmail = updates.email.trim().slice(0, 160);
    if (cleanEmail.length < 5 || !cleanEmail.includes('@')) {
      throw new Error('A valid Email Address (at least 5 characters) is required.');
    }
    allowed.email = cleanEmail;
  }
  if (updates.status !== undefined) allowed.status = updates.status;
  if (updates.verificationStatus !== undefined) allowed.verificationStatus = updates.verificationStatus;
  if (updates.availabilityStatus !== undefined) allowed.availabilityStatus = updates.availabilityStatus;
  if (updates.primaryState !== undefined) {
    const cleanState = updates.primaryState.trim().slice(0, 2).toUpperCase();
    if (cleanState.length !== 2) {
      throw new Error('US State must be a 2-letter state code.');
    }
    allowed.primaryState = cleanState;
  }
  if (updates.primaryCity !== undefined) {
    const cleanCity = updates.primaryCity.trim().slice(0, 80);
    if (cleanCity.length < 2) {
      throw new Error('City must be at least 2 characters.');
    }
    allowed.primaryCity = cleanCity;
  }
  if (updates.targetZip !== undefined) {
    const cleanZip = updates.targetZip.trim().slice(0, 10);
    if (cleanZip.length < 5) {
      throw new Error('ZIP Code must be at least 5 characters.');
    }
    allowed.targetZip = cleanZip;
  }
  if (updates.environment === 'production' || updates.environment === 'demo_sandbox') {
    allowed.environment = updates.environment;
  }
  if (updates.tokenBalance !== undefined) {
    allowed.tokenBalance = Math.max(0, Math.min(1000000, Math.round(updates.tokenBalance)));
  }
  if (updates.profileTokenPrefix !== undefined) {
    allowed.profileTokenPrefix = updates.profileTokenPrefix.slice(0, 40);
  }
  if (updates.mobileNumber !== undefined) {
    const cleanMobile = updates.mobileNumber
      .replace(/\./g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24);
    if (cleanMobile === '') {
      allowed.mobileNumber = deleteField();
    } else if (/^[+0-9()\-\s]{7,24}$/.test(cleanMobile)) {
      allowed.mobileNumber = cleanMobile;
    } else {
      throw new Error('Phone number must be 7-24 characters using digits, spaces, +, -, or parentheses.');
    }
  }
  if (updates.age !== undefined) {
    if (updates.age === null) {
      allowed.age = deleteField();
    } else if (Number.isInteger(updates.age) && updates.age >= 18 && updates.age <= 99) {
      allowed.age = updates.age;
    } else {
      throw new Error('Age must be a whole number between 18 and 99.');
    }
  }
  if (updates.profilePhotoUrl !== undefined) {
    const cleanPhoto = updates.profilePhotoUrl.trim();
    if (cleanPhoto === '') {
      allowed.profilePhotoUrl = deleteField();
    } else if (isSafeProfilePhotoUrl(cleanPhoto)) {
      allowed.profilePhotoUrl = cleanPhoto;
    } else {
      throw new Error('Profile photo must be a compressed JPG/PNG/WebP image under the Firestore size limit or an HTTPS URL.');
    }
  }
  if (updates.notes !== undefined) allowed.notes = updates.notes.slice(0, 1000);
  if (updates.lastSyncedAt !== undefined) allowed.lastSyncedAt = updates.lastSyncedAt.slice(0, 64);

  try {
    await updateDoc(doc(db, 'advertiser_accounts', id), allowed);
    try {
      await recordAuditLog(
        ownerId,
        ownerId,
        actorEmail,
        'UPDATE_ACCOUNT',
        'advertiser_accounts',
        id,
        `Updated account ${updates.accountCode || id} profile/status.`
      );
    } catch (auditErr) {
      console.warn('Account updated, audit log entry skipped:', auditErr);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `advertiser_accounts/${id}`);
  }
}

export async function deleteAdvertiserAccount(
  id: string,
  ownerId: string,
  actorEmail: string,
  accountCode: string
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    await deleteDoc(doc(db, 'advertiser_accounts', id));
    try {
      await recordAuditLog(
        ownerId,
        ownerId,
        actorEmail,
        'DELETE_ACCOUNT',
        'advertiser_accounts',
        id,
        `Removed account record ${accountCode}.`
      );
    } catch (auditErr) {
      console.warn('Account deleted, audit log entry skipped:', auditErr);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `advertiser_accounts/${id}`);
  }
}

export interface ReplaceDemoSandboxResult {
  sourceCount: number;
  createdCount: number;
  deletedCount: number;
  usedFallbackAllProd: boolean;
  failedCreates: string[];
  failedDeletes: string[];
}

/**
 * Permanently replaces all `demo_sandbox` advertiser accounts with the current
 * `production` active accounts (saved in Firestore under `environment: 'demo_sandbox'`).
 * Creates the new default demo records FIRST and only removes old demo records
 * once the new copies have succeeded without error so data is never lost mid-sync.
 */
export async function replaceDemoSandboxWithProductionAccounts(
  ownerId: string,
  actorEmail: string,
  allAccounts: AdvertiserAccount[],
  onProgress?: (done: number, total: number, phase: string) => void
): Promise<ReplaceDemoSandboxResult> {
  assertAuthorizedAdmin();

  const prodAccounts = allAccounts.filter((a) => a.environment === 'production');
  const activeProdAccounts = prodAccounts.filter((a) => a.status === 'ACTIVE');
  const usedFallbackAllProd = activeProdAccounts.length === 0 && prodAccounts.length > 0;
  const rawSources = activeProdAccounts.length > 0 ? activeProdAccounts : prodAccounts;

  // Deduplicate source accounts by accountCode (case-insensitive)
  const seenCodes = new Set<string>();
  const sources: AdvertiserAccount[] = [];
  for (const acc of rawSources) {
    const key = acc.accountCode.trim().toLowerCase();
    if (!key || seenCodes.has(key)) continue;
    seenCodes.add(key);
    sources.push(acc);
  }

  if (sources.length === 0) {
    throw new Error('No Production accounts found. Import or add at least one Production account first.');
  }

  const oldDemoAccounts = allAccounts.filter((a) => a.environment === 'demo_sandbox');
  const totalSteps = sources.length + oldDemoAccounts.length;
  let completed = 0;
  let createdCount = 0;
  let deletedCount = 0;
  const failedCreates: string[] = [];
  const failedDeletes: string[] = [];
  const CONCURRENCY = 4;

  // Phase 1: Permanently save each source Production account as an ACTIVE Demo Sandbox default
  for (let i = 0; i < sources.length; i += CONCURRENCY) {
    const chunk = sources.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (src) => {
        try {
          const cleanCode = src.accountCode.trim().slice(0, 40);
          const tokenBalance =
            typeof src.tokenBalance === 'number' && Number.isFinite(src.tokenBalance)
              ? Math.max(0, Math.min(1000000, Math.round(src.tokenBalance)))
              : getVariedStarterTokenBalance(cleanCode);

          const demoDoc: Record<string, unknown> = {
            ownerId,
            accountCode: cleanCode,
            advertiserName: src.advertiserName.trim().slice(0, 120),
            businessIdentifier: src.businessIdentifier.trim().slice(0, 120),
            email: src.email.trim().slice(0, 160),
            status: 'ACTIVE',
            verificationStatus:
              src.verificationStatus === 'VERIFIED_MANUAL' ? 'VERIFIED_MANUAL' : 'VERIFIED_MANUAL',
            availabilityStatus: 'AVAILABLE',
            primaryState: src.primaryState.trim().slice(0, 2).toUpperCase(),
            primaryCity: src.primaryCity.trim().slice(0, 80),
            targetZip: src.targetZip.trim().slice(0, 10),
            environment: 'demo_sandbox',
            tokenBalance,
            notes: (src.notes || 'Default Demo Sandbox account synced from active Production directory.').slice(0, 1000),
            lastSyncedAt: new Date().toISOString(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (src.profileTokenPrefix) {
            demoDoc.profileTokenPrefix = src.profileTokenPrefix.slice(0, 40);
          }
          if (typeof src.age === 'number' && Number.isInteger(src.age) && src.age >= 18 && src.age <= 99) {
            demoDoc.age = src.age;
          }
          if (typeof src.mobileNumber === 'string' && src.mobileNumber.trim()) {
            const cleanMobile = src.mobileNumber.replace(/\./g, '-').replace(/\s+/g, ' ').trim().slice(0, 24);
            if (/^[+0-9()\-\s]{7,24}$/.test(cleanMobile)) {
              demoDoc.mobileNumber = cleanMobile;
            }
          }
          if (typeof src.profilePhotoUrl === 'string' && src.profilePhotoUrl.trim() && isSafeProfilePhotoUrl(src.profilePhotoUrl)) {
            demoDoc.profilePhotoUrl = src.profilePhotoUrl.trim();
          }

          await addDoc(collection(db, 'advertiser_accounts'), demoDoc);
          createdCount += 1;
        } catch (err) {
          failedCreates.push(`${src.accountCode}: ${err instanceof Error ? err.message : 'Save failed'}`);
          if (isPermissionDeniedError(err)) {
            throw err;
          }
        } finally {
          completed += 1;
          onProgress?.(completed, totalSteps, 'Saving active Demo Sandbox defaults');
        }
      })
    );
  }

  // Phase 2: Only remove old Demo Sandbox accounts once all new replacements succeeded
  if (createdCount > 0 && failedCreates.length === 0 && oldDemoAccounts.length > 0) {
    for (let i = 0; i < oldDemoAccounts.length; i += CONCURRENCY) {
      const chunk = oldDemoAccounts.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map(async (oldAcc) => {
          try {
            await deleteDoc(doc(db, 'advertiser_accounts', oldAcc.id));
            deletedCount += 1;
          } catch (err) {
            failedDeletes.push(`${oldAcc.accountCode}: ${err instanceof Error ? err.message : 'Delete failed'}`);
          } finally {
            completed += 1;
            onProgress?.(completed, totalSteps, 'Removing replaced Demo Sandbox accounts');
          }
        })
      );
    }
  }

  try {
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      'REPLACE_DEMO_SANDBOX_DEFAULTS',
      'advertiser_accounts',
      'demo_sandbox',
      `Saved ${createdCount} active Production account(s) as permanent default Demo Sandbox accounts and removed ${deletedCount} older demo record(s).`
    );
  } catch (auditErr) {
    console.warn('Demo sandbox replaced, audit log entry skipped:', auditErr);
  }

  return {
    sourceCount: sources.length,
    createdCount,
    deletedCount,
    usedFallbackAllProd,
    failedCreates,
    failedDeletes,
  };
}

export async function createEmailConnection(
  ownerId: string,
  actorEmail: string,
  payload: Omit<EmailConnection, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertAuthorizedAdmin();
  try {
    const docRef = await addDoc(collection(db, 'email_connections'), {
      ownerId,
      email: payload.email.slice(0, 160),
      provider: 'google_gmail_oauth',
      connectionHealth: payload.connectionHealth,
      verificationStatus: payload.verificationStatus,
      confirmationMessageCount: payload.confirmationMessageCount,
      lastCheckedAt: payload.lastCheckedAt || new Date().toISOString(),
      environment: payload.environment,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      'CONNECT_GMAIL',
      'email_connections',
      docRef.id,
      `Connected authorized Gmail inbox ${payload.email}.`
    );
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'email_connections');
  }
}

export async function updateEmailConnection(
  id: string,
  updates: Partial<EmailConnection>
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.connectionHealth !== undefined) allowed.connectionHealth = updates.connectionHealth;
    if (updates.verificationStatus !== undefined) allowed.verificationStatus = updates.verificationStatus;
    if (updates.confirmationMessageCount !== undefined) allowed.confirmationMessageCount = updates.confirmationMessageCount;
    if (updates.lastCheckedAt !== undefined) allowed.lastCheckedAt = updates.lastCheckedAt;
    await updateDoc(doc(db, 'email_connections', id), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `email_connections/${id}`);
  }
}

export async function createAdvertisement(
  ownerId: string,
  actorEmail: string,
  payload: Omit<Advertisement, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertAuthorizedAdmin();
  try {
    const docRef = await addDoc(collection(db, 'advertisements'), {
      ownerId,
      title: payload.title.slice(0, 140),
      category: payload.category,
      description: payload.description.slice(0, 2000),
      accountId: payload.accountId,
      accountCode: payload.accountCode.slice(0, 40),
      targetState: payload.targetState.slice(0, 2).toUpperCase(),
      targetCity: payload.targetCity.slice(0, 80),
      targetZip: payload.targetZip.slice(0, 10),
      imageUrls: (payload.imageUrls || []).slice(0, 5),
      status: payload.status,
      publishMode: payload.publishMode,
      confirmationRef: (payload.confirmationRef || '').slice(0, 120),
      environment: payload.environment,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      'CREATE_AD',
      'advertisements',
      docRef.id,
      `Created advertisement draft "${payload.title}" for ${payload.accountCode}.`
    );
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'advertisements');
  }
}

export async function updateAdvertisement(
  id: string,
  ownerId: string,
  actorEmail: string,
  updates: Partial<Advertisement>
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) allowed.title = updates.title.slice(0, 140);
    if (updates.category !== undefined) allowed.category = updates.category;
    if (updates.description !== undefined) allowed.description = updates.description.slice(0, 2000);
    if (updates.targetState !== undefined) allowed.targetState = updates.targetState.slice(0, 2).toUpperCase();
    if (updates.targetCity !== undefined) allowed.targetCity = updates.targetCity.slice(0, 80);
    if (updates.targetZip !== undefined) allowed.targetZip = updates.targetZip.slice(0, 10);
    if (updates.imageUrls !== undefined) allowed.imageUrls = updates.imageUrls.slice(0, 5);
    if (updates.status !== undefined) allowed.status = updates.status;
    if (updates.publishMode !== undefined) allowed.publishMode = updates.publishMode;
    if (updates.confirmationRef !== undefined) allowed.confirmationRef = updates.confirmationRef.slice(0, 120);

    await updateDoc(doc(db, 'advertisements', id), allowed);
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      'UPDATE_AD',
      'advertisements',
      id,
      `Updated advertisement ${id} (status: ${updates.status || 'edited'}).`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `advertisements/${id}`);
  }
}

export async function deleteAdvertisement(id: string, ownerId: string, actorEmail: string): Promise<void> {
  assertAuthorizedAdmin();
  try {
    await deleteDoc(doc(db, 'advertisements', id));
    await recordAuditLog(ownerId, ownerId, actorEmail, 'DELETE_AD', 'advertisements', id, `Deleted advertisement ${id}.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `advertisements/${id}`);
  }
}

export async function createTemplate(
  ownerId: string,
  payload: Omit<AdvertisementTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertAuthorizedAdmin();
  try {
    const docRef = await addDoc(collection(db, 'advertisement_templates'), {
      ownerId,
      name: payload.name.slice(0, 100),
      category: payload.category,
      titleTemplate: payload.titleTemplate.slice(0, 140),
      descriptionTemplate: payload.descriptionTemplate.slice(0, 2000),
      defaultState: payload.defaultState.slice(0, 2).toUpperCase(),
      defaultCity: payload.defaultCity.slice(0, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'advertisement_templates');
  }
}

export async function createAdLocation(
  ownerId: string,
  actorEmail: string,
  payload: Omit<AdvertisementLocation, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertAuthorizedAdmin();
  try {
    const docRef = await addDoc(collection(db, 'advertisement_locations'), {
      ownerId,
      ...payload,
      stateCode: payload.stateCode.slice(0, 2).toUpperCase(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      'ASSIGN_LOCATION',
      'advertisement_locations',
      docRef.id,
      `Assigned campaign "${payload.campaignName}" to ${payload.city}, ${payload.stateCode} (${payload.zipCode}).`
    );
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'advertisement_locations');
  }
}

export async function deleteAdLocation(id: string): Promise<void> {
  assertAuthorizedAdmin();
  try {
    await deleteDoc(doc(db, 'advertisement_locations', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `advertisement_locations/${id}`);
  }
}

export async function submitApprovalRequest(
  ownerId: string,
  actorEmail: string,
  payload: Omit<ApprovalRequest, 'id' | 'ownerId' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertAuthorizedAdmin();
  try {
    const docRef = await addDoc(collection(db, 'approval_requests'), {
      ownerId,
      ...payload,
      status: 'PENDING',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      'SUBMIT_APPROVAL',
      'approval_requests',
      docRef.id,
      `Submitted ${payload.requestType} request for "${payload.targetTitle}".`
    );
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'approval_requests');
  }
}

export async function resolveApprovalRequest(
  id: string,
  ownerId: string,
  reviewerEmail: string,
  decision: 'APPROVED' | 'REJECTED',
  reviewNotes: string,
  confirmationEvidence?: string
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    await updateDoc(doc(db, 'approval_requests', id), {
      status: decision,
      reviewerEmail: reviewerEmail.slice(0, 160),
      reviewNotes: reviewNotes.slice(0, 500),
      confirmationEvidence: (confirmationEvidence || '').slice(0, 200),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      ownerId,
      ownerId,
      reviewerEmail,
      `APPROVAL_${decision}`,
      'approval_requests',
      id,
      `${decision} request ${id}: ${reviewNotes}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `approval_requests/${id}`);
  }
}

export async function createAutomationTask(
  ownerId: string,
  payload: Omit<AutomationTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertAuthorizedAdmin();
  try {
    const docRef = await addDoc(collection(db, 'automation_tasks'), {
      ownerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'automation_tasks');
  }
}

export async function updateAutomationTask(
  id: string,
  updates: Partial<AutomationTask>
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.status !== undefined) allowed.status = updates.status;
    if (updates.retryCount !== undefined) {
      allowed.retryCount = Math.max(0, Math.min(10, Math.round(updates.retryCount)));
    }
    if (updates.lastError !== undefined) allowed.lastError = updates.lastError.slice(0, 500);
    if (updates.scheduleCron !== undefined) allowed.scheduleCron = updates.scheduleCron.slice(0, 64);
    await updateDoc(doc(db, 'automation_tasks', id), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `automation_tasks/${id}`);
  }
}

export async function appendAutomationLog(
  ownerId: string,
  payload: Omit<AutomationLog, 'id' | 'ownerId' | 'createdAt'>
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    await addDoc(collection(db, 'automation_logs'), {
      ownerId,
      ...payload,
      message: payload.message.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'automation_logs');
  }
}

export async function saveIntegrationCredential(
  ownerId: string,
  actorEmail: string,
  payload: Omit<IntegrationCredential, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertAuthorizedAdmin();
  try {
    const docRef = await addDoc(collection(db, 'integration_credentials'), {
      ownerId,
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      'CREATE_TOKEN',
      'integration_credentials',
      docRef.id,
      `Created ${payload.tokenKind} "${payload.label}" (${payload.tokenPrefix}...).`
    );
    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'integration_credentials');
  }
}

export async function updateIntegrationCredential(
  id: string,
  ownerId: string,
  actorEmail: string,
  updates: Partial<IntegrationCredential>,
  actionLabel = 'UPDATE_TOKEN'
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.status !== undefined) allowed.status = updates.status;
    if (updates.health !== undefined) allowed.health = updates.health;
    if (updates.tokenPrefix !== undefined) allowed.tokenPrefix = updates.tokenPrefix;
    if (updates.tokenHash !== undefined) allowed.tokenHash = updates.tokenHash;
    if (updates.expiresAt !== undefined) allowed.expiresAt = updates.expiresAt;
    await updateDoc(doc(db, 'integration_credentials', id), allowed);
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      actionLabel,
      'integration_credentials',
      id,
      `${actionLabel} on credential ${id} (status: ${updates.status || 'updated'}).`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `integration_credentials/${id}`);
  }
}

export async function updateUserRole(
  targetUid: string,
  ownerId: string,
  actorEmail: string,
  _role: UserProfile['role'],
  status: UserProfile['status']
): Promise<void> {
  assertAuthorizedAdmin();
  const safeTargetUid = sanitizeId(targetUid);
  // Single-admin enforcement: other accounts always remain read-only 'subscriber'.
  const enforcedRole: UserProfile['role'] = 'subscriber';
  try {
    await updateDoc(doc(db, 'users', safeTargetUid), {
      role: enforcedRole,
      status,
      updatedAt: serverTimestamp(),
    });
    const adminRef = doc(db, 'admins', safeTargetUid);
    await deleteDoc(adminRef).catch(() => {});
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      'UPDATE_USER_STATUS',
      'users',
      safeTargetUid,
      `Updated subscriber ${safeTargetUid} status to ${status}.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${safeTargetUid}`);
  }
}

export async function createVerificationRecord(
  ownerId: string,
  actorEmail: string,
  payload: Omit<VerificationRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertAuthorizedAdmin();
  try {
    const isDemoSim = Boolean(payload.isDemoSimulated) && payload.environment === 'demo_sandbox';
    const docBody: Record<string, unknown> = {
      ownerId,
      accountId: payload.accountId,
      accountCode: payload.accountCode.slice(0, 40),
      verificationType: payload.verificationType,
      providerName: payload.providerName.slice(0, 80),
      ageConfirmed18Plus: Boolean(payload.ageConfirmed18Plus),
      isDemoSimulated: isDemoSim,
      status: payload.status,
      environment: payload.environment,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (payload.providerRefId) docBody.providerRefId = payload.providerRefId.slice(0, 128);
    if (payload.phoneMasked) docBody.phoneMasked = payload.phoneMasked.slice(0, 32);
    if (payload.kycDecisionNotes) docBody.kycDecisionNotes = payload.kycDecisionNotes.slice(0, 500);
    if (payload.reviewerEmail) docBody.reviewerEmail = payload.reviewerEmail.slice(0, 160);
    if (payload.expiresAt) docBody.expiresAt = payload.expiresAt.slice(0, 64);
    if (payload.verifiedAt) docBody.verifiedAt = payload.verifiedAt.slice(0, 64);
    if (payload.lastCheckedAt) docBody.lastCheckedAt = payload.lastCheckedAt.slice(0, 64);

    const docRef = await addDoc(collection(db, 'verification_records'), docBody);

    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      isDemoSim ? 'DEMO_SIMULATE_VERIFICATION' : 'CREATE_VERIFICATION',
      'verification_records',
      docRef.id,
      `${isDemoSim ? 'DEMO ONLY: Simulated' : 'Initiated'} ${payload.verificationType} verification (${payload.status}) for ${payload.accountCode}.`
    );

    if (payload.status === 'PENDING') {
      await addNotification(
        ownerId,
        `Verification Attention: ${payload.accountCode}`,
        `${payload.verificationType} check via ${payload.providerName} is PENDING.`,
        'info'
      );
    }

    return docRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'verification_records');
  }
}

export async function updateVerificationRecord(
  id: string,
  ownerId: string,
  actorEmail: string,
  updates: Partial<VerificationRecord>,
  actionLabel = 'UPDATE_VERIFICATION'
): Promise<void> {
  assertAuthorizedAdmin();
  try {
    const allowed: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.providerName !== undefined) allowed.providerName = updates.providerName.slice(0, 80);
    if (updates.providerRefId !== undefined) allowed.providerRefId = updates.providerRefId.slice(0, 128);
    if (updates.phoneMasked !== undefined) allowed.phoneMasked = updates.phoneMasked.slice(0, 32);
    if (updates.ageConfirmed18Plus !== undefined) allowed.ageConfirmed18Plus = Boolean(updates.ageConfirmed18Plus);
    if (updates.isDemoSimulated !== undefined) allowed.isDemoSimulated = Boolean(updates.isDemoSimulated);
    if (updates.kycDecisionNotes !== undefined) allowed.kycDecisionNotes = updates.kycDecisionNotes.slice(0, 500);
    if (updates.reviewerEmail !== undefined) allowed.reviewerEmail = updates.reviewerEmail.slice(0, 160);
    if (updates.status !== undefined) allowed.status = updates.status;
    if (updates.expiresAt !== undefined) allowed.expiresAt = updates.expiresAt.slice(0, 64);
    if (updates.verifiedAt !== undefined) allowed.verifiedAt = updates.verifiedAt.slice(0, 64);
    if (updates.lastCheckedAt !== undefined) allowed.lastCheckedAt = updates.lastCheckedAt.slice(0, 64);

    await updateDoc(doc(db, 'verification_records', id), allowed);
    await recordAuditLog(
      ownerId,
      ownerId,
      actorEmail,
      actionLabel,
      'verification_records',
      id,
      `${actionLabel} on verification ${id} (status: ${updates.status || 'updated'}).`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `verification_records/${id}`);
  }
}
