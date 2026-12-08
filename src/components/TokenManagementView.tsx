import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { KeyRound, Plus, RefreshCw, ShieldCheck, Ban, Copy, Check, X } from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { apiFetch } from '../lib/apiClient.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type {
  IntegrationCredential,
  VerificationProviderStatusItem,
  VerificationProvidersResponse,
} from '../types/megamanager.ts';

interface TokenManagementViewProps {
  credentials: IntegrationCredential[];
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
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function TokenManagementView({
  credentials,
  integrationsStatus,
  onCreateTokenRecord,
  onUpdateTokenRecord,
  onNotify,
}: TokenManagementViewProps) {
  const [label, setLabel] = useState('');
  const [ttlDays, setTtlDays] = useState(90);
  const [generating, setGenerating] = useState(false);

  // One-time token display modal
  const [plaintextOnce, setPlaintextOnce] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Verify token form
  const [verifyCandidate, setVerifyCandidate] = useState('');
  const [verifyTargetId, setVerifyTargetId] = useState('');
  const [verifyResult, setVerifyResult] = useState<string | null>(null);

  // Revoke / Rotate confirmation
  const [actionTarget, setActionTarget] = useState<{
    cred: IntegrationCredential;
    mode: 'ROTATE' | 'REVOKE';
  } | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [verificationProviders, setVerificationProviders] = useState<VerificationProviderStatusItem[]>([]);

  useEffect(() => {
    void apiFetch<VerificationProvidersResponse>('/api/verifications/providers')
      .then((res) => setVerificationProviders(res.providers || []))
      .catch(() => {});
  }, []);

  const officialCreds = credentials.filter((c) => c.tokenKind === 'OFFICIAL_API_CREDENTIAL');
  const internalTokens = credentials.filter((c) => c.tokenKind === 'INTERNAL_APP_TOKEN');

  const handleGenerateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = label.trim();
    if (cleanLabel.length < 2) {
      onNotify('Label Too Short', 'Token label must be at least 2 characters.', 'warning');
      return;
    }
    const safeTtlDays = Math.max(1, Math.min(365, Math.round(Number.isFinite(ttlDays) ? ttlDays : 90)));
    setGenerating(true);
    try {
      const generated = await apiFetch<{
        plaintextTokenOnce: string;
        tokenPrefix: string;
        tokenHash: string;
        expiresAt: string;
      }>('/api/tokens/generate', {
        method: 'POST',
        body: JSON.stringify({ ttlDays: safeTtlDays }),
      });

      await onCreateTokenRecord({
        label: cleanLabel.slice(0, 100),
        tokenKind: 'INTERNAL_APP_TOKEN',
        provider: 'MEGAMANAGER_INTERNAL',
        tokenPrefix: generated.tokenPrefix,
        tokenHash: generated.tokenHash,
        status: 'ACTIVE',
        health: 'HEALTHY',
        scopes: ['accounts:read', 'ads:draft', 'reports:export'],
        expiresAt: generated.expiresAt,
      });

      setLabel('');
      setPlaintextOnce(generated.plaintextTokenOnce);
      setCopied(false);
      onNotify('Internal Token Generated', 'Copy the token now — only the SHA-256 hash is stored.', 'success');
    } catch (err) {
      onNotify('Generation Failed', err instanceof Error ? err.message : 'Unable to generate token.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!actionTarget) return;
    const { cred, mode } = actionTarget;
    setBusyAction(true);
    try {
      if (mode === 'REVOKE') {
        await onUpdateTokenRecord(
          cred.id,
          { status: 'REVOKED', health: 'REVOKED' },
          'REVOKE_TOKEN'
        );
        onNotify('Token Revoked', `"${cred.label}" is now permanently revoked.`, 'info');
      } else {
        const rotated = await apiFetch<{
          plaintextTokenOnce: string;
          tokenPrefix: string;
          tokenHash: string;
          expiresAt: string;
        }>('/api/tokens/generate', {
          method: 'POST',
          body: JSON.stringify({ ttlDays: 90 }),
        });

        await onUpdateTokenRecord(
          cred.id,
          {
            status: 'ACTIVE',
            health: 'HEALTHY',
            tokenPrefix: rotated.tokenPrefix,
            tokenHash: rotated.tokenHash,
            expiresAt: rotated.expiresAt,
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
      const res = await apiFetch<{ valid: boolean }>('/api/tokens/verify', {
        method: 'POST',
        body: JSON.stringify({
          candidate: verifyCandidate.trim(),
          expectedHash: target.tokenHash,
        }),
      });
      setVerifyResult(
        res.valid && target.status === 'ACTIVE'
          ? `VALID — Timing-safe SHA-256 match for ${target.label} (expires ${target.expiresAt}).`
          : `INVALID or REVOKED — Token does not match active hash for ${target.label}.`
      );
    } catch (err) {
      setVerifyResult(err instanceof Error ? err.message : 'Verification error.');
    }
  };

  const activeInternalCount = internalTokens.filter((t) => t.status === 'ACTIVE').length;
  const revokedCount = internalTokens.filter((t) => t.status === 'REVOKED').length;
  const healthyIntegrations =
    (integrationsStatus.gmailOAuthSupported ? 1 : 0) +
    (integrationsStatus.mapsConfigured ? 1 : 0) +
    (integrationsStatus.geminiConfigured ? 1 : 0);

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Security · Credentials"
        title="Token & Credential Governance"
        description="Maintain strict separation between official external API metadata (Gmail OAuth, Google Maps, server-side Gemini) and SHA-256 hashed internal application tokens (`mm_int_...`)."
        icon={KeyRound}
        stats={[
          {
            label: 'Official APIs Healthy',
            value: `${healthyIntegrations} / 3`,
            hint: 'Gmail · Maps · Gemini',
            tone: healthyIntegrations >= 2 ? 'emerald' : 'amber',
          },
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
            title: 'Timing-Safe Verification',
            description: 'Validate any candidate `mm_int_...` key on the server with constant-time hash comparison.',
          },
          {
            step: '03',
            title: 'Instant Rotation & Revocation',
            description: 'Rotate compromised tokens or revoke them immediately with full audit logging.',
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
              Validity (Days)
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={ttlDays}
              onChange={(e) => {
                const n = Number(e.target.value);
                setTtlDays(Number.isFinite(n) ? Math.max(1, Math.min(365, Math.round(n))) : 90);
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={generating}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{generating ? 'Generating...' : 'Generate SHA-256 Token'}</span>
          </button>
        </form>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
            Internal Application Tokens ({internalTokens.length})
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="py-2.5 px-3">Label & Prefix</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Expires</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {internalTokens.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      No internal application tokens issued yet.
                    </td>
                  </tr>
                ) : (
                  internalTokens.map((tok) => (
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
                      <td className={`py-2.5 px-3 text-xs ${DISPLAY_COLORS.timestamp}`}>
                        {tok.expiresAt}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={tok.status === 'REVOKED'}
                            onClick={() => setActionTarget({ cred: tok, mode: 'ROTATE' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Rotate</span>
                          </button>
                          <button
                            type="button"
                            disabled={tok.status === 'REVOKED'}
                            onClick={() => setActionTarget({ cred: tok, mode: 'REVOKE' })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40 cursor-pointer"
                          >
                            <Ban className="w-3 h-3" />
                            <span>Revoke</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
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
                Verify Internal Token (Timing-Safe Server Hash Check)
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

      <ConfirmDialog
        open={Boolean(actionTarget)}
        title={actionTarget?.mode === 'REVOKE' ? 'Revoke Internal Token' : 'Rotate Internal Token'}
        description={
          actionTarget?.mode === 'REVOKE'
            ? `Revoke "${actionTarget.cred.label}"? Any worker using this token will immediately fail verification.`
            : `Rotate "${actionTarget?.cred.label}"? The previous token hash will be replaced immediately.`
        }
        confirmLabel={actionTarget?.mode === 'REVOKE' ? 'Revoke Token' : 'Rotate Token'}
        destructive={actionTarget?.mode === 'REVOKE'}
        busy={busyAction}
        onCancel={() => setActionTarget(null)}
        onConfirm={handleConfirmAction}
      />
    </div>
  );
}
