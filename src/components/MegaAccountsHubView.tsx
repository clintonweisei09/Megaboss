import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mail,
  Plus,
  Search,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  X,
  Users,
  Megaphone,
  ShieldCheck,
  MapPin,
  Cpu,
  KeyRound,
  FileBarChart2,
  Layers,
  Info,
} from 'lucide-react';
import { AccountsView } from './AccountsView.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import type { CompleteAccountCreatedResult, CompleteAccountFormInput } from './DashboardView.tsx';
import { ADMIN_ONLY_ERROR_MESSAGE } from '../lib/accessControl.ts';
import type { ReplaceDemoSandboxResult } from '../lib/firestoreService.ts';
import type {
  Advertisement,
  AdvertisementLocation,
  AdvertiserAccount,
  AuditLog,
  AuthorizedIpRecord,
  GmailAccountRecord,
  IntegrationCredential,
  ManagedRecordStatus,
  NavSection,
  UsMailAccountRecord,
  VerificationRecord,
} from '../types/megamanager.ts';

interface MegaAccountsHubViewProps {
  accounts: AdvertiserAccount[];
  gmailAccounts: GmailAccountRecord[];
  usMailAccounts: UsMailAccountRecord[];
  authorizedIps: AuthorizedIpRecord[];
  advertisements: Advertisement[];
  locations: AdvertisementLocation[];
  auditLogs: AuditLog[];
  verifications: VerificationRecord[];
  canEdit: boolean;
  initialInspectAccountId?: string | null;
  onConsumeInitialInspectAccount?: () => void;
  onNavigate: (section: NavSection) => void;
  onCreateCompleteAccount?: (input: CompleteAccountFormInput) => Promise<CompleteAccountCreatedResult | void>;
  onCreateAccount: (payload: Omit<AdvertiserAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  onUpdateAccount: (id: string, updates: Partial<AdvertiserAccount>) => Promise<void>;
  onDeleteAccount: (id: string, accountCode: string) => Promise<void>;
  onReplaceDemoWithProduction?: (
    onProgress?: (done: number, total: number, phase: string) => void
  ) => Promise<ReplaceDemoSandboxResult>;
  onAutoPostAd: (payload: Omit<Advertisement, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  onSaveProfileTokenCredential: (
    payload: Omit<IntegrationCredential, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onEditAd?: (ad: Advertisement) => void;
  onCreateUsMail: (
    payload: Omit<UsMailAccountRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { password?: string }
  ) => Promise<string>;
  onUpdateUsMail: (
    id: string,
    updates: Partial<UsMailAccountRecord> & { password?: string }
  ) => Promise<void>;
  onDeleteUsMail: (id: string, emailLabel: string) => Promise<void>;
  onRevealCredential: (credentialId: string) => Promise<string>;
  ephemeralProfileTokens?: Record<string, string>;
  onRegisterEphemeralToken?: (accountId: string, plaintext: string) => void;
  onCopyFirestoreRules?: () => Promise<void> | void;
  firebaseRulesUrl?: string;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const OPERATIONS_SHORTCUTS: Array<{ id: NavSection; label: string; icon: typeof Megaphone }> = [
  { id: 'advertisements', label: 'Advertisements', icon: Megaphone },
  { id: 'verifications', label: 'Verifications', icon: ShieldCheck },
  { id: 'campaigns', label: 'Campaigns', icon: Layers },
  { id: 'locations', label: 'US Locations', icon: MapPin },
  { id: 'automation_dashboard', label: 'Automation Dashboard', icon: Cpu },
  { id: 'tokens', label: 'Token Vault', icon: KeyRound },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
];

export function MegaAccountsHubView({
  accounts,
  gmailAccounts,
  usMailAccounts,
  authorizedIps,
  advertisements,
  locations,
  auditLogs,
  verifications,
  canEdit,
  initialInspectAccountId,
  onConsumeInitialInspectAccount,
  onNavigate,
  onCreateCompleteAccount,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onReplaceDemoWithProduction,
  onAutoPostAd,
  onSaveProfileTokenCredential,
  onEditAd,
  onCreateUsMail,
  onUpdateUsMail,
  onDeleteUsMail,
  onRevealCredential,
  ephemeralProfileTokens,
  onRegisterEphemeralToken,
  onCopyFirestoreRules,
  firebaseRulesUrl,
  onNotify,
}: MegaAccountsHubViewProps) {
  const [subTab, setSubTab] = useState<'mega' | 'usmail'>('mega');

  // US Mail State
  const [usSearch, setUsSearch] = useState('');
  const [usModalOpen, setUsModalOpen] = useState(false);
  const [editingUsMail, setEditingUsMail] = useState<UsMailAccountRecord | null>(null);
  const [usEmail, setUsEmail] = useState('');
  const [usProvider, setUsProvider] = useState('usmail.com');
  const [usPassword, setUsPassword] = useState('');
  const [usStatus, setUsStatus] = useState<ManagedRecordStatus>('ACTIVE');
  const [usGmailId, setUsGmailId] = useState('');
  const [usMegaId, setUsMegaId] = useState('');
  const [usIpId, setUsIpId] = useState('');
  const [usNotes, setUsNotes] = useState('');
  const [savingUsMail, setSavingUsMail] = useState(false);
  const [deleteUsTarget, setDeleteUsTarget] = useState<UsMailAccountRecord | null>(null);
  const [deletingUs, setDeletingUs] = useState(false);
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, string>>({});

  const gmailById = useMemo(() => new Map(gmailAccounts.map((g) => [g.id, g])), [gmailAccounts]);
  const megaById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const ipById = useMemo(() => new Map(authorizedIps.map((ip) => [ip.id, ip])), [authorizedIps]);

  const filteredUsMail = useMemo(() => {
    const q = usSearch.trim().toLowerCase();
    if (!q) return usMailAccounts;
    return usMailAccounts.filter((u) => {
      const g = u.linkedGmailId ? gmailById.get(u.linkedGmailId)?.email || '' : '';
      const m = u.linkedMegaAccountId ? megaById.get(u.linkedMegaAccountId)?.advertiserName || '' : '';
      return u.email.toLowerCase().includes(q) || g.toLowerCase().includes(q) || m.toLowerCase().includes(q);
    });
  }, [usMailAccounts, usSearch, gmailById, megaById]);

  const openAddUsMail = () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setEditingUsMail(null);
    setUsEmail('');
    setUsProvider('usmail.com');
    setUsPassword('');
    setUsStatus('ACTIVE');
    setUsGmailId('');
    setUsMegaId('');
    setUsIpId('');
    setUsNotes('');
    setUsModalOpen(true);
  };

  const openEditUsMail = (item: UsMailAccountRecord) => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setEditingUsMail(item);
    setUsEmail(item.email);
    setUsProvider(item.provider || 'usmail.com');
    setUsPassword('');
    setUsStatus(item.status);
    setUsGmailId(item.linkedGmailId || '');
    setUsMegaId(item.linkedMegaAccountId || '');
    setUsIpId(item.assignedIpId || '');
    setUsNotes(item.notes || '');
    setUsModalOpen(true);
  };

  const handleSaveUsMail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setSavingUsMail(true);
    try {
      if (editingUsMail) {
        await onUpdateUsMail(editingUsMail.id, {
          email: usEmail.trim(),
          provider: usProvider.trim() || 'usmail.com',
          status: usStatus,
          linkedGmailId: usGmailId || '',
          linkedMegaAccountId: usMegaId || '',
          assignedIpId: usIpId || '',
          notes: usNotes.trim(),
          password: usPassword.trim() || undefined,
        });
        onNotify('US Mail Updated', `Saved ${usEmail.trim()}.`, 'success');
      } else {
        await onCreateUsMail({
          email: usEmail.trim(),
          provider: usProvider.trim() || 'usmail.com',
          status: usStatus,
          linkedGmailId: usGmailId || undefined,
          linkedMegaAccountId: usMegaId || undefined,
          assignedIpId: usIpId || undefined,
          notes: usNotes.trim(),
          password: usPassword.trim() || undefined,
        });
        onNotify('US Mail Added', `Added ${usEmail.trim()}.`, 'success');
      }
      setUsModalOpen(false);
      setUsPassword('');
    } catch (err) {
      onNotify('Save Failed', err instanceof Error ? err.message : 'Unable to save US Mail.', 'error');
    } finally {
      setSavingUsMail(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Honest Third-Party Integration Notice */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-start gap-3">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong>Authorized Account Directory:</strong> Manage MegaPersonals records, US Mail links, CSV imports,
            and assigned IP addresses. Third-party account status reflects operator records unless an official authorized
            integration confirms it.
          </p>
        </div>

        {/* Operations Modules Bar */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {OPERATIONS_SHORTCUTS.map((op) => {
            const Icon = op.icon;
            return (
              <button
                key={op.id}
                type="button"
                onClick={() => onNavigate(op.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-blue-50 hover:border-blue-200 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{op.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mega vs US Mail Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setSubTab('mega')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'mega'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>MegaPersonals Accounts ({accounts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('usmail')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'usmail'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>US Mail Accounts ({usMailAccounts.length})</span>
          </button>
        </div>

        {subTab === 'usmail' && canEdit && (
          <button
            type="button"
            onClick={openAddUsMail}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add US Mail Account</span>
          </button>
        )}
      </div>

      {subTab === 'mega' ? (
        <AccountsView
          accounts={accounts}
          advertisements={advertisements}
          locations={locations}
          auditLogs={auditLogs}
          verifications={verifications}
          authorizedIps={authorizedIps}
          canEdit={canEdit}
          initialInspectAccountId={initialInspectAccountId}
          onConsumeInitialInspectAccount={onConsumeInitialInspectAccount}
          onCreateCompleteAccount={onCreateCompleteAccount}
          onCreateAccount={onCreateAccount}
          onUpdateAccount={onUpdateAccount}
          onDeleteAccount={onDeleteAccount}
          onReplaceDemoWithProduction={onReplaceDemoWithProduction}
          onAutoPostAd={onAutoPostAd}
          onSaveProfileTokenCredential={onSaveProfileTokenCredential}
          ephemeralProfileTokens={ephemeralProfileTokens}
          onRegisterEphemeralToken={onRegisterEphemeralToken}
          onEditAd={onEditAd}
          onCopyFirestoreRules={onCopyFirestoreRules}
          firebaseRulesUrl={firebaseRulesUrl}
          onNotify={onNotify}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              US Mail Accounts Directory ({filteredUsMail.length})
            </h3>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={usSearch}
                onChange={(e) => setUsSearch(e.target.value)}
                placeholder="Search US Mail, Gmail, Mega..."
                className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="overflow-x-auto px-4 pt-3 pb-4">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-table-navy text-white font-semibold">
                  <th className="py-3 px-3 rounded-tl-xl">US Mail Email</th>
                  <th className="py-3 px-3">Password</th>
                  <th className="py-3 px-3">Linked Gmail</th>
                  <th className="py-3 px-3">Linked Mega Account</th>
                  <th className="py-3 px-3">Assigned IP</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 rounded-tr-xl text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsMail.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No US Mail records added yet. Click &quot;Add US Mail Account&quot; to link one.
                    </td>
                  </tr>
                ) : (
                  filteredUsMail.map((item) => {
                    const gmail = item.linkedGmailId ? gmailById.get(item.linkedGmailId) : null;
                    const mega = item.linkedMegaAccountId ? megaById.get(item.linkedMegaAccountId) : null;
                    const ip = item.assignedIpId ? ipById.get(item.assignedIpId) : null;
                    const secret = revealedSecrets[item.id];
                    return (
                      <tr key={item.id} className="hover:bg-emerald-50/35 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 font-semibold text-slate-900 dark:text-white">{item.email}</td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {item.credentialId ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-mono tracking-wider">{secret || '••••••••'}</span>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (secret) {
                                      setRevealedSecrets((p) => {
                                        const next = { ...p };
                                        delete next[item.id];
                                        return next;
                                      });
                                      return;
                                    }
                                    try {
                                      const val = await onRevealCredential(item.credentialId!);
                                      setRevealedSecrets((p) => ({ ...p, [item.id]: val }));
                                    } catch (err) {
                                      onNotify('Decrypt Failed', err instanceof Error ? err.message : 'Error', 'error');
                                    }
                                  }}
                                  className="p-1 text-slate-400 hover:text-blue-600 cursor-pointer"
                                >
                                  {secret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">Not set</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-300">{gmail ? gmail.email : '—'}</td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                          {mega ? `${mega.advertiserName} (${mega.accountCode})` : '—'}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300">
                          {ip ? ip.ipAddress : '—'}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                              item.status === 'ACTIVE'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : item.status === 'PENDING'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditUsMail(item)}
                              className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (!canEdit) {
                                  onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
                                  return;
                                }
                                setDeleteUsTarget(item);
                              }}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        </div>
      )}

      {/* US Mail Modal */}
      <AnimatePresence>
        {usModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !savingUsMail) setUsModalOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {editingUsMail ? 'Edit US Mail Account' : 'Add US Mail Account'}
                </h3>
                <button
                  type="button"
                  onClick={() => setUsModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveUsMail} className="p-6 space-y-4 text-xs">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">US Mail Address *</span>
                  <input
                    required
                    type="email"
                    value={usEmail}
                    onChange={(e) => setUsEmail(e.target.value)}
                    placeholder="user@usmail.com"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Provider</span>
                    <input
                      value={usProvider}
                      onChange={(e) => setUsProvider(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Status</span>
                    <select
                      value={usStatus}
                      onChange={(e) => setUsStatus(e.target.value as ManagedRecordStatus)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="PENDING">PENDING</option>
                      <option value="INACTIVE">INACTIVE</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Password (Encrypted)</span>
                  <input
                    type="password"
                    value={usPassword}
                    onChange={(e) => setUsPassword(e.target.value)}
                    placeholder={editingUsMail?.credentialId ? 'Leave blank to keep existing' : 'Optional encrypted credential'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>

                <div className="grid grid-cols-3 gap-2.5">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Gmail</span>
                    <select
                      value={usGmailId}
                      onChange={(e) => setUsGmailId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {gmailAccounts.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.email}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Mega Account</span>
                    <select
                      value={usMegaId}
                      onChange={(e) => setUsMegaId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.advertiserName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">IP Address</span>
                    <select
                      value={usIpId}
                      onChange={(e) => setUsIpId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {authorizedIps.map((ip) => (
                        <option key={ip.id} value={ip.id}>
                          {ip.ipAddress}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setUsModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingUsMail}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    {savingUsMail ? 'Saving...' : editingUsMail ? 'Save Changes' : 'Add US Mail'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(deleteUsTarget)}
        title="Delete US Mail Account?"
        description={`Remove "${deleteUsTarget?.email}" from US Mail directory?`}
        confirmLabel="Delete"
        destructive
        busy={deletingUs}
        onCancel={() => setDeleteUsTarget(null)}
        onConfirm={async () => {
          if (!deleteUsTarget) return;
          setDeletingUs(true);
          try {
            await onDeleteUsMail(deleteUsTarget.id, deleteUsTarget.email);
            setDeleteUsTarget(null);
            onNotify('Deleted', `Removed ${deleteUsTarget.email}.`, 'info');
          } catch (err) {
            onNotify('Delete Failed', err instanceof Error ? err.message : 'Unable to delete.', 'error');
          } finally {
            setDeletingUs(false);
          }
        }}
      />
    </div>
  );
}
