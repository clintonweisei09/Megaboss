import { Shield, Users, Sun, Moon, Database, Settings } from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import {
  AUTHORIZED_ADMIN_EMAIL,
  formatUserRoleLabel,
  isAuthorizedAdminEmail,
} from '../lib/accessControl.ts';
import type { UserProfile, UserRole } from '../types/megamanager.ts';

interface SettingsViewProps {
  currentUserProfile: UserProfile | null;
  userEmail?: string;
  users: UserProfile[];
  isSuperAdmin: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onUpdateUserRole: (targetUid: string, role: UserRole, status: UserProfile['status']) => Promise<void>;
  onOpenBackendDb?: () => void;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const ROLE_CAPABILITIES: { key: string; label: string; summary: string }[] = [
  {
    key: 'super_admin',
    label: 'Super Admin',
    summary: `Exclusive to ${AUTHORIZED_ADMIN_EMAIL}. Full privilege to upload CSVs and photos, create, edit, delete accounts, manage ads, tokens, integrations, and change settings.`,
  },
  {
    key: 'subscriber',
    label: 'Subscriber',
    summary: 'Default role for all other Google accounts. Strictly read-only access with no privilege to upload, edit, delete, or change anything in the workspace.',
  },
];

export function SettingsView({
  currentUserProfile,
  userEmail,
  users,
  isSuperAdmin,
  theme,
  onToggleTheme,
  onUpdateUserRole,
  onOpenBackendDb,
  onNotify,
}: SettingsViewProps) {
  const activeEmail = currentUserProfile?.email || userEmail || '';
  const activeRoleLabel = isSuperAdmin
    ? 'Super Admin'
    : formatUserRoleLabel(currentUserProfile?.role, activeEmail || undefined);

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Administration · Settings"
        title="Settings & Access Control"
        description="Configure workspace appearance, review single-administrator access control rules, and inspect the member directory."
        icon={Settings}
        stats={[
          {
            label: 'Your Workspace Role',
            value: activeRoleLabel,
            hint: activeEmail || 'Authenticated',
            tone: isSuperAdmin ? 'emerald' : 'blue',
          },
          {
            label: 'Member Directory',
            value: users.length,
            hint: 'Synced workspace profiles',
          },
          {
            label: 'Interface Theme',
            value: theme === 'dark' ? 'Dark' : 'Light',
            hint: 'Click to toggle theme',
            onClick: onToggleTheme,
          },
          {
            label: 'Write Access',
            value: isSuperAdmin ? 'Full Access' : 'View Only',
            hint: isSuperAdmin ? 'Authorized admin email' : 'Subscriber mode',
            tone: isSuperAdmin ? 'emerald' : 'amber',
          },
        ]}
        actions={[
          ...(onOpenBackendDb
            ? [
                {
                  label: 'Backend & Database',
                  icon: Database,
                  onClick: onOpenBackendDb,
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
            description: `Only ${AUTHORIZED_ADMIN_EMAIL} can upload files, edit profiles, delete records, or modify settings.`,
          },
          {
            step: '02',
            title: 'Subscriber Read-Only',
            description: 'Every other user who joins via Google Sign-In is assigned the Subscriber role with view-only access.',
          },
          {
            step: '03',
            title: 'Persistent Preferences',
            description: 'Theme selection is saved locally in your browser without altering workspace records.',
          },
        ]}
      />

      {/* Appearance & Session */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
          Workspace Theme &amp; Session
        </h3>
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
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>Switch to {theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
        {activeEmail && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <p>
              Signed in as <span className={DISPLAY_COLORS.email}>{activeEmail}</span>
            </p>
            <p>
              Assigned role: <span className={DISPLAY_COLORS.action}>{activeRoleLabel}</span>
            </p>
          </div>
        )}
      </div>

      {/* Role Matrix */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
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
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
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
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">User</th>
                <th className="py-2.5 px-3">Email</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3">Status</th>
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
