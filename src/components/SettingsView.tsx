import { useState } from 'react';
import {
  Shield,
  Users,
  Sun,
  Moon,
  Settings,
  KeyRound,
  Globe,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  Volume2,
  Play,
} from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import {
  ALERT_TONE_OPTIONS,
  playSecurityAlertTone,
  type SecurityAlertPrefs,
  type SecurityAlertTone,
} from '../lib/alertAudio.ts';
import {
  AUTHORIZED_ADMIN_EMAIL,
  formatUserRoleLabel,
  isAuthorizedAdminEmail,
} from '../lib/accessControl.ts';
import type { NavSection, UserProfile, UserRole } from '../types/megamanager.ts';

interface SettingsViewProps {
  currentUserProfile: UserProfile | null;
  userEmail?: string;
  users: UserProfile[];
  isSuperAdmin: boolean;
  theme: 'light' | 'dark';
  clientIp?: string;
  clientCountryCode?: string;
  enforcementMode?: 'MONITOR' | 'ENFORCE';
  vaultStatus?: {
    configured: boolean;
    keyVersion: string;
    algorithm: string;
    warning: string | null;
  } | null;
  gmailOAuthConnected?: boolean;
  lastSignInTime?: string | null;
  alertPrefs?: SecurityAlertPrefs;
  onUpdateAlertPrefs?: (next: SecurityAlertPrefs) => void;
  onToggleTheme: () => void;
  onUpdateUserRole: (targetUid: string, role: UserRole, status: UserProfile['status']) => Promise<void>;
  onChangeEnforcementMode?: (mode: 'MONITOR' | 'ENFORCE') => Promise<void>;
  onClearGoogleToken?: () => void;
  onSignOut?: () => void;
  onNavigate?: (section: NavSection) => void;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const ROLE_CAPABILITIES: { key: string; label: string; summary: string }[] = [
  {
    key: 'super_admin',
    label: 'Super Admin',
    summary: `Exclusive to ${AUTHORIZED_ADMIN_EMAIL}. Full privilege to upload CSVs and photos, manage Gmail/Mega/US Mail accounts, encrypt credentials, manage IP allowlists, and change settings.`,
  },
  {
    key: 'subscriber',
    label: 'Subscriber',
    summary:
      'Default role for all other Google accounts. Strictly read-only access with no privilege to upload, reveal passwords, edit, delete, or change anything in the workspace.',
  },
];

export function SettingsView({
  currentUserProfile,
  userEmail,
  users,
  isSuperAdmin,
  theme,
  clientIp,
  clientCountryCode = 'US',
  enforcementMode = 'MONITOR',
  vaultStatus,
  gmailOAuthConnected = false,
  lastSignInTime,
  alertPrefs,
  onUpdateAlertPrefs,
  onToggleTheme,
  onUpdateUserRole,
  onChangeEnforcementMode,
  onClearGoogleToken,
  onSignOut,
  onNavigate,
  onNotify,
}: SettingsViewProps) {
  const activeEmail = currentUserProfile?.email || userEmail || '';
  const activeRoleLabel = isSuperAdmin
    ? 'Super Admin'
    : formatUserRoleLabel(currentUserProfile?.role, activeEmail || undefined);

  const [defaultEnv, setDefaultEnv] = useState<'production' | 'demo_sandbox'>(() => {
    const saved = window.localStorage.getItem('mm_default_env');
    return saved === 'demo_sandbox' ? 'demo_sandbox' : 'production';
  });
  const [defaultStatus, setDefaultStatus] = useState<'ACTIVE' | 'PENDING_VERIFICATION'>(() => {
    const saved = window.localStorage.getItem('mm_default_status');
    return saved === 'PENDING_VERIFICATION' ? 'PENDING_VERIFICATION' : 'ACTIVE';
  });
  const [switchingIpMode, setSwitchingIpMode] = useState(false);

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Administration · Settings & Security"
        title="Settings, Credential Vault & IP Policies"
        description="Configure account defaults, inspect AES-256-GCM credential encryption, manage IP allowlist enforcement, and review member access."
        icon={Settings}
        stats={[
          {
            label: 'Your Workspace Role',
            value: activeRoleLabel,
            hint: activeEmail || 'Authenticated',
            tone: isSuperAdmin ? 'emerald' : 'blue',
          },
          {
            label: 'Credential Vault',
            value: vaultStatus?.configured ? 'AES-256-GCM' : 'Session Key',
            hint: vaultStatus?.keyVersion || 'aes-256-gcm',
            tone: vaultStatus?.configured ? 'emerald' : 'amber',
          },
          {
            label: 'IP Restriction Mode',
            value: enforcementMode === 'ENFORCE' ? 'Strict Lock' : 'Monitor',
            hint: clientIp || 'Server IP check',
            tone: enforcementMode === 'ENFORCE' ? 'emerald' : 'blue',
          },
          {
            label: 'Member Directory',
            value: users.length,
            hint: theme === 'dark' ? 'Dark mode' : 'Light mode',
          },
        ]}
        actions={[
          ...(onNavigate
            ? [
                {
                  label: 'Manage Proxy / IP',
                  icon: Globe,
                  onClick: () => onNavigate('proxy_ip'),
                  variant: 'primary' as const,
                },
              ]
            : []),
          {
            label: theme === 'dark' ? 'Switch to Light' : 'Switch to Dark',
            icon: theme === 'dark' ? Sun : Moon,
            onClick: onToggleTheme,
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'Single-Admin Write Lock',
            description: `Only ${AUTHORIZED_ADMIN_EMAIL} can upload files, edit records, decrypt credentials, or modify IP rules.`,
          },
          {
            step: '02',
            title: 'AES-256-GCM Credential Vault',
            description: 'Passwords are encrypted server-side before saving and never returned in exports or logs.',
          },
          {
            step: '03',
            title: 'IPv4/IPv6 Login Policy',
            description: 'Switch between Monitor & Audit mode and Strict Allowlist Enforcement safely.',
          },
        ]}
      />

      {/* Vault Encryption & IP Restriction Policy Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Credential Vault Encryption Status
              </h3>
            </div>
            <StatusLabel status={vaultStatus?.configured ? 'ACTIVE' : 'PENDING'} />
          </div>

          <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2">
            <p>
              Cipher: <span className="font-mono font-semibold">{vaultStatus?.algorithm || 'aes-256-gcm'}</span> · Key
              profile: <span className="font-mono">{vaultStatus?.keyVersion || 'initializing'}</span>
            </p>
            {vaultStatus?.warning ? (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>{vaultStatus.warning}</span>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-2 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <span>
                  APP_ENCRYPTION_KEY is loaded from Secrets. Stored Gmail &amp; US Mail passwords remain decryptable
                  across server restarts.
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Login &amp; IP Restriction Policy
              </h3>
            </div>
            <StatusLabel status={enforcementMode === 'ENFORCE' ? 'ALLOWED' : 'ACTIVE'} />
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Current server policy:{' '}
            <strong>
              {enforcementMode === 'ENFORCE' ? 'Strict Allowlist Enforcement' : 'Monitor & Audit Only'}
            </strong>
            {clientIp ? ` (Observed session IP: ${clientIp} · Country: ${clientCountryCode})` : ''}. US Residents
            Only geo-check is active; enabling strict lock automatically authorizes your active US session IP.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('proxy_ip')}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Open Proxy / IP Allowlist
              </button>
            )}
            {isSuperAdmin && onChangeEnforcementMode && (
              <button
                type="button"
                disabled={switchingIpMode}
                onClick={async () => {
                  setSwitchingIpMode(true);
                  try {
                    await onChangeEnforcementMode(enforcementMode === 'ENFORCE' ? 'MONITOR' : 'ENFORCE');
                  } catch (err) {
                    onNotify(
                      'Policy Update Failed',
                      err instanceof Error ? err.message : 'Unable to update IP restriction policy.',
                      'error'
                    );
                  } finally {
                    setSwitchingIpMode(false);
                  }
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60 ${
                  enforcementMode === 'ENFORCE'
                    ? 'bg-amber-500 hover:bg-amber-600'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {switchingIpMode
                  ? 'Updating...'
                  : enforcementMode === 'ENFORCE'
                  ? 'Switch to Monitor Mode'
                  : 'Enable Strict IP Lock'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Appearance, Account Defaults & Active Session */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Appearance &amp; Account Defaults
            </h3>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Interface Color Mode</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Active mode: {theme === 'dark' ? 'Dark Slate' : 'Light Slate'}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>Switch to {theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Default Environment</span>
              <select
                value={defaultEnv}
                onChange={(e) => {
                  const val = e.target.value as 'production' | 'demo_sandbox';
                  setDefaultEnv(val);
                  window.localStorage.setItem('mm_default_env', val);
                  onNotify('Preference Saved', `New accounts default to ${val}.`, 'info');
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="production">Production</option>
                <option value="demo_sandbox">Demo Sandbox</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Default New Status</span>
              <select
                value={defaultStatus}
                onChange={(e) => {
                  const val = e.target.value as 'ACTIVE' | 'PENDING_VERIFICATION';
                  setDefaultStatus(val);
                  window.localStorage.setItem('mm_default_status', val);
                  onNotify('Preference Saved', `Default new status set to ${val}.`, 'info');
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="PENDING_VERIFICATION">PENDING VERIFICATION</option>
              </select>
            </label>
          </div>
        </div>

        {/* Active Session Management */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Active Session &amp; OAuth Management
          </h3>
          <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
            <p>
              Signed in as: <span className={DISPLAY_COLORS.email}>{activeEmail || 'Unknown'}</span>
            </p>
            <p>
              Assigned role: <span className={DISPLAY_COLORS.action}>{activeRoleLabel}</span>
            </p>
            {clientIp && (
              <p>
                Session IP: <span className="font-mono text-slate-800 dark:text-slate-200">{clientIp}</span>
              </p>
            )}
            {lastSignInTime && (
              <p>
                Last Sign-In: <span className="font-mono">{lastSignInTime}</span>
              </p>
            )}
            <p>
              Gmail OAuth Token:{' '}
              <span className={gmailOAuthConnected ? 'text-emerald-600 font-semibold' : 'text-slate-500'}>
                {gmailOAuthConnected ? 'Active for current session' : 'Not connected'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            {gmailOAuthConnected && onClearGoogleToken && (
              <button
                type="button"
                onClick={() => {
                  onClearGoogleToken();
                  onNotify('Gmail OAuth Cleared', 'Session Gmail OAuth token disconnected.', 'info');
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Disconnect Gmail OAuth Session
              </button>
            )}
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout Session</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Customizable Security Alert Audio & Popup Badges */}
      {alertPrefs && onUpdateAlertPrefs && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Urgent Security &amp; IP Alert Audio &amp; Popups
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Customize sound chimes and visual popup badges triggered by blocked IPs, revoked tokens, or urgent security events.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const played = playSecurityAlertTone({
                  ...alertPrefs,
                  enabled: true,
                  tone: alertPrefs.tone === 'silent' ? 'dual_beep' : alertPrefs.tone,
                });
                onNotify(
                  played ? 'Alert Tone Played' : 'Audio Unavailable',
                  played
                    ? `Played "${alertPrefs.tone}" at ${Math.round(alertPrefs.volume * 100)}% volume.`
                    : 'Your browser blocked Web Audio playback until a user interaction occurs.',
                  played ? 'info' : 'warning'
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Test Alert Sound</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Alert Tone Preset</span>
              <select
                value={alertPrefs.tone}
                onChange={(e) =>
                  onUpdateAlertPrefs({
                    ...alertPrefs,
                    tone: e.target.value as SecurityAlertTone,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {ALERT_TONE_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                Playback Volume ({Math.round(alertPrefs.volume * 100)}%)
              </span>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={Math.round(alertPrefs.volume * 100)}
                onChange={(e) =>
                  onUpdateAlertPrefs({
                    ...alertPrefs,
                    volume: Math.max(0.05, Math.min(1, Number(e.target.value) / 100)),
                  })
                }
                className="w-full accent-rose-600 mt-2"
              />
            </label>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertPrefs.enabled}
                  onChange={(e) =>
                    onUpdateAlertPrefs({ ...alertPrefs, enabled: e.target.checked })
                  }
                  className="rounded border-slate-300 text-rose-600"
                />
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Play sound on urgent alerts
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertPrefs.popupAutoShow}
                  onChange={(e) =>
                    onUpdateAlertPrefs({ ...alertPrefs, popupAutoShow: e.target.checked })
                  }
                  className="rounded border-slate-300 text-rose-600"
                />
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Auto-show popup badge drawer
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertPrefs.urgentOnly}
                  onChange={(e) =>
                    onUpdateAlertPrefs({ ...alertPrefs, urgentOnly: e.target.checked })
                  }
                  className="rounded border-slate-300 text-rose-600"
                />
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Trigger on urgent denials only
                </span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Role Matrix */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Access Control Policy
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ROLE_CAPABILITIES.map((rc) => (
            <div
              key={rc.key}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5"
            >
              <p className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">{rc.label}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{rc.summary}</p>
            </div>
          ))}
        </div>
      </div>

      {/* User Directory Management */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Member Directory ({users.length})
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? `Only ${AUTHORIZED_ADMIN_EMAIL} holds edit privileges; all other accounts remain Subscriber.`
              : `Subscriber read-only view — only ${AUTHORIZED_ADMIN_EMAIL} can manage accounts.`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-table-navy text-white text-xs font-semibold">
                <th className="py-2.5 px-3 rounded-tl-xl">User</th>
                <th className="py-2.5 px-3">Email</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3 rounded-tr-xl">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-500 dark:text-slate-400">
                    {activeEmail
                      ? `Signed in as ${activeEmail} (${activeRoleLabel}).`
                      : 'Your profile record will appear here once synced.'}
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const rowIsAdmin = isAuthorizedAdminEmail(u.email);
                  const rowRoleLabel = formatUserRoleLabel(u.role, u.email);
                  return (
                    <tr key={u.uid}>
                      <td className={`py-2.5 px-3 ${DISPLAY_COLORS.name}`}>{u.displayName}</td>
                      <td className={`py-2.5 px-3 text-xs ${DISPLAY_COLORS.email}`}>{u.email}</td>
                      <td className="py-2.5 px-3">
                        <span className={`text-xs ${DISPLAY_COLORS.action}`}>{rowRoleLabel}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        {isSuperAdmin && !rowIsAdmin && u.uid !== currentUserProfile?.uid ? (
                          <select
                            value={u.status}
                            onChange={async (e) => {
                              try {
                                await onUpdateUserRole(
                                  u.uid,
                                  'subscriber',
                                  e.target.value as UserProfile['status']
                                );
                                onNotify(
                                  'Status Updated',
                                  `${u.email} set to ${e.target.value} (Subscriber).`,
                                  'success'
                                );
                              } catch (err) {
                                onNotify(
                                  'Status Update Failed',
                                  err instanceof Error ? err.message : 'Unable to update status.',
                                  'error'
                                );
                              }
                            }}
                            className="px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          >
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="SUSPENDED">SUSPENDED</option>
                          </select>
                        ) : (
                          <StatusLabel status={u.status} />
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
