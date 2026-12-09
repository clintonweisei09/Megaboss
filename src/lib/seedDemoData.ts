import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import { ADMIN_ONLY_ERROR_MESSAGE, isAuthorizedAdminEmail } from './accessControl.ts';
import { isSafeProfilePhotoUrl } from './imageUtils.ts';
import { SAMPLE_ACCOUNT_RECORDS } from '../data/sampleAccounts.ts';

export const DEMO_ACCOUNT_RECORDS = SAMPLE_ACCOUNT_RECORDS;

async function assertCanSeedDemoRecords(_targetOwnerId: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    handleFirestoreError(
      new Error('Authentication required before seeding demo records.'),
      OperationType.WRITE,
      'demo_seed_batch'
    );
  }
  if (!currentUser.emailVerified || !isAuthorizedAdminEmail(currentUser.email)) {
    handleFirestoreError(
      new Error(ADMIN_ONLY_ERROR_MESSAGE),
      OperationType.WRITE,
      'demo_seed_batch'
    );
  }
}

async function getExistingOwnerDocs(
  collectionName: string,
  ownerId: string
): Promise<{ ids: Set<string>; accountCodeToId: Map<string, string> }> {
  try {
    const snap = await getDocs(
      query(collection(db, collectionName), where('ownerId', '==', ownerId), limit(500))
    );
    const ids = new Set<string>();
    const accountCodeToId = new Map<string, string>();
    snap.docs.forEach((d) => {
      ids.add(d.id);
      const data = d.data() as { accountCode?: unknown };
      if (typeof data.accountCode === 'string' && data.accountCode.length > 0) {
        accountCodeToId.set(data.accountCode, d.id);
      }
    });
    return { ids, accountCodeToId };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
  }
}

export async function seedTenAuthorizedDemoRecords(ownerId: string, actorEmail: string): Promise<void> {
  await assertCanSeedDemoRecords(ownerId);

  const nowIso = new Date().toISOString();
  const safeEmail = (actorEmail && actorEmail.trim().length >= 3 ? actorEmail.trim() : 'operator@example.com').slice(0, 160);
  const ns = ownerId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 12);
  const accDocId = (baseId: string) => `${ns}-${baseId}`;
  const adDocId = (baseId: string) => `${ns}-${baseId}`;

  // Batch 1: Prefer existing imported Production accounts (ACTIVE first) as permanent default Demo Sandbox records
  let ownerAccountsSnap;
  try {
    ownerAccountsSnap = await getDocs(
      query(collection(db, 'advertiser_accounts'), where('ownerId', '==', ownerId), limit(500))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'advertiser_accounts');
  }
  const existingIds = new Set<string>();
  const existingDemoCodes = new Set<string>();
  const resolvedAccountIdByCode = new Map<string, string>();
  const prodDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
  const legacyDemoStubIds: string[] = [];

  ownerAccountsSnap.docs.forEach((d) => {
    existingIds.add(d.id);
    const data = d.data() as Record<string, unknown>;
    const code = typeof data.accountCode === 'string' ? data.accountCode : '';
    const env = typeof data.environment === 'string' ? data.environment : '';
    if (code) {
      resolvedAccountIdByCode.set(code, d.id);
    }
    if (env === 'production') {
      prodDocs.push({ id: d.id, data });
    } else if (env === 'demo_sandbox') {
      if (code) existingDemoCodes.add(code.toLowerCase());
      if (code.startsWith('MP-DEMO-')) {
        legacyDemoStubIds.push(d.id);
      }
    }
  });

  const activeProdDocs = prodDocs.filter((p) => p.data.status === 'ACTIVE');
  const preferredProdDocs = activeProdDocs.length > 0 ? activeProdDocs : prodDocs;

  let activeBatch = writeBatch(db);
  let activeBatchOps = 0;
  let batch1Writes = 0;
  const flushBatch = async (force = false) => {
    if (activeBatchOps === 0 || (!force && activeBatchOps < 400)) return;
    try {
      await activeBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'advertiser_accounts');
    }
    activeBatch = writeBatch(db);
    activeBatchOps = 0;
  };

  if (preferredProdDocs.length > 0) {
    for (let idx = 0; idx < preferredProdDocs.length; idx += 1) {
      const { data } = preferredProdDocs[idx];
      const rawCode = String(data.accountCode || `MP-IMP-${idx + 1}`)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .slice(0, 40);
      const code = rawCode.length >= 3 ? rawCode : `MP-IMP-${idx + 1}`;
      if (existingDemoCodes.has(code.toLowerCase())) continue;
      existingDemoCodes.add(code.toLowerCase());
      const docRef = doc(collection(db, 'advertiser_accounts'));
      resolvedAccountIdByCode.set(code, docRef.id);
      const rawName = String(data.advertiserName || code).trim().slice(0, 120);
      const rawBiz = String(data.businessIdentifier || 'BIZ-NY-101').trim().slice(0, 120);
      const rawEmail = String(data.email || safeEmail).trim().slice(0, 160);
      const rawState = String(data.primaryState || 'NY').trim().replace(/[^a-zA-Z]/g, '').slice(0, 2).toUpperCase();
      const rawCity = String(data.primaryCity || 'New York City').trim().slice(0, 80);
      const rawZip = String(data.targetZip || '10019').trim().slice(0, 10);
      const tokenBalance =
        typeof data.tokenBalance === 'number' && Number.isFinite(data.tokenBalance)
          ? Math.max(0, Math.min(1000000, Math.round(data.tokenBalance)))
          : 30;
      const clone: Record<string, unknown> = {
        ownerId,
        accountCode: code,
        advertiserName: rawName.length >= 2 ? rawName : code,
        businessIdentifier: rawBiz.length >= 2 ? rawBiz : 'BIZ-NY-101',
        email: rawEmail.length >= 5 && rawEmail.includes('@') ? rawEmail : safeEmail,
        status: 'ACTIVE',
        verificationStatus: 'VERIFIED_MANUAL',
        availabilityStatus: 'AVAILABLE',
        primaryState: rawState.length === 2 ? rawState : 'NY',
        primaryCity: rawCity.length >= 2 ? rawCity : 'New York City',
        targetZip: rawZip.length >= 5 ? rawZip : '10019',
        environment: 'demo_sandbox',
        tokenBalance,
        notes: String(data.notes || 'Default Demo Sandbox account synced from active Production directory.').slice(0, 1000),
        lastSyncedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof data.profileTokenPrefix === 'string' && data.profileTokenPrefix) {
        clone.profileTokenPrefix = data.profileTokenPrefix.slice(0, 40);
      }
      if (typeof data.age === 'number' && Number.isInteger(data.age) && data.age >= 18 && data.age <= 99) {
        clone.age = data.age;
      }
      if (typeof data.mobileNumber === 'string' && data.mobileNumber.trim()) {
        const cleanMobile = data.mobileNumber.replace(/\./g, '-').replace(/\s+/g, ' ').trim().slice(0, 24);
        if (/^[+0-9()\-\s]{7,24}$/.test(cleanMobile)) {
          clone.mobileNumber = cleanMobile;
        }
      }
      if (typeof data.profilePhotoUrl === 'string' && isSafeProfilePhotoUrl(data.profilePhotoUrl)) {
        clone.profilePhotoUrl = data.profilePhotoUrl.trim();
      }
      activeBatch.set(docRef, clone);
      activeBatchOps += 1;
      batch1Writes += 1;
      await flushBatch();
    }

    // Commit all newly cloned accounts first before deleting legacy stubs
    await flushBatch(true);

    for (const stubId of legacyDemoStubIds) {
      activeBatch.delete(doc(db, 'advertiser_accounts', stubId));
      activeBatchOps += 1;
      batch1Writes += 1;
      await flushBatch();
    }
    await flushBatch(true);
  } else {
    for (const acc of DEMO_ACCOUNT_RECORDS) {
      const docId = accDocId(acc.id);
      if (existingIds.has(docId) || existingDemoCodes.has(acc.accountCode.toLowerCase())) {
        if (!resolvedAccountIdByCode.has(acc.accountCode)) {
          resolvedAccountIdByCode.set(acc.accountCode, docId);
        }
        continue;
      }
      resolvedAccountIdByCode.set(acc.accountCode, docId);
      activeBatch.set(doc(db, 'advertiser_accounts', docId), {
        ownerId,
        accountCode: acc.accountCode,
        advertiserName: acc.advertiserName,
        businessIdentifier: acc.businessIdentifier,
        email: acc.email,
        status: acc.status,
        verificationStatus: acc.verificationStatus,
        availabilityStatus: acc.availabilityStatus,
        primaryState: acc.primaryState,
        primaryCity: acc.primaryCity,
        targetZip: acc.targetZip,
        environment: 'demo_sandbox',
        tokenBalance: acc.tokenBalance,
        profileTokenPrefix: `mm_int_${acc.accountCode.toLowerCase()}`,
        notes: acc.notes,
        lastSyncedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      activeBatchOps += 1;
      batch1Writes += 1;
      await flushBatch();
    }
    await flushBatch(true);
  }

  const resolveAccountRefId = (accountCode: string, fallbackBaseId: string) =>
    resolvedAccountIdByCode.get(accountCode) || accDocId(fallbackBaseId);

  // Query existing IDs across dependent collections so re-seeding never violates immutable update rules
  const [
    existingAdsInfo,
    existingTemplatesInfo,
    existingLocationsInfo,
    existingEmailsInfo,
    existingTasksInfo,
    existingApprovalsInfo,
    existingCredsInfo,
    existingNotificationsInfo,
    existingVerificationsInfo,
  ] = await Promise.all([
    getExistingOwnerDocs('advertisements', ownerId),
    getExistingOwnerDocs('advertisement_templates', ownerId),
    getExistingOwnerDocs('advertisement_locations', ownerId),
    getExistingOwnerDocs('email_connections', ownerId),
    getExistingOwnerDocs('automation_tasks', ownerId),
    getExistingOwnerDocs('approval_requests', ownerId),
    getExistingOwnerDocs('integration_credentials', ownerId),
    getExistingOwnerDocs('notifications', ownerId),
    getExistingOwnerDocs('verification_records', ownerId),
  ]);

  const existingAds = existingAdsInfo.ids;
  const existingTemplates = existingTemplatesInfo.ids;
  const existingLocations = existingLocationsInfo.ids;
  const existingEmails = existingEmailsInfo.ids;
  const existingTasks = existingTasksInfo.ids;
  const existingApprovals = existingApprovalsInfo.ids;
  const existingCreds = existingCredsInfo.ids;
  const existingNotifications = existingNotificationsInfo.ids;
  const existingVerifications = existingVerificationsInfo.ids;

  const batch2 = writeBatch(db);
  let batch2Writes = 0;

  const demoAds = [
    {
      id: 'demo-ad-001',
      title: 'Midtown Evening Companion — Midtown East NYC',
      category: 'WOMEN SEEK MEN',
      description:
        'Refined dinner and social companion available in Midtown Manhattan. Verified adult advertiser. Please review schedule and message via authorized contact channel.',
      accountId: resolveAccountRefId('MP-DEMO-001', 'demo-acc-001'),
      accountCode: 'MP-DEMO-001',
      targetState: 'NY',
      targetCity: 'New York City',
      targetZip: '10019',
      status: 'PUBLISHED_CONFIRMED',
      publishMode: 'MANUAL_HANDOFF',
      confirmationRef: 'CONF-DEMO-NY-88412',
    },
    {
      id: 'demo-ad-002',
      title: 'West Hollywood Sunset Social — Private Inquiries',
      category: 'WOMEN SEEK MEN',
      description:
        'Available for upscale evening engagements in West Hollywood & Beverly Hills. All bookings confirmed directly with authorized advertiser desk.',
      accountId: resolveAccountRefId('MP-DEMO-002', 'demo-acc-002'),
      accountCode: 'MP-DEMO-002',
      targetState: 'CA',
      targetCity: 'Los Angeles',
      targetZip: '90069',
      status: 'MANUAL_PUBLISH_REQUIRED',
      publishMode: 'MANUAL_HANDOFF',
      confirmationRef: '',
    },
    {
      id: 'demo-ad-003',
      title: 'Brickell Waterfront Weekend Availability',
      category: 'WOMEN SEEK MEN',
      description:
        'Miami Brickell & South Beach independent companion. Clean, discreet, and verified adult advertiser listing awaiting final administrator sign-off.',
      accountId: resolveAccountRefId('MP-DEMO-003', 'demo-acc-003'),
      accountCode: 'MP-DEMO-003',
      targetState: 'FL',
      targetCity: 'Miami',
      targetZip: '33131',
      status: 'PENDING_APPROVAL',
      publishMode: 'MANUAL_HANDOFF',
      confirmationRef: '',
    },
    {
      id: 'demo-ad-004',
      title: 'Las Vegas Strip Executive Dinner & Events',
      category: 'WOMEN SEEK MEN',
      description:
        'Draft listing for Las Vegas weekend conventions and fine dining engagements. Ready for manual editorial review before submission.',
      accountId: resolveAccountRefId('MP-DEMO-006', 'demo-acc-006'),
      accountCode: 'MP-DEMO-006',
      targetState: 'NV',
      targetCity: 'Las Vegas',
      targetZip: '89109',
      status: 'DRAFT',
      publishMode: 'MANUAL_HANDOFF',
      confirmationRef: '',
    },
    {
      id: 'demo-ad-005',
      title: 'Seattle Downtown Arts & Dining Companion',
      category: 'WOMEN SEEK MEN',
      description:
        'Available in Downtown Seattle and Bellevue. Confirmed manual publish record on authorized adult directory.',
      accountId: resolveAccountRefId('MP-DEMO-008', 'demo-acc-008'),
      accountCode: 'MP-DEMO-008',
      targetState: 'WA',
      targetCity: 'Seattle',
      targetZip: '98101',
      status: 'PUBLISHED_CONFIRMED',
      publishMode: 'MANUAL_HANDOFF',
      confirmationRef: 'CONF-DEMO-WA-33910',
    },
  ];

  demoAds.forEach((ad) => {
    const docId = adDocId(ad.id);
    if (existingAds.has(docId)) return;
    batch2.set(doc(db, 'advertisements', docId), {
      ownerId,
      title: ad.title,
      category: ad.category,
      description: ad.description,
      accountId: ad.accountId,
      accountCode: ad.accountCode,
      targetState: ad.targetState,
      targetCity: ad.targetCity,
      targetZip: ad.targetZip,
      imageUrls: [],
      status: ad.status,
      publishMode: ad.publishMode,
      confirmationRef: ad.confirmationRef,
      environment: 'demo_sandbox',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  });

  const tplDocId = `${ns}-demo-tpl-001`;
  if (!existingTemplates.has(tplDocId)) {
    batch2.set(doc(db, 'advertisement_templates', tplDocId), {
      ownerId,
      name: 'Standard Metro Evening Template',
      category: 'WOMEN SEEK MEN',
      titleTemplate: '[City] Upscale Evening Companion — Verified Profile',
      descriptionTemplate:
        'Available for private dinner and social engagements in [City], [State]. Verified adult advertiser. Direct inquiries only.',
      defaultState: 'NY',
      defaultCity: 'New York City',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  }

  const demoLocations = [
    {
      id: 'demo-loc-001',
      campaignName: 'Northeast Flagship Metro',
      adId: adDocId('demo-ad-001'),
      accountId: resolveAccountRefId('MP-DEMO-001', 'demo-acc-001'),
      stateCode: 'NY',
      stateName: 'New York',
      city: 'New York City',
      zipCode: '10019',
      lat: 40.7651,
      lng: -73.9858,
      status: 'ACTIVE',
    },
    {
      id: 'demo-loc-002',
      campaignName: 'Southern California Coast',
      adId: adDocId('demo-ad-002'),
      accountId: resolveAccountRefId('MP-DEMO-002', 'demo-acc-002'),
      stateCode: 'CA',
      stateName: 'California',
      city: 'Los Angeles',
      zipCode: '90069',
      lat: 34.09,
      lng: -118.3617,
      status: 'ACTIVE',
    },
    {
      id: 'demo-loc-003',
      campaignName: 'South Florida Brickell',
      adId: adDocId('demo-ad-003'),
      accountId: resolveAccountRefId('MP-DEMO-003', 'demo-acc-003'),
      stateCode: 'FL',
      stateName: 'Florida',
      city: 'Miami',
      zipCode: '33131',
      lat: 25.7617,
      lng: -80.1918,
      status: 'SCHEDULED',
    },
    {
      id: 'demo-loc-004',
      campaignName: 'Pacific Northwest Core',
      adId: adDocId('demo-ad-005'),
      accountId: resolveAccountRefId('MP-DEMO-008', 'demo-acc-008'),
      stateCode: 'WA',
      stateName: 'Washington',
      city: 'Seattle',
      zipCode: '98101',
      lat: 47.6062,
      lng: -122.3321,
      status: 'ACTIVE',
    },
  ];

  demoLocations.forEach((loc) => {
    const docId = `${ns}-${loc.id}`;
    if (existingLocations.has(docId)) return;
    const { id: _locDocId, ...locFields } = loc;
    batch2.set(doc(db, 'advertisement_locations', docId), {
      ownerId,
      ...locFields,
      environment: 'demo_sandbox',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  });

  const emailDocId = `${ns}-demo-email-001`;
  if (!existingEmails.has(emailDocId)) {
    batch2.set(doc(db, 'email_connections', emailDocId), {
      ownerId,
      email: safeEmail,
      provider: 'google_gmail_oauth',
      connectionHealth: 'HEALTHY',
      verificationStatus: 'CONFIRMED',
      confirmationMessageCount: 4,
      lastCheckedAt: nowIso,
      environment: 'demo_sandbox',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  }

  const demoTasks = [
    {
      id: 'demo-task-001',
      name: 'Sync 10 Demo Advertiser Account Statuses',
      taskType: 'ACCOUNT_SYNC',
      targetId: resolveAccountRefId('MP-DEMO-001', 'demo-acc-001'),
      status: 'COMPLETED',
      scheduleCron: '0 */4 * * *',
      retryCount: 0,
      maxRetries: 3,
      requiresManualApproval: false,
    },
    {
      id: 'demo-task-002',
      name: 'Scan Authorized Gmail Inbox for Confirmations',
      taskType: 'GMAIL_CONFIRMATION_SCAN',
      targetId: `${ns}-demo-email-001`,
      status: 'QUEUED',
      scheduleCron: '*/30 * * * *',
      retryCount: 0,
      maxRetries: 3,
      requiresManualApproval: false,
    },
    {
      id: 'demo-task-003',
      name: 'Manual Publish Checkpoint — Brickell Weekend Ad',
      taskType: 'APPROVAL_DISPATCH',
      targetId: adDocId('demo-ad-003'),
      status: 'AWAITING_APPROVAL',
      scheduleCron: 'MANUAL',
      retryCount: 0,
      maxRetries: 1,
      requiresManualApproval: true,
    },
  ];

  demoTasks.forEach((t) => {
    const docId = `${ns}-${t.id}`;
    if (existingTasks.has(docId)) return;
    const { id: _taskDocId, ...taskFields } = t;
    batch2.set(doc(db, 'automation_tasks', docId), {
      ownerId,
      ...taskFields,
      environment: 'demo_sandbox',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  });

  const aprDocId = `${ns}-demo-apr-001`;
  if (!existingApprovals.has(aprDocId)) {
    batch2.set(doc(db, 'approval_requests', aprDocId), {
      ownerId,
      requestType: 'PUBLISH_AD',
      targetId: adDocId('demo-ad-003'),
      targetTitle: 'Brickell Waterfront Weekend Availability',
      accountCode: 'MP-DEMO-003',
      requestedByEmail: safeEmail,
      status: 'PENDING',
      environment: 'demo_sandbox',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  }

  const credGmailDocId = `${ns}-demo-cred-gmail`;
  if (!existingCreds.has(credGmailDocId)) {
    batch2.set(doc(db, 'integration_credentials', credGmailDocId), {
      ownerId,
      label: 'Google Workspace Gmail API (Official OAuth)',
      tokenKind: 'OFFICIAL_API_CREDENTIAL',
      provider: 'GMAIL_OAUTH',
      tokenPrefix: 'oauth2-gmail',
      tokenHash: 'managed-client-oauth-memory-session',
      status: 'ACTIVE',
      health: 'HEALTHY',
      scopes: ['gmail.readonly', 'gmail.send'],
      expiresAt: 'Session-Managed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  }

  const credMapsDocId = `${ns}-demo-cred-maps`;
  if (!existingCreds.has(credMapsDocId)) {
    batch2.set(doc(db, 'integration_credentials', credMapsDocId), {
      ownerId,
      label: 'Google Maps Platform (US Location Targeting)',
      tokenKind: 'OFFICIAL_API_CREDENTIAL',
      provider: 'GOOGLE_MAPS',
      tokenPrefix: 'gmp-maps-js',
      tokenHash: 'managed-vite-env-key',
      status: 'ACTIVE',
      health: 'HEALTHY',
      scopes: ['maps-javascript', 'places-new'],
      expiresAt: 'Project-Managed',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  }

  const credIntDocId = `${ns}-demo-cred-internal`;
  if (!existingCreds.has(credIntDocId)) {
    batch2.set(doc(db, 'integration_credentials', credIntDocId), {
      ownerId,
      label: 'MegaManager Internal Webhook Token (Demo)',
      tokenKind: 'INTERNAL_APP_TOKEN',
      provider: 'MEGAMANAGER_INTERNAL',
      tokenPrefix: 'mm_int_demo',
      tokenHash: 'sha256_demo_placeholder_rotate_before_prod',
      status: 'ACTIVE',
      health: 'HEALTHY',
      scopes: ['ad.draft:read', 'approval:notify'],
      expiresAt: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  }

  const notifDocId = `${ns}-demo-notif-001`;
  if (!existingNotifications.has(notifDocId)) {
    batch2.set(doc(db, 'notifications', notifDocId), {
      ownerId,
      title: '10 Authorized Demo Records Ready',
      message:
        'Demo Sandbox populated with 10 sample accounts, varied token balances, sample ads, US target zones, and 1 pending approval.',
      severity: 'info',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  }

  const futureDate = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
  const pastDate = new Date(Date.now() - 12 * 86400000).toISOString().slice(0, 10);
  const demoVerifications = [
    {
      id: 'demo-ver-001',
      accountId: resolveAccountRefId('MP-DEMO-001', 'demo-acc-001'),
      accountCode: 'MP-DEMO-001',
      verificationType: 'AGESMART_EU',
      providerName: 'AgeSmart.eu',
      providerRefId: 'ASM-DEMO-88101',
      ageConfirmed18Plus: true,
      status: 'COMPLETED',
      verifiedAt: nowIso,
      lastCheckedAt: nowIso,
      expiresAt: futureDate,
    },
    {
      id: 'demo-ver-002',
      accountId: resolveAccountRefId('MP-DEMO-002', 'demo-acc-002'),
      accountCode: 'MP-DEMO-002',
      verificationType: 'AGE_18',
      providerName: 'APPROVED_AGE_18_PROVIDER',
      providerRefId: 'AGE-DEMO-88102',
      ageConfirmed18Plus: true,
      status: 'COMPLETED',
      verifiedAt: nowIso,
      lastCheckedAt: nowIso,
      expiresAt: futureDate,
    },
    {
      id: 'demo-ver-003',
      accountId: resolveAccountRefId('MP-DEMO-003', 'demo-acc-003'),
      accountCode: 'MP-DEMO-003',
      verificationType: 'AGESMART_EU',
      providerName: 'AgeSmart.eu',
      providerRefId: 'ASM-DEMO-88103',
      ageConfirmed18Plus: true,
      status: 'COMPLETED',
      verifiedAt: nowIso,
      lastCheckedAt: nowIso,
      expiresAt: futureDate,
    },
    {
      id: 'demo-ver-004',
      accountId: resolveAccountRefId('MP-DEMO-006', 'demo-acc-006'),
      accountCode: 'MP-DEMO-006',
      verificationType: 'AGE_18',
      providerName: 'APPROVED_AGE_18_PROVIDER',
      providerRefId: 'AGE-DEMO-88106',
      ageConfirmed18Plus: true,
      status: 'COMPLETED',
      verifiedAt: nowIso,
      lastCheckedAt: nowIso,
      expiresAt: futureDate,
    },
    {
      id: 'demo-ver-005',
      accountId: resolveAccountRefId('MP-DEMO-008', 'demo-acc-008'),
      accountCode: 'MP-DEMO-008',
      verificationType: 'AGESMART_EU',
      providerName: 'AgeSmart.eu',
      providerRefId: 'ASM-DEMO-88108',
      ageConfirmed18Plus: true,
      status: 'COMPLETED',
      verifiedAt: nowIso,
      lastCheckedAt: nowIso,
      expiresAt: futureDate,
    },
    {
      id: 'demo-ver-006',
      accountId: resolveAccountRefId('MP-DEMO-001', 'demo-acc-001'),
      accountCode: 'MP-DEMO-001',
      verificationType: 'PHONE',
      providerName: 'TWILIO_VERIFY',
      providerRefId: 'VFDEMO001SMS',
      phoneMasked: '***-***-4410',
      ageConfirmed18Plus: true,
      status: 'COMPLETED',
      verifiedAt: nowIso,
      lastCheckedAt: nowIso,
    },
    {
      id: 'demo-ver-007',
      accountId: resolveAccountRefId('MP-DEMO-004', 'demo-acc-004'),
      accountCode: 'MP-DEMO-004',
      verificationType: 'PHONE',
      providerName: 'TWILIO_VERIFY',
      phoneMasked: '***-***-9022',
      ageConfirmed18Plus: false,
      status: 'PENDING',
      lastCheckedAt: nowIso,
    },
    {
      id: 'demo-ver-008',
      accountId: resolveAccountRefId('MP-DEMO-005', 'demo-acc-005'),
      accountCode: 'MP-DEMO-005',
      verificationType: 'KYC',
      providerName: 'AUTHORIZED_KYC_PROVIDER',
      providerRefId: 'KYC-DEMO-5505',
      ageConfirmed18Plus: false,
      kycDecisionNotes: 'Awaiting manual administrator compliance review.',
      status: 'PENDING',
      lastCheckedAt: nowIso,
    },
    {
      id: 'demo-ver-009',
      accountId: resolveAccountRefId('MP-DEMO-007', 'demo-acc-007'),
      accountCode: 'MP-DEMO-007',
      verificationType: 'IDENTITY',
      providerName: 'AUTHORIZED_IDENTITY_PROVIDER',
      providerRefId: 'IDV-DEMO-7707',
      ageConfirmed18Plus: false,
      status: 'EXPIRED',
      expiresAt: pastDate,
      lastCheckedAt: nowIso,
    },
    {
      id: 'demo-ver-010',
      accountId: resolveAccountRefId('MP-DEMO-009', 'demo-acc-009'),
      accountCode: 'MP-DEMO-009',
      verificationType: 'KYC',
      providerName: 'AUTHORIZED_KYC_PROVIDER',
      providerRefId: 'KYC-DEMO-9909',
      ageConfirmed18Plus: false,
      kycDecisionNotes: 'Business entity reference mismatch.',
      reviewerEmail: safeEmail,
      status: 'FAILED',
      lastCheckedAt: nowIso,
    },
  ];

  demoVerifications.forEach((v) => {
    const docId = `${ns}-${v.id}`;
    if (existingVerifications.has(docId)) return;
    const { id: _verDocId, ...verFields } = v;
    batch2.set(doc(db, 'verification_records', docId), {
      ownerId,
      ...verFields,
      isDemoSimulated: true,
      environment: 'demo_sandbox',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch2Writes += 1;
  });

  if (batch1Writes > 0 || batch2Writes > 0) {
    batch2.set(doc(collection(db, 'automation_logs')), {
      ownerId,
      taskId: `${ns}-demo-task-001`,
      taskName: 'Sync 10 Demo Advertiser Account Statuses',
      taskType: 'ACCOUNT_SYNC',
      level: 'SUCCESS',
      message: 'Verified metadata sync for 10 sample advertiser accounts (Demo Sandbox).',
      environment: 'demo_sandbox',
      createdAt: serverTimestamp(),
    });
    batch2.set(doc(collection(db, 'audit_logs')), {
      ownerId,
      actorUid: auth.currentUser?.uid || ownerId,
      actorEmail: safeEmail,
      action: 'SEED_DEMO_RECORDS',
      resourceType: 'advertiser_accounts',
      resourceId: 'MP-DEMO-001..010',
      summary: 'Initialized 10 sample advertiser account records with varied token balances in Demo Sandbox.',
      createdAt: serverTimestamp(),
    });
    batch2Writes += 2;
  }

  if (batch2Writes > 0) {
    try {
      await batch2.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'demo_seed_batch');
    }
  }
}
