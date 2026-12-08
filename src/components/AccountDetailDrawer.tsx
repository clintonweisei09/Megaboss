import { useState } from 'react';
import { motion } from 'motion/react';
import { X, Save, RefreshCw, KeyRound, Copy, Check, Edit3 } from 'lucide-react';
import { StatusLabel } from './StatusLabel.tsx';
import { TokensBadge } from './TokensBadge.tsx';
import { apiFetch } from '../lib/apiClient.ts';
import { getVariedStarterTokenBalance } from '../lib/csvUtils.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type {
  AccountStatus,
  Advertisement,
  AdvertisementLocation,
  AdvertiserAccount,
  AuditLog,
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
  ephemeralPlaintextToken?: string;
  onProfileTokenGenerated?: (accountId: string, plaintextToken: string, tokenPrefix: string) => void;
  onSaveProfileTokenCredential?: (
    payload: Omit<IntegrationCredential, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onEditAd?: (ad: Advertisement) => void;
  onClose: () => void;
  onSaveUpdates: (id: string, updates: Partial<AdvertiserAccount>) => Promise<void>;
  onNotify?: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function formatFirestoreTime(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') return new Date(ts).toLocaleString();
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  return 'Recorded';
}

export function AccountDetailDrawer({
  account,
  advertisements,
  locations,
  auditLogs,
  verifications = [],
  ephemeralPlaintextToken,
  onProfileTokenGenerated,
  onSaveProfileTokenCredential,
  onEditAd,
  onClose,
  onSaveUpdates,
  onNotify,
}: AccountDetailDrawerProps) {
  const [status, setStatus] = useState<AccountStatus>(account?.status || 'PENDING_VERIFICATION');
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>(
    account?.verificationStatus || 'PENDING_CONFIRMATION'
  );
  const [tokenBalance, setTokenBalance] = useState<number>(
    account ? (account.tokenBalance ?? getVariedStarterTokenBalance(account.accountCode)) : getVariedStarterTokenBalance(0)
  );
  const [notes, setNotes] = useState(account?.notes || '');
  const [saving, setSaving] = useState(false);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  if (!account) return null;

  const assignedAds = advertisements.filter((ad) => ad.accountId === account.id);
  const targetLocs = locations.filter((loc) => loc.accountId === account.id);
  const accountVerifications = verifications.filter((v) => v.accountId === account.id);
  const matchedPhone = accountVerifications.find((v) => v.phoneMasked)?.phoneMasked;
  const accountLogs = auditLogs.filter(
    (log) => log.resourceId === account.id || log.summary.includes(account.accountCode)
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      const parsed = Number(tokenBalance);
      const clampedBalance = Number.isFinite(parsed)
        ? Math.max(0, Math.min(1000000, Math.round(parsed)))
        : 0;
      await onSaveUpdates(account.id, {
        accountCode: account.accountCode,
        status,
        verificationStatus,
        tokenBalance: clampedBalance,
        notes,
        lastSyncedAt: new Date().toISOString(),
      });
    } catch (err) {
      onNotify?.(
        'Save Failed',
        err instanceof Error ? err.message : 'Unable to save account updates.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateToken = async () => {
    setGeneratingToken(true);
    try {
      const generated = await apiFetch<{
        plaintextTokenOnce: string;
        tokenPrefix: string;
        tokenHash: string;
        expiresAt: string;
      }>('/api/tokens/generate', {
        method: 'POST',
        body: JSON.stringify({ ttlDays: 90 }),
      });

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
      onNotify?.(
        'Token Generation Failed',
        err instanceof Error ? err.message : 'Unable to generate profile token.',
        'error'
      );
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

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
    >
      <motion.div
        initial={{ x: 36, opacity: 0.8 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full overflow-y-auto p-6 space-y-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className={DISPLAY_COLORS.code}>{account.accountCode}</span>
              <span aria-hidden="true">·</span>
              <span className={DISPLAY_COLORS.action}>
                {account.environment === 'demo_sandbox' ? 'Demo Sandbox' : 'Production'}
              </span>
            </div>
            <h2 className={`text-xl font-bold ${DISPLAY_COLORS.name}`}>
              {account.advertiserName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Business ID: <span className={DISPLAY_COLORS.code}>{account.businessIdentifier}</span>
              {matchedPhone && (
                <>
                  {' '}· Phone: <span className={DISPLAY_COLORS.phone}>{matchedPhone}</span>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <TokensBadge balance={tokenBalance} size="md" title={`Profile Tokens: ${tokenBalance}`} />
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close account details"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Core Profile Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">Email Address</span>
            <p className={`truncate ${DISPLAY_COLORS.email}`}>{account.email}</p>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">Primary Location</span>
            <p className={DISPLAY_COLORS.location}>
              {account.primaryCity}, {account.primaryState} · <span className="font-mono">{account.targetZip}</span>
            </p>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">Account Creation Date</span>
            <p className={`text-xs ${DISPLAY_COLORS.timestamp}`}>
              {formatFirestoreTime(account.createdAt)}
            </p>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">Last Synchronization</span>
            <p className={`text-xs ${DISPLAY_COLORS.timestamp}`}>
              {account.lastSyncedAt ? new Date(account.lastSyncedAt).toLocaleString() : 'Pending initial sync'}
            </p>
          </div>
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

        {/* Status & Manual Verification Controls */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Status &amp; Manual Verification Attestation
            </h3>
            <StatusLabel status={account.status} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Account Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AccountStatus)}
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
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Document advertiser authorization, compliance confirmation, or sync notes..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </label>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Saving...' : 'Save Account Updates'}</span>
            </button>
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
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Assigned Advertisements ({assignedAds.length})
          </h3>
          {assignedAds.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No advertisements assigned yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {assignedAds.map((ad) => (
                <div key={ad.id} className="p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`text-sm truncate ${DISPLAY_COLORS.category}`}>{ad.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <span className={DISPLAY_COLORS.action}>{ad.category}</span> ·{' '}
                      <span className={DISPLAY_COLORS.location}>
                        {ad.targetCity}, {ad.targetState}
                      </span>
                    </p>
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
              Defaulting to primary location ({account.primaryCity}, {account.primaryState}).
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
      </motion.div>
    </motion.div>
  );
}
