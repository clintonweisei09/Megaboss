import { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Save,
  RefreshCw,
  KeyRound,
  Copy,
  Check,
  Edit3,
  Camera,
  Trash2,
  RotateCcw,
  Phone,
  Upload,
  ExternalLink,
} from 'lucide-react';
import { StatusLabel } from './StatusLabel.tsx';
import { TokensBadge } from './TokensBadge.tsx';
import { US_STATES, getCitiesByState } from '../data/usLocations.ts';
import { apiFetch, isApiBackendConfigured, isBackendUnavailableError } from '../lib/apiClient.ts';
import { generateClientProfileToken } from '../lib/clientCredentialVault.ts';
import { getVariedStarterTokenBalance } from '../lib/csvUtils.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import {
  ADMIN_ONLY_ERROR_MESSAGE,
  ADMIN_RULES_PUBLISH_MESSAGE,
  AUTHORIZED_ADMIN_EMAIL,
  isFirestorePermissionError,
} from '../lib/accessControl.ts';
import {
  getAdvertiserInitials,
  isSafeProfilePhotoUrl,
  processProfilePhotoFile,
} from '../lib/imageUtils.ts';
import type {
  AccountStatus,
  Advertisement,
  AdvertisementLocation,
  AdvertiserAccount,
  AuditLog,
  AvailabilityStatus,
  EnvironmentMode,
  IntegrationCredential,
  VerificationRecord,
  VerificationStatus,
} from '../types/megamanager.ts';

interface AccountDetailDrawerProps {
  account: AdvertiserAccount | null;
  advertisements: Advertisement[];
  locations: AdvertisementLocation[];
  auditLogs: AuditLog[];
  verifications?: VerificationRecord[];
  readOnly?: boolean;
  ephemeralPlaintextToken?: string;
  onProfileTokenGenerated?: (accountId: string, plaintextToken: string, tokenPrefix: string) => void;
  onSaveProfileTokenCredential?: (
    payload: Omit<IntegrationCredential, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onCreateStarterAd?: (account: AdvertiserAccount) => Promise<string>;
  onEditAd?: (ad: Advertisement) => void;
  onClose: () => void;
  onSaveUpdates: (id: string, updates: Partial<AdvertiserAccount>) => Promise<void>;
  onCopyFirestoreRules?: () => Promise<void> | void;
  firebaseRulesUrl?: string;
  onNotify?: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function formatFirestoreTime(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') return new Date(ts).toLocaleString();
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  return 'Recorded';
}

function formatReadableError(err: unknown, readOnly: boolean): string {
  if (isFirestorePermissionError(err)) {
    return readOnly ? ADMIN_ONLY_ERROR_MESSAGE : ADMIN_RULES_PUBLISH_MESSAGE;
  }
  const raw = err instanceof Error ? err.message : 'Unable to save account updates.';
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed.error) {
      return parsed.error;
    }
  } catch {
    // Plain message
  }
  return raw;
}

export function AccountDetailDrawer({
  account,
  advertisements,
  locations,
  auditLogs,
  verifications = [],
  readOnly = false,
  ephemeralPlaintextToken,
  onProfileTokenGenerated,
  onSaveProfileTokenCredential,
  onCreateStarterAd,
  onEditAd,
  onClose,
  onSaveUpdates,
  onCopyFirestoreRules,
  firebaseRulesUrl,
  onNotify,
}: AccountDetailDrawerProps) {
  const initialTokens = account
    ? account.tokenBalance ?? getVariedStarterTokenBalance(account.accountCode)
    : getVariedStarterTokenBalance(0);

  const [advertiserName, setAdvertiserName] = useState(account?.advertiserName || '');
  const [businessIdentifier, setBusinessIdentifier] = useState(account?.businessIdentifier || '');
  const [email, setEmail] = useState(account?.email || '');
  const [mobileNumber, setMobileNumber] = useState(account?.mobileNumber || '');
  const [ageInput, setAgeInput] = useState(
    typeof account?.age === 'number' && Number.isFinite(account.age) ? String(account.age) : ''
  );
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(account?.profilePhotoUrl || '');
  const [primaryState, setPrimaryState] = useState(account?.primaryState || 'NY');
  const [primaryCity, setPrimaryCity] = useState(account?.primaryCity || '');
  const [targetZip, setTargetZip] = useState(account?.targetZip || '');
  const [environment, setEnvironment] = useState<EnvironmentMode>(account?.environment || 'production');
  const [status, setStatus] = useState<AccountStatus>(account?.status || 'PENDING_VERIFICATION');
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>(
    account?.verificationStatus || 'PENDING_CONFIRMATION'
  );
  const [availabilityStatus, setAvailabilityStatus] = useState<AvailabilityStatus>(
    account?.availabilityStatus || 'PAUSED'
  );
  const [tokenBalance, setTokenBalance] = useState<number>(initialTokens);
  const [notes, setNotes] = useState(account?.notes || '');

  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNeedsRulesPublish, setFormNeedsRulesPublish] = useState(false);
  const [copiedRulesInline, setCopiedRulesInline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedAdId, setCopiedAdId] = useState<string | null>(null);
  const [creatingStarterAd, setCreatingStarterAd] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const stateCities = useMemo(() => getCitiesByState(primaryState), [primaryState]);

  if (!account) return null;

  const assignedAds = advertisements.filter((ad) => ad.accountId === account.id);
  const targetLocs = locations.filter((loc) => loc.accountId === account.id);
  const accountVerifications = verifications.filter((v) => v.accountId === account.id);
  const matchedPhone = accountVerifications.find((v) => v.phoneMasked)?.phoneMasked;
  const accountLogs = auditLogs.filter(
    (log) => log.resourceId === account.id || log.summary.includes(account.accountCode)
  );

  const savedAgeStr =
    typeof account.age === 'number' && Number.isFinite(account.age) ? String(account.age) : '';
  const isDirty =
    advertiserName.trim() !== account.advertiserName ||
    businessIdentifier.trim() !== account.businessIdentifier ||
    email.trim() !== account.email ||
    mobileNumber.trim() !== (account.mobileNumber || '') ||
    ageInput.trim() !== savedAgeStr ||
    profilePhotoUrl !== (account.profilePhotoUrl || '') ||
    primaryState !== account.primaryState ||
    primaryCity.trim() !== account.primaryCity ||
    targetZip.trim() !== account.targetZip ||
    environment !== account.environment ||
    status !== account.status ||
    verificationStatus !== account.verificationStatus ||
    availabilityStatus !== account.availabilityStatus ||
    Number(tokenBalance) !== initialTokens ||
    notes !== (account.notes || '');

  const hasValidPhoto = isSafeProfilePhotoUrl(profilePhotoUrl);

  const handleReset = () => {
    setAdvertiserName(account.advertiserName);
    setBusinessIdentifier(account.businessIdentifier);
    setEmail(account.email);
    setMobileNumber(account.mobileNumber || '');
    setAgeInput(savedAgeStr);
    setProfilePhotoUrl(account.profilePhotoUrl || '');
    setPrimaryState(account.primaryState);
    setPrimaryCity(account.primaryCity);
    setTargetZip(account.targetZip);
    setEnvironment(account.environment);
    setStatus(account.status);
    setVerificationStatus(account.verificationStatus);
    setAvailabilityStatus(account.availabilityStatus);
    setTokenBalance(initialTokens);
    setNotes(account.notes || '');
    setPhotoError(null);
    setFormError(null);
    setFormNeedsRulesPublish(false);
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const handleStateSelect = (nextState: string) => {
    setPrimaryState(nextState);
    const cities = getCitiesByState(nextState);
    if (cities.length > 0) {
      setPrimaryCity(cities[0].name);
      if (cities[0].zipCodes[0]) {
        setTargetZip(cities[0].zipCodes[0]);
      }
    }
  };

  const handlePhotoFileChange = async (file: File | null | undefined) => {
    if (!file || readOnly) return;
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const processedDataUrl = await processProfilePhotoFile(file);
      setProfilePhotoUrl(processedDataUrl);
      onNotify?.(
        'Photo Ready',
        'Profile picture optimized for upload. Click "Save Profile" to apply.',
        'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process image file.';
      setPhotoError(msg);
      onNotify?.('Image Upload Error', msg, 'error');
    } finally {
      setPhotoBusy(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    if (readOnly) {
      onNotify?.('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setFormError(null);
    setFormNeedsRulesPublish(false);

    const cleanName = advertiserName.trim();
    const cleanBiz = businessIdentifier.trim();
    const cleanEmail = email.trim();
    const cleanMobile = mobileNumber.replace(/\./g, '-').replace(/\s+/g, ' ').trim();
    const cleanCity = primaryCity.trim();
    const cleanZip = targetZip.trim();
    const cleanAge = ageInput.trim();

    if (cleanName.length < 2) {
      setFormError('Advertiser Name must be at least 2 characters.');
      return;
    }
    if (cleanBiz.length < 2) {
      setFormError('Business Identifier must be at least 2 characters.');
      return;
    }
    if (cleanEmail.length < 5 || !cleanEmail.includes('@')) {
      setFormError('Please enter a valid Email Address.');
      return;
    }
    if (cleanMobile !== '' && !/^[+0-9()\-\s]{7,24}$/.test(cleanMobile)) {
      setFormError('Phone number must be 7-24 characters using digits, spaces, +, -, or parentheses.');
      return;
    }

    let parsedAge: number | null | undefined = undefined;
    if (cleanAge === '') {
      if (typeof account.age === 'number') {
        parsedAge = null;
      }
    } else {
      const num = Number(cleanAge);
      if (!Number.isInteger(num) || num < 18 || num > 99) {
        setFormError('Age must be a whole number between 18 and 99.');
        return;
      }
      parsedAge = num;
    }

    if (!/^[A-Z]{2}$/.test(primaryState)) {
      setFormError('US State must be a 2-letter code.');
      return;
    }
    if (cleanCity.length < 2) {
      setFormError('City must be at least 2 characters.');
      return;
    }
    if (!/^\d{5}(-\d{4})?$/.test(cleanZip)) {
      setFormError('ZIP Code must be a valid 5-digit (or ZIP+4) US code.');
      return;
    }

    setSaving(true);
    try {
      const parsed = Number(tokenBalance);
      const clampedBalance = Number.isFinite(parsed)
        ? Math.max(0, Math.min(1000000, Math.round(parsed)))
        : 0;

      const cleanPhoto = profilePhotoUrl.trim();
      const updates: Partial<AdvertiserAccount> = {
        accountCode: account.accountCode,
        lastSyncedAt: new Date().toISOString(),
      };
      if (cleanName !== account.advertiserName) updates.advertiserName = cleanName;
      if (cleanBiz !== account.businessIdentifier) updates.businessIdentifier = cleanBiz;
      if (cleanEmail !== account.email) updates.email = cleanEmail;
      if (primaryState !== account.primaryState) updates.primaryState = primaryState;
      if (cleanCity !== account.primaryCity) updates.primaryCity = cleanCity;
      if (cleanZip !== account.targetZip) updates.targetZip = cleanZip;
      if (environment !== account.environment) updates.environment = environment;
      if (status !== account.status) updates.status = status;
      if (verificationStatus !== account.verificationStatus) {
        updates.verificationStatus = verificationStatus;
      }
      if (availabilityStatus !== account.availabilityStatus) {
        updates.availabilityStatus = availabilityStatus;
      }
      if (clampedBalance !== initialTokens) updates.tokenBalance = clampedBalance;
      if (notes !== (account.notes || '')) updates.notes = notes;
      if (cleanMobile !== (account.mobileNumber || '')) updates.mobileNumber = cleanMobile;
      if (cleanPhoto !== (account.profilePhotoUrl || '')) updates.profilePhotoUrl = cleanPhoto;
      if (parsedAge !== undefined && parsedAge !== (account.age ?? null)) {
        updates.age = parsedAge;
      }

      await onSaveUpdates(account.id, updates);
    } catch (err) {
      const needsRules = !readOnly && isFirestorePermissionError(err);
      setFormNeedsRulesPublish(needsRules);
      const msg = formatReadableError(err, readOnly);
      setFormError(msg);
      onNotify?.(needsRules ? 'Firestore Rules Update Needed' : 'Save Failed', msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateToken = async () => {
    if (readOnly) {
      onNotify?.('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setGeneratingToken(true);
    try {
      let generated: {
        plaintextTokenOnce: string;
        tokenPrefix: string;
        tokenHash: string;
        expiresAt: string;
        expirationType: 'DAYS' | 'CUSTOM_DATE' | 'NEVER_EXPIRES';
        neverExpires: boolean;
        validityDays: number | null;
        rateLimitPerMin: number;
      };
      if (isApiBackendConfigured()) {
        try {
          generated = await apiFetch('/api/tokens/generate', {
            method: 'POST',
            body: JSON.stringify({ expirationType: 'NEVER_EXPIRES', neverExpires: true }),
          });
        } catch (err) {
          if (!isBackendUnavailableError(err)) throw err;
          generated = await generateClientProfileToken();
        }
      } else {
        generated = await generateClientProfileToken();
      }

      if (onSaveProfileTokenCredential) {
        await onSaveProfileTokenCredential({
          label: `${account.accountCode} Profile Token`,
          tokenKind: 'INTERNAL_APP_TOKEN',
          provider: 'MEGAMANAGER_INTERNAL',
          tokenPrefix: generated.tokenPrefix,
          tokenHash: generated.tokenHash,
          status: 'ACTIVE',
          health: 'HEALTHY',
          scopes: ['profile:tokens', 'ad:women_seek_men'],
          expiresAt: generated.expiresAt,
          expirationType: generated.expirationType,
          neverExpires: generated.neverExpires,
          validityDays: generated.validityDays,
          rateLimitPerMin: generated.rateLimitPerMin,
        });
      }

      await onSaveUpdates(account.id, {
        accountCode: account.accountCode,
        profileTokenPrefix: generated.tokenPrefix,
        lastSyncedAt: new Date().toISOString(),
      });

      onProfileTokenGenerated?.(account.id, generated.plaintextTokenOnce, generated.tokenPrefix);
      onNotify?.(
        'Profile Token Generated',
        `New SHA-256 profile token (${generated.tokenPrefix}...) attached to ${account.accountCode}.`,
        'success'
      );
    } catch (err) {
      onNotify?.('Token Generation Failed', formatReadableError(err, readOnly), 'error');
    } finally {
      setGeneratingToken(false);
    }
  };

  const handleCopyToken = async () => {
    if (!ephemeralPlaintextToken) return;
    try {
      await navigator.clipboard.writeText(ephemeralPlaintextToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      onNotify?.('Copy Unavailable', 'Clipboard access was blocked by the browser.', 'warning');
    }
  };

  const displayPhone = mobileNumber.trim() || matchedPhone;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <motion.div
        initial={{ x: 48, opacity: 0.7 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl"
      >
        {/* Sticky Drawer Header */}
        <div className="bg-hero-surface px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              disabled={readOnly || photoBusy || saving}
              onClick={() => {
                if (!readOnly) photoInputRef.current?.click();
              }}
              className={`group relative w-14 h-14 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                readOnly ? 'cursor-default' : 'cursor-pointer'
              }`}
              title={readOnly ? 'Profile picture (read-only)' : 'Click to upload profile picture from device'}
              aria-label={readOnly ? 'Profile picture' : 'Upload profile picture'}
            >
              {hasValidPhoto ? (
                <img
                  src={profilePhotoUrl}
                  alt={advertiserName || account.advertiserName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="w-full h-full flex items-center justify-center text-sm font-bold text-slate-600 dark:text-slate-300">
                  {getAdvertiserInitials(advertiserName || account.advertiserName)}
                </span>
              )}
              {!readOnly && (
                <span className="absolute inset-0 bg-slate-950/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                  {photoBusy ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                </span>
              )}
            </button>

            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className={DISPLAY_COLORS.code}>{account.accountCode}</span>
                <span aria-hidden="true">·</span>
                <span className={DISPLAY_COLORS.action}>
                  {environment === 'demo_sandbox' ? 'Demo Sandbox' : 'Production'}
                </span>
                {isDirty && (
                  <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                    Unsaved
                  </span>
                )}
              </div>
              <h2 className={`text-lg font-bold truncate ${DISPLAY_COLORS.name}`}>
                {advertiserName || account.advertiserName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                ID: <span className={DISPLAY_COLORS.code}>{businessIdentifier || account.businessIdentifier}</span>
                {displayPhone && (
                  <>
                    {' '}· <Phone className="w-3 h-3 inline -mt-0.5" />{' '}
                    <span className={DISPLAY_COLORS.phone}>{displayPhone}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <TokensBadge balance={tokenBalance} size="md" title={`Profile Tokens: ${tokenBalance}`} />
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
              aria-label="Close account details"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Hidden shared file input */}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(e) => void handlePhotoFileChange(e.target.files?.[0])}
          className="hidden"
        />

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {formError && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 space-y-2">
              <p>{formError}</p>
              {formNeedsRulesPublish && (onCopyFirestoreRules || firebaseRulesUrl) && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {onCopyFirestoreRules && (
                    <button
                      type="button"
                      onClick={() => {
                        void Promise.resolve(onCopyFirestoreRules()).then(() => {
                          setCopiedRulesInline(true);
                          window.setTimeout(() => setCopiedRulesInline(false), 3000);
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium cursor-pointer transition-colors"
                    >
                      {copiedRulesInline ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedRulesInline ? 'Rules Copied' : 'Copy Rules'}</span>
                    </button>
                  )}
                  {firebaseRulesUrl && (
                    <a
                      href={firebaseRulesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 text-red-800 dark:text-red-200 hover:bg-red-50 dark:hover:bg-red-950/40 font-medium transition-colors"
                    >
                      <span>Open Firebase Rules</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          <fieldset disabled={readOnly} className="space-y-6 min-w-0">
          {/* Profile Picture Upload Card */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0 flex items-center justify-center">
                  {hasValidPhoto ? (
                    <img
                      src={profilePhotoUrl}
                      alt={advertiserName || account.advertiserName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-base font-bold text-slate-400 dark:text-slate-500">
                      {getAdvertiserInitials(advertiserName || account.advertiserName)}
                    </span>
                  )}
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Profile Picture
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Upload JPG, PNG, WebP, or GIF up to 20 MB from your device (auto-resized &amp; compressed for fast loading).
                  </p>
                </div>
              </div>
              {!readOnly && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={photoBusy || saving}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-2xs disabled:opacity-50 cursor-pointer transition-all duration-150"
                  >
                    {photoBusy ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{photoBusy ? 'Processing...' : hasValidPhoto ? 'Change Photo' : 'Upload Photo'}</span>
                  </button>
                  {hasValidPhoto && (
                    <button
                      type="button"
                      disabled={photoBusy || saving}
                      onClick={() => {
                        setProfilePhotoUrl('');
                        setPhotoError(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            {photoError && (
              <p className="text-xs text-red-600 dark:text-red-400">{photoError}</p>
            )}
          </div>

          {/* Editable Profile & Contact Details */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Profile &amp; Contact Information
              </h3>
              <span className="text-[11px] font-mono text-slate-400">
                Created {formatFirestoreTime(account.createdAt)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Advertiser Name
                </span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={advertiserName}
                  onChange={(e) => setAdvertiserName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Business Identifier
                </span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={businessIdentifier}
                  onChange={(e) => setBusinessIdentifier(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Email Address
                </span>
                <input
                  type="email"
                  required
                  minLength={5}
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Phone Number
                </span>
                <input
                  type="tel"
                  maxLength={24}
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="+1 (212) 555-0199"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                {matchedPhone && !mobileNumber.trim() && (
                  <span className="block text-[11px] text-slate-400">
                    Verified record phone: {matchedPhone}
                  </span>
                )}
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  US State
                </span>
                <select
                  value={primaryState}
                  onChange={(e) => handleStateSelect(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {US_STATES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} — {st.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Primary City
                </span>
                <input
                  type="text"
                  list={`drawer-cities-${primaryState}`}
                  minLength={2}
                  maxLength={80}
                  value={primaryCity}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPrimaryCity(val);
                    const match = stateCities.find(
                      (c) => c.name.toLowerCase() === val.trim().toLowerCase()
                    );
                    if (match?.zipCodes[0]) setTargetZip(match.zipCodes[0]);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <datalist id={`drawer-cities-${primaryState}`}>
                  {stateCities.map((c) => (
                    <option key={c.name} value={c.name} />
                  ))}
                </datalist>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  ZIP Code
                </span>
                <input
                  type="text"
                  minLength={5}
                  maxLength={10}
                  value={targetZip}
                  onChange={(e) => setTargetZip(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Age (18–99, optional)
                </span>
                <input
                  type="number"
                  min={18}
                  max={99}
                  value={ageInput}
                  onChange={(e) => setAgeInput(e.target.value)}
                  placeholder="—"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Availability
                </span>
                <select
                  value={availabilityStatus}
                  onChange={(e) => setAvailabilityStatus(e.target.value as AvailabilityStatus)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="AVAILABLE">AVAILABLE</option>
                  <option value="PAUSED">PAUSED</option>
                  <option value="RESTRICTED">RESTRICTED</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Environment
                </span>
                <select
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as EnvironmentMode)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="production">Production</option>
                  <option value="demo_sandbox">Demo Sandbox</option>
                </select>
              </label>
            </div>
          </div>

          {/* Status & Manual Verification Controls */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Status &amp; Manual Verification Attestation
              </h3>
              <StatusLabel status={status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Account Status</span>
                <select
                  value={status}
                  onChange={(e) => {
                    const next = e.target.value as AccountStatus;
                    setStatus(next);
                    if (next === 'ACTIVE') setAvailabilityStatus('AVAILABLE');
                    else if (next === 'SUSPENDED' || next === 'DISABLED') setAvailabilityStatus('RESTRICTED');
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                  <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                  <option value="SUSPENDED">SUSPENDED</option>
                  <option value="DISABLED">DISABLED</option>
                  <option value="FAILED">FAILED</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Verification Status (Never Auto-Fabricated)
                </span>
                <select
                  value={verificationStatus}
                  onChange={(e) => setVerificationStatus(e.target.value as VerificationStatus)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="VERIFIED_MANUAL">VERIFIED_MANUAL</option>
                  <option value="PENDING_CONFIRMATION">PENDING_CONFIRMATION</option>
                  <option value="UNVERIFIED">UNVERIFIED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Administrative Notes</span>
              <textarea
                rows={3}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Document advertiser authorization, compliance confirmation, or sync notes..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          {/* Generated Profile Token & Token Balance Widget */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Generated Profile Token &amp; Balance</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Displayed in profile with SHA-256 hashed verification stored securely in Token Management.
                </p>
              </div>
              <TokensBadge balance={tokenBalance} size="md" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Profile Token Balance
                </span>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  value={tokenBalance}
                  onChange={(e) => setTokenBalance(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                <div className="min-w-0">
                  <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                    Stored Token Prefix
                  </span>
                  <span className="font-mono text-xs text-slate-800 dark:text-slate-200 truncate block">
                    {account.profileTokenPrefix ? `${account.profileTokenPrefix}...` : 'Not generated yet'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleGenerateToken()}
                  disabled={generatingToken}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${generatingToken ? 'animate-spin' : ''}`} />
                  <span>{account.profileTokenPrefix ? 'Rotate' : 'Generate'}</span>
                </button>
              </div>
            </div>

            {ephemeralPlaintextToken && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-300">
                    Generated Profile Token (Shown once in-session — copy if needed)
                  </p>
                  <p className="font-mono text-xs text-slate-900 dark:text-slate-100 truncate">
                    {ephemeralPlaintextToken}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyToken()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 text-white whitespace-nowrap cursor-pointer"
                >
                  {copiedToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedToken ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}
          </div>
          </fieldset>

          {/* Sync Timestamp Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Account Created</span>
              <span className={DISPLAY_COLORS.timestamp}>{formatFirestoreTime(account.createdAt)}</span>
            </div>
            <div className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Last Synced</span>
              <span className={DISPLAY_COLORS.timestamp}>
                {account.lastSyncedAt ? new Date(account.lastSyncedAt).toLocaleString() : 'Pending initial sync'}
              </span>
            </div>
          </div>

          {/* Verification & KYC Checks */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Verification &amp; KYC Checks ({accountVerifications.length})
            </h3>
            {accountVerifications.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No phone, 18+ age, AgeSmart.eu, identity, or KYC checks recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {accountVerifications.map((ver) => (
                  <div key={ver.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className={DISPLAY_COLORS.category}>
                        {ver.verificationType} · {ver.providerName}
                      </p>
                      <p className={ver.providerRefId ? DISPLAY_COLORS.code : DISPLAY_COLORS.phone}>
                        {ver.providerRefId ? `Ref: ${ver.providerRefId}` : ver.phoneMasked || 'No ref ID'}
                      </p>
                      {ver.isDemoSimulated && (
                        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                          DEMO ONLY · Simulated Test Result (Not Genuine Verification)
                        </p>
                      )}
                    </div>
                    <StatusLabel status={ver.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Assigned Advertisements */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Assigned Advertisements ({assignedAds.length})
              </h3>
              {!readOnly && onCreateStarterAd && assignedAds.length === 0 && (
                <button
                  type="button"
                  disabled={creatingStarterAd}
                  onClick={async () => {
                    setCreatingStarterAd(true);
                    try {
                      const newAdId = await onCreateStarterAd(account);
                      onNotify?.(
                        'WOMEN SEEK MEN Ad Created',
                        `Ad ID ${newAdId} automatically attached to ${account.accountCode}.`,
                        'success'
                      );
                    } catch (err) {
                      onNotify?.('Ad Creation Failed', formatReadableError(err, readOnly), 'error');
                    } finally {
                      setCreatingStarterAd(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-60"
                >
                  {creatingStarterAd ? 'Creating Ad...' : "+ Auto-Create 'WOMEN SEEK MEN' Ad"}
                </button>
              )}
            </div>
            {assignedAds.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No advertisements assigned yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {assignedAds.map((ad) => (
                  <div key={ad.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className={`text-sm truncate ${DISPLAY_COLORS.category}`}>{ad.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span className={DISPLAY_COLORS.action}>{ad.category}</span> ·{' '}
                        <span className={DISPLAY_COLORS.location}>
                          {ad.targetCity}, {ad.targetState}
                        </span>
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-indigo-700 dark:text-indigo-300">
                        <span>Ad ID: {ad.id}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(ad.id);
                              setCopiedAdId(ad.id);
                              setTimeout(() => setCopiedAdId((prev) => (prev === ad.id ? null : prev)), 1800);
                            } catch {
                              // Ignore clipboard errors
                            }
                          }}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-[10px] font-semibold cursor-pointer"
                          title="Copy Ad ID"
                        >
                          {copiedAdId === ad.id ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                          <span>{copiedAdId === ad.id ? 'Copied' : 'Copy ID'}</span>
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusLabel status={ad.status} />
                      {onEditAd && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onEditAd(ad);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Manually edit this advertisement"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Target Locations */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Target Locations ({targetLocs.length})
            </h3>
            {targetLocs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Defaulting to primary location ({primaryCity || account.primaryCity}, {primaryState}).
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {targetLocs.map((loc) => (
                  <div key={loc.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className={DISPLAY_COLORS.category}>{loc.campaignName}</p>
                      <p className={DISPLAY_COLORS.location}>
                        {loc.city}, {loc.stateCode} · ZIP <span className="font-mono">{loc.zipCode}</span>
                      </p>
                    </div>
                    <StatusLabel status={loc.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Activity History */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Activity History ({accountLogs.length})
            </h3>
            {accountLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No audit history logged for this account yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {accountLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="p-3 text-xs space-y-0.5">
                    <p className="text-slate-800 dark:text-slate-200">{log.summary}</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      <span className={DISPLAY_COLORS.action}>{log.action}</span> ·{' '}
                      <span className={DISPLAY_COLORS.email}>{log.actorEmail}</span>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {readOnly ? (
            <>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Subscriber read-only view — only <span className="font-mono">{AUTHORIZED_ADMIN_EMAIL}</span> can edit or upload.
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isDirty ? 'You have unsaved profile changes.' : 'All profile fields up to date.'}
              </div>
              <div className="flex items-center gap-2">
                {isDirty && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleReset}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || photoBusy}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
                >
                  {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{saving ? 'Saving...' : 'Save Profile'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
