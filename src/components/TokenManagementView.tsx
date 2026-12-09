import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Ban,
  Copy,
  Check,
  X,
  Info,
  Infinity as InfinityIcon,
} from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { apiFetch, apiFetchRaw } from '../lib/apiClient.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import { ADMIN_ONLY_ERROR_MESSAGE } from '../lib/accessControl.ts';
import type {
  IntegrationCredential,
  TokenExpirationType,
  TokenRevocationRecord,
  TokenUsageLogRecord,
  VerificationProviderStatusItem,
  VerificationProvidersResponse,
} from '../types/megamanager.ts';

export interface TokenVerifyPolicyResponse {
  valid: boolean;
  outcome: 'ALLOWED' | 'REJECTED' | 'RATE_LIMITED' | 'REVOKED' | 'EXPIRED';
  reason: string;
  neverExpires: boolean;
  expiresAt: string;
  scopeAuthorized: boolean;
  rateLimitRemaining: number;
  rateLimitLimit: number;
  retryAfterSeconds: number;
}

interface TokenManagementViewProps {
  credentials: IntegrationCredential[];
  tokenRevocations: TokenRevocationRecord[];
  tokenUsageLogs: TokenUsageLogRecord[];
  canEdit: boolean;
  integrationsStatus: {
    geminiConfigured: boolean;
    mapsConfigured: boolean;
    gmailOAuthSupported: boolean;
  };
  onCreateTokenRecord: (
    payload: Omit<IntegrationCredential, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateTokenRecord: (
    id: string,
    updates: Partial<IntegrationCredential>,
    actionLabel: string
  ) => Promise<void>;
  onRevokeTokenWithRecord: (cred: IntegrationCredential, reason: string) => Promise<void>;
  onLogTokenVerification: (
    cred: IntegrationCredential,
    res: TokenVerifyPolicyResponse,
    scopeChecked?: string
  ) => Promise<void>;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

type ValidityPreset = '30' | '90' | '180' | '365' | 'CUSTOM_DAYS' | 'CUSTOM_DATE' | 'NEVER_EXPIRES';

const AVAILABLE_SCOPES = [
  'accounts:read',
  'ads:draft',
  'reports:export',
  'workflows:run',
  'ip:audit',
];

function formatCreatedDate(val: unknown): string {
  if (!val) return 'Just now';
  if (typeof val === 'string') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? val : d.toISOString().slice(0, 10);
  }
  if (typeof val === 'object' && 'seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
    return new Date((val as { seconds: number }).seconds * 1000).toISOString().slice(0, 10);
  }
  return 'Recent';
}

export function TokenManagementView({
  credentials,
  tokenRevocations,
  tokenUsageLogs,
  canEdit,
  integrationsStatus,
  onCreateTokenRecord,
  onUpdateTokenRecord,
  onRevokeTokenWithRecord,
  onLogTokenVerification,
  onNotify,
}: TokenManagementViewProps) {
  const [label, setLabel] = useState('');
  const [validityPreset, setValidityPreset] = useState<ValidityPreset>('NEVER_EXPIRES');
  const [ttlDays, setTtlDays] = useState(90);
  const [customExpirationDate, setCustomExpirationDate] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>(['accounts:read', 'ads:draft', 'reports:export']);
  const [rateLimitPerMin, setRateLimitPerMin] = useState(30);
  const [generating, setGenerating] = useState(false);

  // One-time token display modal
  const [plaintextOnce, setPlaintextOnce] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Verify token form
  const [verifyCandidate, setVerifyCandidate] = useState('');
  const [verifyTargetId, setVerifyTargetId] = useState('');
  const [verifyScope, setVerifyScope] = useState('');
  const [verifyResult, setVerifyResult] = useState<string | null>(null);

  // Revoke / Rotate confirmation
  const [actionTarget, setActionTarget] = useState<{
    cred: IntegrationCredential;
    mode: 'ROTATE' | 'REVOKE';
  } | null>(null);
  const [revocationReason, setRevocationReason] = useState('Operator initiated revocation');
  const [busyAction, setBusyAction] = useState(false);
  const [verificationProviders, setVerificationProviders] = useState<VerificationProviderStatusItem[]>([]);

  useEffect(() => {
    void apiFetch<VerificationProvidersResponse>('/api/verifications/providers')
      .then((res) => setVerificationProviders(res.providers || []))
      .catch(() => {});
  }, []);

  const officialCreds = credentials.filter((c) => c.tokenKind === 'OFFICIAL_API_CREDENTIAL');
  const internalTokens = credentials.filter((c) => c.tokenKind === 'INTERNAL_APP_TOKEN');

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleSelectPreset = (next: ValidityPreset) => {
    setValidityPreset(next);
    if (next === '30' || next === '90' || next === '180' || next === '365') {
      setTtlDays(Number(next));
    }
  };

  const handleGenerateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    const cleanLabel = label.trim();
    if (cleanLabel.length < 2) {
      onNotify('Label Too Short', 'Token label must be at least 2 characters.', 'warning');
      return;
    }
    if (selectedScopes.length === 0) {
      onNotify('Scopes Required', 'Select at least one permission scope for this token.', 'warning');
      return;
    }

    const isNeverExpires = validityPreset === 'NEVER_EXPIRES';
    const isCustomDate = validityPreset === 'CUSTOM_DATE';
    const expirationType: TokenExpirationType = isNeverExpires
      ? 'NEVER_EXPIRES'
      : isCustomDate
      ? 'CUSTOM_DATE'
      : 'DAYS';
    const safeTtlDays = Math.max(1, Math.min(3650, Math.round(Number.isFinite(ttlDays) ? ttlDays : 90)));
    const safeRateLimit = Math.max(1, Math.min(10000, Math.round(Number.isFinite(rateLimitPerMin) ? rateLimitPerMin : 30)));

    setGenerating(true);
    try {
      const generated = await apiFetch<{
        plaintextTokenOnce: string;
        tokenPrefix: string;
        tokenHash: string;
        expiresAt: string;
        expirationType: TokenExpirationType;
        neverExpires: boolean;
        validityDays: number | null;
        scopes: string[];
        rateLimitPerMin: number;
      }>('/api/tokens/generate', {
        method: 'POST',
        body: JSON.stringify({
          ttlDays: isNeverExpires || isCustomDate ? null : safeTtlDays,
          expirationType,
          customExpiresAt: isCustomDate ? customExpirationDate : undefined,
          neverExpires: isNeverExpires,
          scopes: selectedScopes,
          rateLimitPerMin: safeRateLimit,
        }),
      });

      await onCreateTokenRecord({
        label: cleanLabel.slice(0, 100),
        tokenKind: 'INTERNAL_APP_TOKEN',
        provider: 'MEGAMANAGER_INTERNAL',
        tokenPrefix: generated.tokenPrefix,
        tokenHash: generated.tokenHash,
        status: 'ACTIVE',
        health: 'HEALTHY',
        scopes: generated.scopes,
        expiresAt: generated.expiresAt,
        expirationType: generated.expirationType,
        neverExpires: generated.neverExpires,
        validityDays: generated.validityDays,
        rateLimitPerMin: generated.rateLimitPerMin,
        usageCount: 0,
      });

      setLabel('');
      setPlaintextOnce(generated.plaintextTokenOnce);
      setCopied(false);
      onNotify(
        'Internal Token Generated',
        generated.neverExpires
          ? 'Copy the Never-Expires token now — only its SHA-256 hash is stored.'
          : 'Copy the token now — only the SHA-256 hash is stored.',
        'success'
      );
    } catch (err) {
      onNotify('Generation Failed', err instanceof Error ? err.message : 'Unable to generate token.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!actionTarget) return;
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    const { cred, mode } = actionTarget;
    setBusyAction(true);
    try {
      if (mode === 'REVOKE') {
        await apiFetch('/api/tokens/revoke', {
          method: 'POST',
          body: JSON.stringify({ tokenHash: cred.tokenHash }),
        });
        await onRevokeTokenWithRecord(cred, revocationReason.trim() || 'Revoked by administrator');
        onNotify('Token Revoked', `"${cred.label}" is now permanently revoked.`, 'info');
      } else {
        const isCredUnlimited =
          Boolean(cred.neverExpires) ||
          cred.expiresAt === 'NEVER_EXPIRES' ||
          (cred.expirationType !== 'DAYS' && cred.expirationType !== 'CUSTOM_DATE' && cred.validityDays == null);
        const rotated = await apiFetch<{
          plaintextTokenOnce: string;
          tokenPrefix: string;
          tokenHash: string;
          expiresAt: string;
          expirationType: TokenExpirationType;
          neverExpires: boolean;
          validityDays: number | null;
          rateLimitPerMin: number;
        }>('/api/tokens/generate', {
          method: 'POST',
          body: JSON.stringify({
            ttlDays: isCredUnlimited ? null : (cred.validityDays ?? 90),
            expirationType: isCredUnlimited ? 'NEVER_EXPIRES' : (cred.expirationType || 'DAYS'),
            neverExpires: isCredUnlimited,
            scopes: cred.scopes,
            rateLimitPerMin: cred.rateLimitPerMin || 30,
          }),
        });

        await onUpdateTokenRecord(
          cred.id,
          {
            status: 'ACTIVE',
            health: 'HEALTHY',
            tokenPrefix: rotated.tokenPrefix,
            tokenHash: rotated.tokenHash,
            expiresAt: rotated.expiresAt,
            expirationType: rotated.expirationType,
            neverExpires: rotated.neverExpires,
            validityDays: rotated.validityDays,
            rateLimitPerMin: rotated.rateLimitPerMin,
          },
          'ROTATE_TOKEN'
        );
        setPlaintextOnce(rotated.plaintextTokenOnce);
        setCopied(false);
        onNotify('Token Rotated', `Rotated "${cred.label}" with a new SHA-256 hash.`, 'success');
      }
      setActionTarget(null);
    } catch (err) {
      onNotify('Action Failed', err instanceof Error ? err.message : 'Token operation failed.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = internalTokens.find((t) => t.id === verifyTargetId) || internalTokens[0];
    if (!target) {
      setVerifyResult('No internal token record selected.');
      return;
    }
    try {
      const rawRes = await apiFetchRaw<TokenVerifyPolicyResponse>('/api/tokens/verify', {
        method: 'POST',
        body: JSON.stringify({
          candidate: verifyCandidate.trim(),
          expectedHash: target.tokenHash,
          status: target.status,
          expiresAt: target.expiresAt,
          neverExpires: Boolean(target.neverExpires) || target.expiresAt === 'NEVER_EXPIRES',
          scopes: target.scopes,
          requiredScope: verifyScope || undefined,
          rateLimitPerMin: target.rateLimitPerMin || 30,
        }),
      });
      const res = rawRes.data;
      setVerifyResult(
        `${res.outcome}: ${res.reason} (Rate remaining: ${res.rateLimitRemaining}/${res.rateLimitLimit} req/min)`
      );
      if (canEdit) {
        await onLogTokenVerification(target, res, verifyScope || undefined);
      }
    } catch (err) {
      setVerifyResult(err instanceof Error ? err.message : 'Verification error.');
    }
  };

  const activeInternalCount = internalTokens.filter((t) => t.status === 'ACTIVE').length;
  const revokedCount = internalTokens.filter((t) => t.status === 'REVOKED').length;
  const unlimitedCount = internalTokens.filter(
    (t) => t.status === 'ACTIVE' && (t.neverExpires || t.expiresAt === 'NEVER_EXPIRES')
  ).length;

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Security · Credentials"
        title="Token & Credential Governance"
        description="Maintain strict separation between official external API metadata and SHA-256 hashed internal application tokens with configurable lifetimes, Never-Expires support, scope checks, and server rate limiting."
        icon={KeyRound}
        stats={[
          {
            label: 'Internal App Tokens',
            value: internalTokens.length,
            hint: 'SHA-256 hashed records',
          },
          {
            label: 'Active Internal Keys',
            value: activeInternalCount,
            hint: 'Ready for verification',
            tone: 'blue',
          },
          {
            label: 'Never-Expires Keys',
            value: unlimitedCount,
            hint: 'Rate-limited & revocable',
            tone: 'emerald',
          },
          {
            label: 'Revoked Keys',
            value: revokedCount,
            hint: 'Permanently invalidated',
            tone: revokedCount > 0 ? 'red' : 'default',
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'Zero Plaintext Storage',
            description: 'Generated tokens display once in a secure modal; only prefix and SHA-256 hash are stored.',
          },
          {
            step: '02',
            title: 'Never Expires + Rate Limits',
            description: 'Unlimited-validity tokens remove scheduled expiry while API rate limits and quotas remain active.',
          },
          {
            step: '03',
            title: 'Instant Rotation & Revocation',
            description: 'Rotate or revoke any token immediately with persistent revocation logs and audit trails.',
          },
        ]}
      />

      {/* Section A: Official API Credentials */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
            Official API Credentials (Non-Secret Metadata)
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Gmail OAuth 2.0</span>
              <StatusLabel status={integrationsStatus.gmailOAuthSupported ? 'HEALTHY' : 'DEGRADED'} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Client-side popup OAuth (`gmail.readonly`, `gmail.send`). Tokens held in ephemeral memory only.
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Google Maps Platform</span>
              <StatusLabel status={integrationsStatus.mapsConfigured ? 'HEALTHY' : 'DEGRADED'} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Maps JavaScript API & Places API (New) for US state/city market targeting.
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Server-Side Gemini API</span>
              <StatusLabel status={integrationsStatus.geminiConfigured ? 'HEALTHY' : 'DEGRADED'} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Server-only `GEMINI_API_KEY` proxy (`/api/ai/ad-assistant`). Never exposed to browser clients.
            </p>
          </div>
        </div>

        {officialCreds.length > 0 && (
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="py-2 px-3">Label</th>
                  <th className="py-2 px-3">Provider</th>
                  <th className="py-2 px-3">Scopes</th>
                  <th className="py-2 px-3">Health</th>
                  <th className="py-2 px-3">Expires</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {officialCreds.map((c) => (
                  <tr key={c.id}>
                    <td className={`py-2.5 px-3 ${DISPLAY_COLORS.category}`}>{c.label}</td>
                    <td className={`py-2.5 px-3 text-xs ${DISPLAY_COLORS.action}`}>{c.provider}</td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {c.scopes.join(', ')}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusLabel status={c.health} />
                    </td>
                    <td className={`py-2.5 px-3 text-xs ${DISPLAY_COLORS.timestamp}`}>
                      {c.expiresAt}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {verificationProviders.length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Optional Verification Provider Credentials (Server Environment Only)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {verificationProviders.map((vp) => (
                <div
                  key={vp.channel}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5"
                >
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {vp.providerName}
                  </p>
                  <StatusLabel status={vp.status} />
                  {vp.missingEnvVars.length > 0 && (
                    <p
                      className={`text-[11px] font-mono break-all ${
                        vp.status === 'CONFIGURATION_REQUIRED'
                          ? 'text-amber-800 dark:text-amber-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {vp.status === 'CONFIGURATION_REQUIRED' ? 'Needs: ' : 'Optional: '}
                      {vp.missingEnvVars.join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Section B: Internal Application Tokens */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleGenerateToken}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
              Issue Internal App Token
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Generates a cryptographically random `mm_int_...` token on the server. Only the SHA-256 hash and prefix are
            persisted.
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Token Label
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Reporting Export Worker Key"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Validity Duration
            </label>
            <select
              value={validityPreset}
              onChange={(e) => handleSelectPreset(e.target.value as ValidityPreset)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="NEVER_EXPIRES">Never Expires (Unlimited Validity — Default)</option>
              <option value="30">30 Days</option>
              <option value="90">90 Days</option>
              <option value="180">180 Days</option>
              <option value="365">365 Days</option>
              <option value="CUSTOM_DAYS">Custom Days (1 - 3650)</option>
              <option value="CUSTOM_DATE">Custom Expiration Date</option>
            </select>
          </div>

          {validityPreset !== 'NEVER_EXPIRES' && validityPreset !== 'CUSTOM_DATE' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Validity (Days)
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                value={ttlDays}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setTtlDays(Number.isFinite(n) ? Math.max(1, Math.min(3650, Math.round(n))) : 90);
                  if (!['30', '90', '180', '365'].includes(String(n))) {
                    setValidityPreset('CUSTOM_DAYS');
                  }
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {validityPreset === 'CUSTOM_DATE' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Custom Expiration Date
              </label>
              <input
                type="date"
                required
                value={customExpirationDate}
                onChange={(e) => setCustomExpirationDate(e.target.value)}
                min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {validityPreset === 'NEVER_EXPIRES' && (
            <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-[11px] text-emerald-900 dark:text-emerald-100 flex items-start gap-2">
              <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong>Unlimited Validity:</strong> Removes scheduled token expiration. API rate limits ({rateLimitPerMin}{' '}
                req/min), permission scopes, immediate revocation, and account quotas still apply.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Permission Scopes
            </label>
            <div className="flex flex-wrap gap-1.5">
              {AVAILABLE_SCOPES.map((sc) => {
                const active = selectedScopes.includes(sc);
                return (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => toggleScope(sc)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono border cursor-pointer transition-colors ${
                      active
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {sc}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              API Rate Limit (Requests / Min)
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              value={rateLimitPerMin}
              onChange={(e) => {
                const n = Number(e.target.value);
                setRateLimitPerMin(Number.isFinite(n) ? Math.max(1, Math.min(10000, Math.round(n))) : 30);
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <button
            type="submit"
            disabled={generating || !canEdit}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{generating ? 'Generating...' : 'Generate SHA-256 Token'}</span>
          </button>
        </form>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
              Internal Application Tokens ({internalTokens.length})
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Never-Expires tokens remain rate-limited &amp; instantly revocable
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 px-3">Token Label &amp; Prefix</th>
                  <th className="py-2.5 px-3">Token Status</th>
                  <th className="py-2.5 px-3">Created Date</th>
                  <th className="py-2.5 px-3">Expiration Date</th>
                  <th className="py-2.5 px-3">Policy</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {internalTokens.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      No internal application tokens issued yet.
                    </td>
                  </tr>
                ) : (
                  internalTokens.map((tok) => {
                    const isNeverExpires = Boolean(tok.neverExpires) || tok.expiresAt === 'NEVER_EXPIRES';
                    return (
                      <tr key={tok.id}>
                        <td className="py-2.5 px-3">
                          <p className={DISPLAY_COLORS.category}>{tok.label}</p>
                          <p className={`text-xs ${DISPLAY_COLORS.code}`}>
                            {tok.tokenPrefix}•••••••• · Hash: {tok.tokenHash.slice(0, 12)}...
                          </p>
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusLabel status={tok.status} />
                        </td>
                        <td className={`py-2.5 px-3 text-xs tabular-nums ${DISPLAY_COLORS.timestamp}`}>
                          {formatCreatedDate(tok.createdAt)}
                        </td>
                        <td className={`py-2.5 px-3 text-xs ${DISPLAY_COLORS.timestamp}`}>
                          {isNeverExpires ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold text-[11px]">
                              <InfinityIcon className="w-3 h-3" />
                              <span>Never Expires</span>
                            </span>
                          ) : (
                            <span className="tabular-nums">{tok.expiresAt}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                          <div>{tok.rateLimitPerMin || 30} req/min</div>
                          <div className="text-[10px] text-slate-400 truncate max-w-[140px]">
                            {(tok.scopes || []).join(', ')}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={tok.status === 'REVOKED' || !canEdit}
                              onClick={() => setActionTarget({ cred: tok, mode: 'ROTATE' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Rotate</span>
                            </button>
                            <button
                              type="button"
                              disabled={tok.status === 'REVOKED' || !canEdit}
                              onClick={() => {
                                setRevocationReason('Administrator revoked token');
                                setActionTarget({ cred: tok, mode: 'REVOKE' });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Revoke Token</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Timing-safe Verification Tool */}
          {internalTokens.length > 0 && (
            <form
              onSubmit={handleVerifyToken}
              className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2"
            >
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Verify Internal Token (Timing-Safe Hash, Scope &amp; Rate-Limit Check)
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={verifyTargetId || internalTokens[0]?.id || ''}
                  onChange={(e) => setVerifyTargetId(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {internalTokens.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} ({t.tokenPrefix}...)
                    </option>
                  ))}
                </select>
                <select
                  value={verifyScope}
                  onChange={(e) => setVerifyScope(e.target.value)}
                  className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  aria-label="Required scope check"
                >
                  <option value="">Any Scope</option>
                  {AVAILABLE_SCOPES.map((sc) => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={verifyCandidate}
                  onChange={(e) => setVerifyCandidate(e.target.value)}
                  placeholder="Paste mm_int_... candidate token"
                  className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  Verify Hash
                </button>
              </div>
              {verifyResult && (
                <p className="text-xs font-mono text-slate-700 dark:text-slate-300 pt-1">{verifyResult}</p>
              )}
            </form>
          )}
        </div>
      </div>

      {/* Token Usage Logs & Revocation History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Token Usage &amp; Verification Logs ({tokenUsageLogs.length})
          </h3>
          {tokenUsageLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              Verification and token usage checks will appear here automatically.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
              {tokenUsageLogs.slice(0, 20).map((u) => (
                <div
                  key={u.id}
                  className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {u.tokenLabel} · {u.action}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {u.details || u.actorEmail}
                    </p>
                  </div>
                  <StatusLabel status={u.outcome} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Token Revocation Records ({tokenRevocations.length})
          </h3>
          {tokenRevocations.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              No tokens have been revoked yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
              {tokenRevocations.slice(0, 20).map((r) => (
                <div
                  key={r.id}
                  className="p-2.5 rounded-lg border border-rose-100 dark:border-rose-900/40 bg-rose-50/40 dark:bg-rose-950/20 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      {r.tokenLabel} ({r.tokenPrefix}...)
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">{r.reason}</p>
                    <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      By {r.revokedByEmail} · {r.revokedAt.slice(0, 19).replace('T', ' ')}
                    </p>
                  </div>
                  <StatusLabel status="REVOKED" />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* One-time Plaintext Token Modal */}
      <AnimatePresence>
        {plaintextOnce && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
                  Copy Internal Application Token Now
                </h3>
                <button
                  type="button"
                  onClick={() => setPlaintextOnce(null)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-amber-700 dark:text-amber-400">
                For security, this plaintext secret is shown once and is never persisted. Only its SHA-256 hash is stored.
              </p>
              <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs break-all text-slate-900 dark:text-slate-100">
                {plaintextOnce}
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(plaintextOnce);
                      setCopied(true);
                    } catch {
                      onNotify('Copy Unavailable', 'Clipboard access was blocked by the browser.', 'warning');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied' : 'Copy Token'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPlaintextOnce(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-300"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Revoke reason prompt when revoking, or ConfirmDialog */}
      {actionTarget?.mode === 'REVOKE' ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl text-xs">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Revoke Internal Token
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              Revoke &quot;{actionTarget.cred.label}&quot;? Any client or worker using this token will immediately fail
              verification.
            </p>
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Revocation Reason</span>
              <input
                type="text"
                value={revocationReason}
                onChange={(e) => setRevocationReason(e.target.value)}
                maxLength={250}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => setActionTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleConfirmAction()}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyAction ? 'Revoking...' : 'Revoke Token'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <ConfirmDialog
          open={Boolean(actionTarget)}
          title="Rotate Internal Token"
          description={`Rotate "${actionTarget?.cred.label}"? The previous token hash will be replaced immediately.`}
          confirmLabel="Rotate Token"
          destructive={false}
          busy={busyAction}
          onCancel={() => setActionTarget(null)}
          onConfirm={handleConfirmAction}
        />
      )}
    </div>
  );
}
