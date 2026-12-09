import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mail,
  Plus,
  Search,
  Edit3,
  Trash2,
  Power,
  CheckCircle2,
  AlertCircle,
  Link2,
  X,
  Eye,
  EyeOff,
  Inbox,
} from 'lucide-react';
import { EmailConnectionsView } from './EmailConnectionsView.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { ADMIN_ONLY_ERROR_MESSAGE } from '../lib/accessControl.ts';
import type {
  AdvertiserAccount,
  EmailConnection,
  GmailAccountRecord,
  ManagedRecordStatus,
  UsMailAccountRecord,
} from '../types/megamanager.ts';

interface GmailAccountsViewProps {
  gmailAccounts: GmailAccountRecord[];
  megaAccounts: AdvertiserAccount[];
  usMailAccounts: UsMailAccountRecord[];
  emailConnections: EmailConnection[];
  googleAccessToken: string | null;
  userEmail: string;
  canEdit: boolean;
  onReconnectGoogle: () => Promise<string | null>;
  onClearGoogleToken: () => void;
  onCreateOAuthConnection: (email: string) => Promise<void>;
  onUpdateOAuthConnection: (id: string, updates: Partial<EmailConnection>) => Promise<void>;
  onCreateGmailAccount: (
    payload: Omit<GmailAccountRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { password?: string }
  ) => Promise<string>;
  onUpdateGmailAccount: (
    id: string,
    updates: Partial<GmailAccountRecord> & { password?: string }
  ) => Promise<void>;
  onDeleteGmailAccount: (id: string, emailLabel: string) => Promise<void>;
  onRevealCredential: (credentialId: string) => Promise<string>;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function GmailAccountsView({
  gmailAccounts,
  megaAccounts,
  usMailAccounts,
  emailConnections,
  googleAccessToken,
  userEmail,
  canEdit,
  onReconnectGoogle,
  onClearGoogleToken,
  onCreateOAuthConnection,
  onUpdateOAuthConnection,
  onCreateGmailAccount,
  onUpdateGmailAccount,
  onDeleteGmailAccount,
  onRevealCredential,
  onNotify,
}: GmailAccountsViewProps) {
  const [subTab, setSubTab] = useState<'directory' | 'oauth'>('directory');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ManagedRecordStatus>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<GmailAccountRecord | null>(null);
  const [formEmail, setFormEmail] = useState('');
  const [formProvider, setFormProvider] = useState('gmail.com');
  const [formPassword, setFormPassword] = useState('');
  const [formStatus, setFormStatus] = useState<ManagedRecordStatus>('ACTIVE');
  const [formMegaId, setFormMegaId] = useState('');
  const [formUsMailId, setFormUsMailId] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<GmailAccountRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, string>>({});

  const megaById = useMemo(() => new Map(megaAccounts.map((a) => [a.id, a])), [megaAccounts]);
  const usMailById = useMemo(() => new Map(usMailAccounts.map((u) => [u.id, u])), [usMailAccounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gmailAccounts.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!q) return true;
      const megaLabel = item.linkedMegaAccountId
        ? megaById.get(item.linkedMegaAccountId)?.advertiserName || ''
        : '';
      const usMailLabel = item.linkedUsMailId
        ? usMailById.get(item.linkedUsMailId)?.email || ''
        : '';
      return (
        item.email.toLowerCase().includes(q) ||
        item.provider.toLowerCase().includes(q) ||
        megaLabel.toLowerCase().includes(q) ||
        usMailLabel.toLowerCase().includes(q)
      );
    });
  }, [gmailAccounts, search, statusFilter, megaById, usMailById]);

  const activeCount = gmailAccounts.filter((g) => g.status === 'ACTIVE').length;
  const oauthCount = emailConnections.filter((c) => c.connectionHealth === 'HEALTHY').length;
  const linkedCount = gmailAccounts.filter((g) => g.linkedMegaAccountId || g.linkedUsMailId).length;

  const openAdd = () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setEditing(null);
    setFormEmail('');
    setFormProvider('gmail.com');
    setFormPassword('');
    setFormStatus('ACTIVE');
    setFormMegaId('');
    setFormUsMailId('');
    setFormNotes('');
    setModalOpen(true);
  };

  const openEdit = (item: GmailAccountRecord) => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setEditing(item);
    setFormEmail(item.email);
    setFormProvider(item.provider || 'gmail.com');
    setFormPassword('');
    setFormStatus(item.status);
    setFormMegaId(item.linkedMegaAccountId || '');
    setFormUsMailId(item.linkedUsMailId || '');
    setFormNotes(item.notes || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setSaving(true);
    try {
      const oauthMatch = emailConnections.find(
        (c) => c.email.trim().toLowerCase() === formEmail.trim().toLowerCase()
      );
      if (editing) {
        await onUpdateGmailAccount(editing.id, {
          email: formEmail.trim(),
          provider: formProvider.trim() || 'gmail.com',
          status: formStatus,
          linkedMegaAccountId: formMegaId || '',
          linkedUsMailId: formUsMailId || '',
          notes: formNotes.trim(),
          password: formPassword.trim() || undefined,
        });
        onNotify('Gmail Updated', `Updated ${formEmail.trim()}.`, 'success');
      } else {
        await onCreateGmailAccount({
          email: formEmail.trim(),
          provider: formProvider.trim() || 'gmail.com',
          status: formStatus,
          oauthConnected: Boolean(oauthMatch && oauthMatch.connectionHealth === 'HEALTHY'),
          connectionHealth: oauthMatch ? oauthMatch.connectionHealth : 'NEEDS_REAUTH',
          linkedMegaAccountId: formMegaId || undefined,
          linkedUsMailId: formUsMailId || undefined,
          notes: formNotes.trim(),
          password: formPassword.trim() || undefined,
        });
        onNotify('Gmail Added', `Added ${formEmail.trim()} to Gmail directory.`, 'success');
      }
      setModalOpen(false);
      setFormPassword('');
    } catch (err) {
      onNotify('Save Failed', err instanceof Error ? err.message : 'Unable to save Gmail record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (item: GmailAccountRecord) => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    const nextStatus: ManagedRecordStatus = item.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await onUpdateGmailAccount(item.id, { status: nextStatus });
      onNotify(
        nextStatus === 'ACTIVE' ? 'Gmail Activated' : 'Gmail Deactivated',
        `${item.email} is now ${nextStatus}.`,
        'success'
      );
    } catch (err) {
      onNotify('Status Update Failed', err instanceof Error ? err.message : 'Unable to update.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-card-gmail text-white rounded-2xl p-5 shadow-md flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-blue-100">Gmail Directory</p>
            <p className="text-3xl font-bold font-display tabular-nums mt-1">{gmailAccounts.length}</p>
            <p className="text-xs text-emerald-200 mt-1 tabular-nums">↑ {activeCount} Active</p>
          </div>
          <span className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center">
            <Mail className="w-6 h-6" />
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">OAuth Connected</p>
            <p className="text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums mt-1">
              {oauthCount}
            </p>
            <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">
              {googleAccessToken ? 'Session active' : 'Authorize to scan'}
            </p>
          </div>
          <span className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Linked Records</p>
            <p className="text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums mt-1">
              {linkedCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Mega &amp; US Mail pairs</p>
          </div>
          <span className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center">
            <Link2 className="w-5 h-5" />
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Inactive / Pending</p>
            <p className="text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums mt-1">
              {gmailAccounts.length - activeCount}
            </p>
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">Review needed</p>
          </div>
          <span className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
            <AlertCircle className="w-5 h-5" />
          </span>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setSubTab('directory')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'directory'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>Gmail Accounts ({gmailAccounts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('oauth')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'oauth'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Inbox className="w-4 h-4" />
            <span>Google OAuth &amp; Live Inbox ({emailConnections.length})</span>
          </button>
        </div>

        {subTab === 'directory' && canEdit && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Gmail Account</span>
          </button>
        )}
      </div>

      {subTab === 'oauth' ? (
        <EmailConnectionsView
          connections={emailConnections}
          googleAccessToken={googleAccessToken}
          userEmail={userEmail}
          onReconnectGoogle={onReconnectGoogle}
          onClearGoogleToken={onClearGoogleToken}
          onCreateConnection={onCreateOAuthConnection}
          onUpdateConnection={onUpdateOAuthConnection}
          onNotify={onNotify}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Gmail Accounts Directory ({filtered.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Gmail, Mega, US Mail..."
                  className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ManagedRecordStatus)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="PENDING">Pending</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto px-4 pt-3 pb-4">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-table-navy text-white font-semibold">
                  <th className="py-3 px-3 rounded-tl-xl">Gmail Email</th>
                  <th className="py-3 px-3">Provider</th>
                  <th className="py-3 px-3">Password</th>
                  <th className="py-3 px-3">Linked Mega Account</th>
                  <th className="py-3 px-3">Linked US Mail</th>
                  <th className="py-3 px-3">OAuth Status</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Last Updated</th>
                  <th className="py-3 px-3 rounded-tr-xl text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No Gmail records found. Click &quot;Add Gmail Account&quot; or connect via Google OAuth.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const mega = item.linkedMegaAccountId ? megaById.get(item.linkedMegaAccountId) : null;
                    const usMail = item.linkedUsMailId ? usMailById.get(item.linkedUsMailId) : null;
                    const oauthConn = emailConnections.find(
                      (c) => c.email.toLowerCase() === item.email.toLowerCase()
                    );
                    const secret = revealed[item.id];
                    return (
                      <tr key={item.id} className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {item.email}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{item.provider}</td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {item.credentialId ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-mono tracking-wider">{secret || '••••••••'}</span>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (secret) {
                                      setRevealed((p) => {
                                        const next = { ...p };
                                        delete next[item.id];
                                        return next;
                                      });
                                      return;
                                    }
                                    try {
                                      const val = await onRevealCredential(item.credentialId!);
                                      setRevealed((p) => ({ ...p, [item.id]: val }));
                                    } catch (err) {
                                      onNotify('Decrypt Failed', err instanceof Error ? err.message : 'Error', 'error');
                                    }
                                  }}
                                  className="p-1 text-slate-400 hover:text-blue-600 cursor-pointer"
                                  title={secret ? 'Hide' : 'Reveal password'}
                                >
                                  {secret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">Not set</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                          {mega ? `${mega.advertiserName} (${mega.accountCode})` : '—'}
                        </td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                          {usMail ? usMail.email : '—'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-[11px] font-semibold ${
                              oauthConn?.connectionHealth === 'HEALTHY' || item.oauthConnected
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {oauthConn?.connectionHealth || item.connectionHealth}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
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
                        <td className="py-3 px-3 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {item.lastUpdatedAt ? new Date(item.lastUpdatedAt).toLocaleString() : '—'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleStatus(item)}
                              title={item.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-pointer"
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              title="Edit Gmail record"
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
                                setDeleteTarget(item);
                              }}
                              title="Delete Gmail record"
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

      {/* Add / Edit Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !saving) setModalOpen(false);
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
                  {editing ? 'Edit Gmail Account' : 'Add Gmail Account'}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Gmail Email *</span>
                  <input
                    required
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="user@gmail.com"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Provider Label</span>
                    <input
                      value={formProvider}
                      onChange={(e) => setFormProvider(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Status</span>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as ManagedRecordStatus)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="PENDING">PENDING</option>
                      <option value="INACTIVE">INACTIVE</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Password (Encrypted at Rest)
                  </span>
                  <input
                    type="password"
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder={editing?.credentialId ? 'Leave blank to keep existing' : 'Optional encrypted credential'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Associate Mega Account</span>
                    <select
                      value={formMegaId}
                      onChange={(e) => setFormMegaId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {megaAccounts.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.advertiserName} ({m.accountCode})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Associate US Mail</span>
                    <select
                      value={formUsMailId}
                      onChange={(e) => setFormUsMailId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {usMailAccounts.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.email}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Notes</span>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Gmail Account'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Gmail Account?"
        description={`Remove "${deleteTarget?.email}" from the Gmail directory?`}
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await onDeleteGmailAccount(deleteTarget.id, deleteTarget.email);
            setDeleteTarget(null);
            onNotify('Deleted', `Removed ${deleteTarget.email}.`, 'info');
          } catch (err) {
            onNotify('Delete Failed', err instanceof Error ? err.message : 'Unable to delete.', 'error');
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
