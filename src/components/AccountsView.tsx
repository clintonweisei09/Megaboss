import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Upload, Download, Search, Eye, Trash2, ArrowUpDown, X, Users } from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { TokensBadge } from './TokensBadge.tsx';
import { AccountDetailDrawer } from './AccountDetailDrawer.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { US_STATES, getCitiesByState } from '../data/usLocations.ts';
import {
  buildStarterWomenSeekMenAd,
  exportAccountsToCsv,
  getVariedStarterTokenBalance,
  SAMPLE_ACCOUNTS_CSV,
  type ParsedAccountRow,
} from '../lib/csvUtils.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import { apiFetch } from '../lib/apiClient.ts';
import type {
  AccountStatus,
  Advertisement,
  AdvertisementLocation,
  AdvertiserAccount,
  AuditLog,
  EnvironmentMode,
  IntegrationCredential,
  VerificationRecord,
} from '../types/megamanager.ts';

interface AccountsViewProps {
  accounts: AdvertiserAccount[];
  advertisements: Advertisement[];
  locations: AdvertisementLocation[];
  auditLogs: AuditLog[];
  verifications?: VerificationRecord[];
  onCreateAccount: (payload: Omit<AdvertiserAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  onUpdateAccount: (id: string, updates: Partial<AdvertiserAccount>) => Promise<void>;
  onDeleteAccount: (id: string, accountCode: string) => Promise<void>;
  onAutoPostAd: (payload: Omit<Advertisement, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  onSaveProfileTokenCredential: (
    payload: Omit<IntegrationCredential, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onEditAd?: (ad: Advertisement) => void;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function AccountsView({
  accounts,
  advertisements,
  locations,
  auditLogs,
  verifications = [],
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onAutoPostAd,
  onSaveProfileTokenCredential,
  onEditAd,
  onNotify,
}: AccountsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortField, setSortField] = useState<'accountCode' | 'advertiserName' | 'status'>('accountCode');
  const [sortAsc, setSortAsc] = useState(true);

  const [selectedAccount, setSelectedAccount] = useState<AdvertiserAccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdvertiserAccount | null>(null);
  // In-memory only (never persisted): one-time plaintext token copies keyed by accountId
  const [ephemeralProfileTokens, setEphemeralProfileTokens] = useState<Record<string, string>>({});

  // Add Account Modal
  const [addOpen, setAddOpen] = useState(false);
  const [accountCode, setAccountCode] = useState('');
  const [advertiserName, setAdvertiserName] = useState('');
  const [businessIdentifier, setBusinessIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<AccountStatus>('PENDING_VERIFICATION');
  const [primaryState, setPrimaryState] = useState('NY');
  const [primaryCity, setPrimaryCity] = useState('New York City');
  const [targetZip, setTargetZip] = useState('10019');
  const [environment, setEnvironment] = useState<EnvironmentMode>('production');
  const [tokenBalance, setTokenBalance] = useState<number>(() =>
    getVariedStarterTokenBalance(accounts.length + 1)
  );
  const [autoPostWomenSeekMen, setAutoPostWomenSeekMen] = useState<boolean>(true);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // CSV Import Modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_ACCOUNTS_CSV);
  const [csvPreview, setCsvPreview] = useState<ParsedAccountRow[] | null>(null);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

  const stateCities = useMemo(() => getCitiesByState(primaryState), [primaryState]);

  const phoneByAccountId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const v of verifications) {
      if (v.accountId && v.phoneMasked && !map[v.accountId]) {
        map[v.accountId] = v.phoneMasked;
      }
    }
    return map;
  }, [verifications]);

  const liveSelectedAccount = useMemo(
    () =>
      selectedAccount
        ? accounts.find((a) => a.id === selectedAccount.id) || selectedAccount
        : null,
    [selectedAccount, accounts]
  );

  const openAddModal = () => {
    setTokenBalance(getVariedStarterTokenBalance(accounts.length + Date.now()));
    setAddOpen(true);
  };

  const activeCount = useMemo(() => accounts.filter((a) => a.status === 'ACTIVE').length, [accounts]);
  const pendingVerCount = useMemo(
    () => accounts.filter((a) => a.status === 'PENDING_VERIFICATION' || a.status === 'PENDING_APPROVAL').length,
    [accounts]
  );
  const flaggedCount = useMemo(
    () => accounts.filter((a) => a.status === 'SUSPENDED' || a.status === 'DISABLED' || a.status === 'FAILED').length,
    [accounts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts
      .filter((a) => {
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (!q) return true;
        return (
          a.accountCode.toLowerCase().includes(q) ||
          a.advertiserName.toLowerCase().includes(q) ||
          a.email.toLowerCase().includes(q) ||
          a.primaryCity.toLowerCase().includes(q) ||
          a.primaryState.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const av = String(a[sortField] || '');
        const bv = String(b[sortField] || '');
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
  }, [accounts, search, statusFilter, sortField, sortAsc]);

  const toggleSort = (field: 'accountCode' | 'advertiserName' | 'status') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const handleStateChange = (newState: string) => {
    setPrimaryState(newState);
    const cities = getCitiesByState(newState);
    if (cities.length > 0) {
      setPrimaryCity(cities[0].name);
      setTargetZip(cities[0].zipCodes[0] || '10001');
    }
  };

  const generateTokenSafely = async () => {
    try {
      return await apiFetch<{
        plaintextTokenOnce: string;
        tokenPrefix: string;
        tokenHash: string;
        expiresAt: string;
      }>('/api/tokens/generate', {
        method: 'POST',
        body: JSON.stringify({ ttlDays: 90 }),
      });
    } catch {
      return null;
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const cleanCode = accountCode.trim();
      const cleanName = advertiserName.trim();
      const parsedBalance = Number(tokenBalance);
      const cleanBalance = Number.isFinite(parsedBalance)
        ? Math.max(0, Math.min(1000000, Math.round(parsedBalance)))
        : getVariedStarterTokenBalance(cleanCode);
      const generatedToken = await generateTokenSafely();

      const accountPayload: Omit<AdvertiserAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
        accountCode: cleanCode,
        advertiserName: cleanName,
        businessIdentifier: businessIdentifier.trim(),
        email: email.trim(),
        status,
        verificationStatus: 'PENDING_CONFIRMATION',
        availabilityStatus: status === 'ACTIVE' ? 'AVAILABLE' : 'PAUSED',
        primaryState,
        primaryCity,
        targetZip,
        environment,
        tokenBalance: cleanBalance,
        ...(generatedToken ? { profileTokenPrefix: generatedToken.tokenPrefix } : {}),
        notes: notes.trim(),
      };

      const newAccountId = await onCreateAccount(accountPayload);

      if (generatedToken) {
        await onSaveProfileTokenCredential({
          label: `${cleanCode} Profile Token`,
          tokenKind: 'INTERNAL_APP_TOKEN',
          provider: 'MEGAMANAGER_INTERNAL',
          tokenPrefix: generatedToken.tokenPrefix,
          tokenHash: generatedToken.tokenHash,
          status: 'ACTIVE',
          health: 'HEALTHY',
          scopes: ['profile:tokens', 'ad:women_seek_men'],
          expiresAt: generatedToken.expiresAt,
        });
        setEphemeralProfileTokens((prev) => ({
          ...prev,
          [newAccountId]: generatedToken.plaintextTokenOnce,
        }));
      }

      if (autoPostWomenSeekMen) {
        await onAutoPostAd(
          buildStarterWomenSeekMenAd({
            accountId: newAccountId,
            accountCode: cleanCode,
            advertiserName: cleanName,
            primaryCity,
            primaryState,
            targetZip,
            environment,
          })
        );
      }

      const openedAccount: AdvertiserAccount = {
        id: newAccountId,
        ownerId: '',
        ...accountPayload,
        lastSyncedAt: new Date().toISOString(),
      };
      setSelectedAccount(openedAccount);

      setAddOpen(false);
      setAccountCode('');
      setAdvertiserName('');
      setBusinessIdentifier('');
      setEmail('');
      setTokenBalance(getVariedStarterTokenBalance(accounts.length + 2));
      setAutoPostWomenSeekMen(true);
      setNotes('');

      onNotify(
        autoPostWomenSeekMen ? 'Account Created & Ad Auto-Posted' : 'Account Added',
        autoPostWomenSeekMen
          ? `Account ${cleanCode} created (${cleanBalance} tokens) and starter "WOMEN SEEK MEN" ad posted automatically for manual editing.`
          : `Authorized advertiser account ${cleanCode} saved (${cleanBalance} tokens).`,
        'success'
      );
    } catch (err) {
      onNotify('Failed to Add Account', err instanceof Error ? err.message : 'Unknown error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleValidateCsv = async () => {
    try {
      const res = await apiFetch<{ validRows: ParsedAccountRow[]; errors: string[] }>(
        '/api/accounts/validate-csv',
        {
          method: 'POST',
          body: JSON.stringify({ csvText }),
        }
      );
      setCsvPreview(res.validRows);
      setCsvErrors(res.errors);
    } catch (err) {
      onNotify('CSV Validation Error', err instanceof Error ? err.message : 'Failed to parse CSV', 'error');
    }
  };

  const handleImportCsvRows = async () => {
    if (!csvPreview || csvPreview.length === 0) return;
    setImporting(true);
    let importedCount = 0;
    const rowErrors: string[] = [];
    try {
      for (const row of csvPreview) {
        try {
          const generatedToken = await generateTokenSafely();
          const rowTokenBalance = Number.isFinite(row.tokenBalance)
            ? Math.max(0, Math.min(1000000, Math.round(row.tokenBalance)))
            : getVariedStarterTokenBalance(row.accountCode);

          const newAccountId = await onCreateAccount({
            accountCode: row.accountCode,
            advertiserName: row.advertiserName,
            businessIdentifier: row.businessIdentifier,
            email: row.email,
            status: row.status,
            verificationStatus: 'PENDING_CONFIRMATION',
            availabilityStatus: row.status === 'ACTIVE' ? 'AVAILABLE' : 'PAUSED',
            primaryState: row.primaryState,
            primaryCity: row.primaryCity,
            targetZip: row.targetZip,
            environment: 'production',
            tokenBalance: rowTokenBalance,
            ...(generatedToken ? { profileTokenPrefix: generatedToken.tokenPrefix } : {}),
            notes: row.notes || 'Imported via authorized CSV batch.',
          });

          if (generatedToken) {
            await onSaveProfileTokenCredential({
              label: `${row.accountCode} Profile Token`,
              tokenKind: 'INTERNAL_APP_TOKEN',
              provider: 'MEGAMANAGER_INTERNAL',
              tokenPrefix: generatedToken.tokenPrefix,
              tokenHash: generatedToken.tokenHash,
              status: 'ACTIVE',
              health: 'HEALTHY',
              scopes: ['profile:tokens', 'ad:women_seek_men'],
              expiresAt: generatedToken.expiresAt,
            });
            setEphemeralProfileTokens((prev) => ({
              ...prev,
              [newAccountId]: generatedToken.plaintextTokenOnce,
            }));
          }

          await onAutoPostAd(
            buildStarterWomenSeekMenAd({
              accountId: newAccountId,
              accountCode: row.accountCode,
              advertiserName: row.advertiserName,
              primaryCity: row.primaryCity,
              primaryState: row.primaryState,
              targetZip: row.targetZip,
              environment: 'production',
            })
          );
          importedCount += 1;
        } catch (rowErr) {
          rowErrors.push(
            `${row.accountCode}: ${rowErr instanceof Error ? rowErr.message : 'Failed to import row'}`
          );
        }
      }

      if (rowErrors.length > 0) {
        setCsvErrors(rowErrors);
        onNotify(
          'Partial CSV Import',
          `Imported ${importedCount} of ${csvPreview.length} rows; ${rowErrors.length} failed.`,
          'warning'
        );
      } else {
        setCsvOpen(false);
        setCsvPreview(null);
        setCsvErrors([]);
        onNotify(
          'CSV Import Completed',
          `Imported ${importedCount} account(s) with varied profile tokens and starter "WOMEN SEEK MEN" ads.`,
          'success'
        );
      }
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadCsv = () => {
    const csv = exportAccountsToCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `megamanager-accounts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <CategoryHomepage
        kicker="Directory · Accounts"
        title="Authorized Advertiser Accounts"
        description="Onboard, audit, import, and manage verified adult advertiser profiles with unique IDs, US primary markets, and manual verification attestations."
        icon={Users}
        stats={[
          {
            label: 'Total Directory',
            value: accounts.length,
            hint: 'Click to show all',
            active: statusFilter === 'ALL',
            onClick: () => setStatusFilter('ALL'),
          },
          {
            label: 'Active & Available',
            value: activeCount,
            hint: 'Filter active',
            active: statusFilter === 'ACTIVE',
            onClick: () => setStatusFilter('ACTIVE'),
            tone: 'emerald',
          },
          {
            label: 'Pending Verification',
            value: pendingVerCount,
            hint: 'Filter pending',
            active: statusFilter === 'PENDING_VERIFICATION',
            onClick: () => setStatusFilter('PENDING_VERIFICATION'),
            tone: 'amber',
          },
          {
            label: 'Suspended / Flagged',
            value: flaggedCount,
            hint: 'Filter suspended',
            active: statusFilter === 'SUSPENDED',
            onClick: () => setStatusFilter('SUSPENDED'),
            tone: flaggedCount > 0 ? 'red' : 'default',
          },
        ]}
        actions={[
          { label: 'Export CSV', icon: Download, onClick: handleDownloadCsv },
          { label: 'Import CSV', icon: Upload, onClick: () => setCsvOpen(true) },
          { label: 'Add Account', icon: Plus, onClick: openAddModal, variant: 'primary' },
        ]}
        steps={[
          {
            step: '01',
            title: 'Authorize Only',
            description: 'Only record accounts owned or explicitly authorized by their adult advertiser.',
          },
          {
            step: '02',
            title: 'CSV Guardrails',
            description: 'Server-side CSV validation automatically rejects plaintext passwords, cookies, or tokens.',
          },
          {
            step: '03',
            title: 'Manual Attestation',
            description: 'Open Details on any row to review ads, US locations, and record verified confirmation.',
          },
        ]}
      />

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, advertiser, email, city..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            aria-label="Filter by account status"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="PENDING_VERIFICATION">PENDING VERIFICATION</option>
            <option value="PENDING_APPROVAL">PENDING APPROVAL</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="DISABLED">DISABLED</option>
            <option value="FAILED">FAILED</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort('accountCode')} className="inline-flex items-center gap-1 cursor-pointer">
                    <span>Account ID</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort('advertiserName')} className="inline-flex items-center gap-1 cursor-pointer">
                    <span>Advertiser</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">US Target</th>
                <th className="px-4 py-3">Tokens</th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort('status')} className="inline-flex items-center gap-1 cursor-pointer">
                    <span>Status</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                    No matching advertiser accounts found.
                  </td>
                </tr>
              ) : (
                filtered.map((acc) => {
                  const matchedPhone = phoneByAccountId[acc.id];
                  const resolvedTokens =
                    typeof acc.tokenBalance === 'number'
                      ? acc.tokenBalance
                      : getVariedStarterTokenBalance(acc.accountCode);
                  return (
                    <tr
                      key={acc.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <div className={DISPLAY_COLORS.code}>{acc.accountCode}</div>
                        <div className="text-[11px] text-slate-400">
                          {acc.environment === 'demo_sandbox' ? 'DEMO' : 'PROD'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className={DISPLAY_COLORS.name}>{acc.advertiserName}</div>
                        <div className={`text-xs ${DISPLAY_COLORS.code}`}>{acc.businessIdentifier}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className={DISPLAY_COLORS.email}>{acc.email}</div>
                        {matchedPhone && (
                          <div className={`text-[11px] mt-0.5 ${DISPLAY_COLORS.phone}`}>{matchedPhone}</div>
                        )}
                      </td>
                      <td className={`px-4 py-3 text-xs whitespace-nowrap ${DISPLAY_COLORS.location}`}>
                        {acc.primaryCity}, {acc.primaryState} · <span className="font-mono">{acc.targetZip}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <TokensBadge
                          balance={resolvedTokens}
                          size="sm"
                          onClick={() => setSelectedAccount(acc)}
                          title={
                            acc.profileTokenPrefix
                              ? `Token prefix ${acc.profileTokenPrefix}... — click to open profile`
                              : 'Click to open profile tokens'
                          }
                        />
                      </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={acc.status} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={acc.verificationStatus} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedAccount(acc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Details</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(acc)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          aria-label={`Remove ${acc.accountCode}`}
                        >
                          <Trash2 className="w-4 h-4" />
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

      {/* Add Account Modal */}
      <AnimatePresence>
        {addOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
            >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Add Authorized Advertiser Account
              </h2>
              <button type="button" onClick={() => setAddOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Only register accounts legitimately owned or authorized by adult advertisers. Plaintext passwords are never stored.
            </p>
            <form onSubmit={handleCreateSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Unique Account ID</span>
                  <input
                    required
                    minLength={3}
                    maxLength={40}
                    value={accountCode}
                    onChange={(e) => setAccountCode(e.target.value)}
                    placeholder="MP-PROD-101"
                    pattern="[a-zA-Z0-9_-]{3,40}"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Business Identifier</span>
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    value={businessIdentifier}
                    onChange={(e) => setBusinessIdentifier(e.target.value)}
                    placeholder="AUTH-NY-9001"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Advertiser Name</span>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={advertiserName}
                  onChange={(e) => setAdvertiserName(e.target.value)}
                  placeholder="Authorized Advertiser Display Name"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Associated Email</span>
                <input
                  required
                  type="email"
                  minLength={5}
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="advertiser@example.com"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">US State</span>
                  <select
                    value={primaryState}
                    onChange={(e) => handleStateChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {US_STATES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.code} - {st.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">City</span>
                  <select
                    value={primaryCity}
                    onChange={(e) => {
                      setPrimaryCity(e.target.value);
                      const match = stateCities.find((c) => c.name === e.target.value);
                      if (match?.zipCodes[0]) setTargetZip(match.zipCodes[0]);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {stateCities.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">ZIP Code</span>
                  <input
                    required
                    minLength={5}
                    maxLength={10}
                    value={targetZip}
                    onChange={(e) => setTargetZip(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Initial Status</span>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AccountStatus)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                    <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                    <option value="DISABLED">DISABLED</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Environment</span>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Initial Profile Tokens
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
                <div className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
                  <span className="text-xs text-slate-600 dark:text-slate-400">Profile preview</span>
                  <TokensBadge balance={tokenBalance} size="sm" />
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/20 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPostWomenSeekMen}
                  onChange={(e) => setAutoPostWomenSeekMen(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Automatically generate profile token &amp; post a starter <strong>WOMEN SEEK MEN</strong> advertisement after account creation (editable manually anytime).
                </span>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Notes</span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Create Account'}
                </button>
              </div>
            </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CSV Import Modal */}
      <AnimatePresence>
        {csvOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
            >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Bulk CSV Import (Authorized Account Records)
              </h2>
              <button type="button" onClick={() => setCsvOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Paste CSV rows or load a file. Server validation blocks any plaintext password, cookie, or secret columns.
            </p>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setCsvText(String(reader.result || ''));
                reader.readAsText(file);
              }}
              className="block w-full text-xs text-slate-600 dark:text-slate-300"
            />
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />

            {csvErrors.length > 0 && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 space-y-1">
                {csvErrors.map((err, i) => (
                  <p key={i}>{err}</p>
                ))}
              </div>
            )}

            {csvPreview && csvPreview.length > 0 && (
              <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
                Validated {csvPreview.length} authorized account row(s) ready for import.
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleValidateCsv}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Validate CSV
              </button>
              <button
                type="button"
                onClick={handleImportCsvRows}
                disabled={!csvPreview || csvPreview.length === 0 || importing}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
              >
                {importing ? 'Importing...' : 'Import Validated Records'}
              </button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AccountDetailDrawer
        key={liveSelectedAccount?.id || 'closed'}
        account={liveSelectedAccount}
        advertisements={advertisements}
        locations={locations}
        auditLogs={auditLogs}
        verifications={verifications}
        ephemeralPlaintextToken={
          liveSelectedAccount ? ephemeralProfileTokens[liveSelectedAccount.id] : undefined
        }
        onProfileTokenGenerated={(acctId, plaintext, prefix) => {
          setEphemeralProfileTokens((prev) => ({ ...prev, [acctId]: plaintext }));
          setSelectedAccount((prev) =>
            prev && prev.id === acctId ? { ...prev, profileTokenPrefix: prefix } : prev
          );
        }}
        onSaveProfileTokenCredential={onSaveProfileTokenCredential}
        onEditAd={onEditAd}
        onClose={() => setSelectedAccount(null)}
        onSaveUpdates={async (id, updates) => {
          await onUpdateAccount(id, updates);
          setSelectedAccount((prev) => (prev ? { ...prev, ...updates } : null));
          onNotify('Account Updated', 'Account verification and status saved.', 'success');
        }}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Advertiser Account?"
        description={`Are you sure you want to remove account ${deleteTarget?.accountCode} (${deleteTarget?.advertiserName})? This action cannot be undone.`}
        confirmLabel="Remove Account"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await onDeleteAccount(deleteTarget.id, deleteTarget.accountCode);
          setDeleteTarget(null);
          onNotify('Account Removed', 'The account record has been removed.', 'info');
        }}
      />
    </div>
  );
}
