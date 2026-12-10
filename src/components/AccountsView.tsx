import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Upload,
  Download,
  Search,
  Edit3,
  Eye,
  EyeOff,
  Trash2,
  ArrowUpDown,
  X,
  Users,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Camera,
  Phone,
  CheckSquare,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Archive,
  ArchiveRestore,
  Sparkles,
  Lock,
} from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { TokensBadge } from './TokensBadge.tsx';
import { AccountDetailDrawer } from './AccountDetailDrawer.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import type { CompleteAccountCreatedResult, CompleteAccountFormInput } from './DashboardView.tsx';
import { US_STATES, getCitiesByState } from '../data/usLocations.ts';
import {
  buildStarterWomenSeekMenAd,
  exportAccountsToCsv,
  getTargetEnvironments,
  getVariedStarterTokenBalance,
  MAX_CSV_FILE_BYTES,
  MAX_CSV_IMPORT_ROWS,
  parseAccountsCsv,
  SAMPLE_ACCOUNTS_CSV,
  type CsvImportTargetEnv,
  type CsvParseResult,
  type ParsedAccountRow,
} from '../lib/csvUtils.ts';
import {
  getAdvertiserInitials,
  isSafeProfilePhotoUrl,
  processProfilePhotoFile,
} from '../lib/imageUtils.ts';
import {
  allocateUniqueProxyAssignment,
  findProxyOrIpConflict,
  validateClientIpAddress,
} from '../lib/ipValidation.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import { apiFetch, isApiBackendConfigured, isBackendUnavailableError } from '../lib/apiClient.ts';
import { generateClientProfileToken } from '../lib/clientCredentialVault.ts';
import {
  ADMIN_ONLY_ERROR_MESSAGE,
  ADMIN_RULES_PUBLISH_MESSAGE,
  AUTHORIZED_ADMIN_EMAIL,
  isFirestorePermissionError,
} from '../lib/accessControl.ts';
import type { ReplaceDemoSandboxResult } from '../lib/firestoreService.ts';
import type {
  AccountStatus,
  Advertisement,
  AdvertisementLocation,
  AdvertiserAccount,
  AuditLog,
  AuthorizedIpRecord,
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
  authorizedIps?: AuthorizedIpRecord[];
  canEdit?: boolean;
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
  ephemeralProfileTokens?: Record<string, string>;
  onRegisterEphemeralToken?: (accountId: string, plaintext: string) => void;
  onEditAd?: (ad: Advertisement) => void;
  onCopyFirestoreRules?: () => Promise<void> | void;
  firebaseRulesUrl?: string;
  initialInspectAccountId?: string | null;
  onConsumeInitialInspectAccount?: () => void;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function AccountsView({
  accounts,
  advertisements,
  locations,
  auditLogs,
  verifications = [],
  authorizedIps = [],
  canEdit = false,
  onCreateCompleteAccount,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onReplaceDemoWithProduction,
  onAutoPostAd,
  onSaveProfileTokenCredential,
  ephemeralProfileTokens: externalEphemeralTokens,
  onRegisterEphemeralToken,
  onEditAd,
  onCopyFirestoreRules,
  firebaseRulesUrl,
  initialInspectAccountId,
  onConsumeInitialInspectAccount,
  onNotify,
}: AccountsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [archiveFilter, setArchiveFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [sortField, setSortField] = useState<'accountCode' | 'advertiserName' | 'status'>('accountCode');
  const [sortAsc, setSortAsc] = useState(true);

  const [selectedAccount, setSelectedAccount] = useState<AdvertiserAccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdvertiserAccount | null>(null);
  const [deletingSingle, setDeletingSingle] = useState(false);

  // Multi-select & Batch Actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [lastClickedRowId, setLastClickedRowId] = useState<string | null>(null);
  const [batchStatus, setBatchStatus] = useState<AccountStatus>('ACTIVE');
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [batchDeleting, setBatchDeleting] = useState(false);
  const [batchDeleteConfirmOpen, setBatchDeleteConfirmOpen] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);

  // In-memory only (never persisted): one-time plaintext token copies keyed by accountId
  const [localEphemeralProfileTokens, setLocalEphemeralProfileTokens] = useState<Record<string, string>>({});
  const ephemeralProfileTokens = externalEphemeralTokens ?? localEphemeralProfileTokens;
  const registerEphemeralToken = (accountId: string, plaintext: string) => {
    setLocalEphemeralProfileTokens((prev) => ({ ...prev, [accountId]: plaintext }));
    onRegisterEphemeralToken?.(accountId, plaintext);
  };

  // Add Account Modal
  const [addOpen, setAddOpen] = useState(false);
  const [accountCode, setAccountCode] = useState('');
  const [advertiserName, setAdvertiserName] = useState('');
  const [businessIdentifier, setBusinessIdentifier] = useState('');
  const [megaPassword, setMegaPassword] = useState('');
  const [email, setEmail] = useState('');
  const [gmailPassword, setGmailPassword] = useState('');
  const [usMailEmail, setUsMailEmail] = useState('');
  const [usMailPassword, setUsMailPassword] = useState('');
  const [assignedIpAddress, setAssignedIpAddress] = useState('');
  const [proxyReference, setProxyReference] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [ageInput, setAgeInput] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [addPhotoBusy, setAddPhotoBusy] = useState(false);
  const addPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<AccountStatus>('ACTIVE');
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
  const [showModalPasswords, setShowModalPasswords] = useState<{
    mega: boolean;
    gmail: boolean;
    usMail: boolean;
  }>({ mega: false, gmail: false, usMail: false });

  // CSV Import Modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [csvDragActive, setCsvDragActive] = useState(false);
  const [envScopeFilter, setEnvScopeFilter] = useState<'all' | EnvironmentMode>('all');
  const [csvPreview, setCsvPreview] = useState<ParsedAccountRow[] | null>(null);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [csvWarnings, setCsvWarnings] = useState<string[]>([]);
  const [csvValidationSource, setCsvValidationSource] = useState<'server' | 'local' | null>(null);
  const [csvFillDefaults, setCsvFillDefaults] = useState(true);
  const [csvSkipDuplicates, setCsvSkipDuplicates] = useState(true);
  const [csvAutoPostAds, setCsvAutoPostAds] = useState(true);
  const [csvDefaultEnv, setCsvDefaultEnv] = useState<CsvImportTargetEnv>('both');
  const [csvDefaultActive, setCsvDefaultActive] = useState(true);
  const [csvReplaceDemoSandbox, setCsvReplaceDemoSandbox] = useState(true);
  const [csvDetectedHeaders, setCsvDetectedHeaders] = useState<string[]>([]);
  const [csvMissingEmailCol, setCsvMissingEmailCol] = useState(false);
  const [csvEmailColOverride, setCsvEmailColOverride] = useState<number | undefined>(undefined);
  const [csvAllowGeneratedEmail, setCsvAllowGeneratedEmail] = useState(false);
  const [csvNeedsRulesPublish, setCsvNeedsRulesPublish] = useState(false);
  const [csvCopiedRules, setCsvCopiedRules] = useState(false);
  const [replaceDemoConfirmOpen, setReplaceDemoConfirmOpen] = useState(false);
  const [replacingDemo, setReplacingDemo] = useState(false);
  const [replaceDemoProgress, setReplaceDemoProgress] = useState<{
    done: number;
    total: number;
    phase: string;
  } | null>(null);
  const [validatingCsv, setValidatingCsv] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(null);
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const csvDebounceRef = useRef<number | null>(null);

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

  const nextUniqueProxy = useMemo(
    () =>
      allocateUniqueProxyAssignment({
        existingIps: [
          ...accounts.map((a) => a.assignedIpAddress || ''),
          ...authorizedIps.map((ip) => ip.ipAddress),
        ],
        existingProxyRefs: [
          ...accounts.map((a) => a.proxyReference || ''),
          ...authorizedIps.map((ip) => ip.proxyReference || ''),
        ],
        seedIndex: accounts.length,
      }),
    [accounts, authorizedIps]
  );

  const openAddModal = () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setAccountCode(`MP-${Date.now().toString().slice(-5)}`);
    setMegaPassword('');
    setGmailPassword('');
    setUsMailEmail('');
    setUsMailPassword('');
    setAssignedIpAddress(nextUniqueProxy.ipAddress);
    setProxyReference(nextUniqueProxy.proxyReference);
    setTokenBalance(getVariedStarterTokenBalance(accounts.length + Date.now()));
    setShowModalPasswords({ mega: false, gmail: false, usMail: false });
    setAddOpen(true);
  };

  const prodCount = useMemo(() => accounts.filter((a) => a.environment === 'production').length, [accounts]);
  const activeProdCount = useMemo(
    () => accounts.filter((a) => a.environment === 'production' && a.status === 'ACTIVE').length,
    [accounts]
  );
  const demoCount = useMemo(() => accounts.filter((a) => a.environment === 'demo_sandbox').length, [accounts]);
  const hasLegacyDemoStubs = useMemo(
    () => accounts.some((a) => a.environment === 'demo_sandbox' && a.accountCode.startsWith('MP-DEMO-')),
    [accounts]
  );
  const prodDemoCodesDiffer = useMemo(() => {
    const sourceProd = activeProdCount > 0
      ? accounts.filter((a) => a.environment === 'production' && a.status === 'ACTIVE')
      : accounts.filter((a) => a.environment === 'production');
    if (sourceProd.length === 0) return false;
    const prodCodes = new Set(sourceProd.map((a) => a.accountCode.trim().toLowerCase()));
    const demoCodes = new Set(
      accounts.filter((a) => a.environment === 'demo_sandbox').map((a) => a.accountCode.trim().toLowerCase())
    );
    if (prodCodes.size !== demoCodes.size) return true;
    for (const c of prodCodes) {
      if (!demoCodes.has(c)) return true;
    }
    return false;
  }, [accounts, activeProdCount]);

  const envScopedAccounts = useMemo(() => {
    if (envScopeFilter === 'all') return accounts;
    return accounts.filter((a) => a.environment === envScopeFilter);
  }, [accounts, envScopeFilter]);

  const activeCount = useMemo(() => envScopedAccounts.filter((a) => a.status === 'ACTIVE').length, [envScopedAccounts]);
  const pendingVerCount = useMemo(
    () => envScopedAccounts.filter((a) => a.status === 'PENDING_VERIFICATION' || a.status === 'PENDING_APPROVAL').length,
    [envScopedAccounts]
  );
  const flaggedCount = useMemo(
    () =>
      envScopedAccounts.filter((a) => a.status === 'SUSPENDED' || a.status === 'DISABLED' || a.status === 'FAILED')
        .length,
    [envScopedAccounts]
  );

  useEffect(() => {
    if (!initialInspectAccountId) return;
    const match = accounts.find((a) => a.id === initialInspectAccountId);
    if (match) {
      setSelectedAccount(match);
      onConsumeInitialInspectAccount?.();
    }
  }, [initialInspectAccountId, accounts, onConsumeInitialInspectAccount]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return envScopedAccounts
      .filter((a) => {
        if (archiveFilter === 'active' && a.archived) return false;
        if (archiveFilter === 'archived' && !a.archived) return false;
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (!q) return true;
        return (
          a.accountCode.toLowerCase().includes(q) ||
          a.advertiserName.toLowerCase().includes(q) ||
          a.email.toLowerCase().includes(q) ||
          (a.gmailEmail || '').toLowerCase().includes(q) ||
          (a.usMailEmail || '').toLowerCase().includes(q) ||
          (a.assignedIpAddress || '').toLowerCase().includes(q) ||
          (a.mobileNumber || '').toLowerCase().includes(q) ||
          a.primaryCity.toLowerCase().includes(q) ||
          a.primaryState.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const av = String(a[sortField] || '');
        const bv = String(b[sortField] || '');
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
  }, [envScopedAccounts, archiveFilter, search, statusFilter, sortField, sortAsc]);

  const effectiveSelectedIds = useMemo(() => {
    const existingIds = new Set(accounts.map((a) => a.id));
    const next = new Set<string>();
    for (const id of selectedIds) {
      if (existingIds.has(id)) next.add(id);
    }
    return next;
  }, [accounts, selectedIds]);

  const selectedAccounts = useMemo(
    () => accounts.filter((a) => effectiveSelectedIds.has(a.id)),
    [accounts, effectiveSelectedIds]
  );

  const selectedVisibleCount = useMemo(
    () => filtered.filter((a) => effectiveSelectedIds.has(a.id)).length,
    [filtered, effectiveSelectedIds]
  );

  const allFilteredSelected = filtered.length > 0 && selectedVisibleCount === filtered.length;
  const someFilteredSelected = selectedVisibleCount > 0 && selectedVisibleCount < filtered.length;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someFilteredSelected;
    }
  }, [someFilteredSelected]);

  const parseFriendlyError = (err: unknown, fallback: string): string => {
    if (isFirestorePermissionError(err)) {
      return canEdit ? ADMIN_RULES_PUBLISH_MESSAGE : ADMIN_ONLY_ERROR_MESSAGE;
    }
    const raw = err instanceof Error ? err.message : fallback;
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) {
        return parsed.error;
      }
    } catch {
      // Keep raw string
    }
    return raw;
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const acc of filtered) next.delete(acc.id);
      } else {
        for (const acc of filtered) next.add(acc.id);
      }
      return next;
    });
  };

  const toggleSelectRow = (accountId: string, shiftKey: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedRowId && lastClickedRowId !== accountId) {
        const startIdx = filtered.findIndex((a) => a.id === lastClickedRowId);
        const endIdx = filtered.findIndex((a) => a.id === accountId);
        if (startIdx >= 0 && endIdx >= 0) {
          const [low, high] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
          const shouldSelect = !prev.has(accountId);
          for (let i = low; i <= high; i += 1) {
            if (shouldSelect) next.add(filtered[i].id);
            else next.delete(filtered[i].id);
          }
          return next;
        }
      }
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
    setLastClickedRowId(accountId);
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setLastClickedRowId(null);
  };

  const handleBatchStatusUpdate = async () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    if (selectedAccounts.length === 0) return;
    setBatchUpdating(true);
    setBatchProgress({ done: 0, total: selectedAccounts.length, label: `Updating status to ${batchStatus}` });
    let updated = 0;
    const failures: string[] = [];
    const nextAvailability: AdvertiserAccount['availabilityStatus'] =
      batchStatus === 'ACTIVE'
        ? 'AVAILABLE'
        : batchStatus === 'SUSPENDED' || batchStatus === 'DISABLED'
        ? 'RESTRICTED'
        : 'PAUSED';

    try {
      for (let i = 0; i < selectedAccounts.length; i += 1) {
        const acc = selectedAccounts[i];
        setBatchProgress({
          done: i + 1,
          total: selectedAccounts.length,
          label: `Updating ${acc.accountCode} to ${batchStatus}`,
        });
        try {
          await onUpdateAccount(acc.id, {
            accountCode: acc.accountCode,
            status: batchStatus,
            availabilityStatus: nextAvailability,
            lastSyncedAt: new Date().toISOString(),
          });
          updated += 1;
        } catch (err) {
          failures.push(`${acc.accountCode}: ${parseFriendlyError(err, 'Update failed')}`);
        }
      }

      if (failures.length === 0) {
        clearSelection();
        onNotify(
          'Batch Status Updated',
          `Updated ${updated} account${updated === 1 ? '' : 's'} to ${batchStatus.replace(/_/g, ' ')}.`,
          'success'
        );
      } else {
        onNotify(
          updated > 0 ? 'Partial Batch Update' : 'Batch Update Failed',
          `Updated ${updated} of ${selectedAccounts.length}; ${failures.length} failed. ${failures[0]}`,
          updated > 0 ? 'warning' : 'error'
        );
      }
    } finally {
      setBatchUpdating(false);
      setBatchProgress(null);
    }
  };

  const handleBatchDeleteConfirmed = async () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    if (selectedAccounts.length === 0) return;
    setBatchDeleting(true);
    setBatchProgress({ done: 0, total: selectedAccounts.length, label: 'Removing selected accounts' });
    let deleted = 0;
    const deletedIds = new Set<string>();
    const failures: string[] = [];

    try {
      for (let i = 0; i < selectedAccounts.length; i += 1) {
        const acc = selectedAccounts[i];
        setBatchProgress({
          done: i + 1,
          total: selectedAccounts.length,
          label: `Removing ${acc.accountCode}`,
        });
        try {
          await onDeleteAccount(acc.id, acc.accountCode);
          deleted += 1;
          deletedIds.add(acc.id);
        } catch (err) {
          failures.push(`${acc.accountCode}: ${parseFriendlyError(err, 'Delete failed')}`);
        }
      }

      if (selectedAccount && deletedIds.has(selectedAccount.id)) {
        setSelectedAccount(null);
      }
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of deletedIds) next.delete(id);
        return next;
      });
      setBatchDeleteConfirmOpen(false);

      if (failures.length === 0) {
        onNotify(
          'Batch Delete Completed',
          `Removed ${deleted} account record${deleted === 1 ? '' : 's'}.`,
          'info'
        );
      } else {
        onNotify(
          deleted > 0 ? 'Partial Batch Delete' : 'Batch Delete Failed',
          `Removed ${deleted} of ${selectedAccounts.length}; ${failures.length} failed. ${failures[0]}`,
          deleted > 0 ? 'warning' : 'error'
        );
      }
    } finally {
      setBatchDeleting(false);
      setBatchProgress(null);
    }
  };

  const handleAddPhotoSelected = async (file: File | null | undefined) => {
    if (!file) return;
    setAddPhotoBusy(true);
    try {
      const processed = await processProfilePhotoFile(file);
      setProfilePhotoUrl(processed);
    } catch (err) {
      onNotify(
        'Image Upload Error',
        err instanceof Error ? err.message : 'Unable to process image file.',
        'error'
      );
    } finally {
      setAddPhotoBusy(false);
      if (addPhotoInputRef.current) addPhotoInputRef.current.value = '';
    }
  };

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
    if (isApiBackendConfigured()) {
      try {
        return await apiFetch<{
          plaintextTokenOnce: string;
          tokenPrefix: string;
          tokenHash: string;
          expiresAt: string;
          expirationType: 'DAYS' | 'CUSTOM_DATE' | 'NEVER_EXPIRES';
          neverExpires: boolean;
          validityDays: number | null;
          rateLimitPerMin: number;
        }>('/api/tokens/generate', {
          method: 'POST',
          body: JSON.stringify({ expirationType: 'NEVER_EXPIRES', neverExpires: true }),
        });
      } catch (err) {
        if (!isBackendUnavailableError(err)) {
          return null;
        }
      }
    }
    try {
      return await generateClientProfileToken();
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
      const cleanEmail = email.trim();
      const parsedBalance = Number(tokenBalance);
      const cleanBalance = Number.isFinite(parsedBalance)
        ? Math.max(0, Math.min(1000000, Math.round(parsedBalance)))
        : getVariedStarterTokenBalance(cleanCode);

      const cleanMobile = mobileNumber.replace(/\./g, '-').replace(/\s+/g, ' ').trim();
      if (cleanMobile !== '' && !/^[+0-9()\-\s]{7,24}$/.test(cleanMobile)) {
        throw new Error('Phone number must be 7-24 characters using digits, spaces, +, -, or parentheses.');
      }
      const cleanAgeStr = ageInput.trim();
      let parsedAge: number | undefined;
      if (cleanAgeStr !== '') {
        const n = Number(cleanAgeStr);
        if (!Number.isInteger(n) || n < 18 || n > 99) {
          throw new Error('Age must be a whole number between 18 and 99.');
        }
        parsedAge = n;
      }

      let normalizedIp = assignedIpAddress.trim();
      if (normalizedIp) {
        const ipCheck = validateClientIpAddress(normalizedIp);
        if (!ipCheck.valid) {
          throw new Error(ipCheck.error || 'Enter a valid IPv4 or IPv6 proxy address.');
        }
        normalizedIp = ipCheck.normalized;
      }

      const conflictCheck = findProxyOrIpConflict({
        ipAddress: normalizedIp,
        proxyReference: proxyReference.trim(),
        currentEmail: cleanEmail,
        existingAccounts: accounts,
        existingIps: authorizedIps,
      });
      if (conflictCheck.conflict) {
        throw new Error(
          conflictCheck.message || 'Each email and account must use a unique proxy IP and Proxy Number.'
        );
      }

      if (onCreateCompleteAccount) {
        const domain = cleanEmail.includes('@') ? cleanEmail.split('@')[1] : 'gmail.com';
        const resolvedUsMail = usMailEmail.trim() || `${cleanEmail.split('@')[0]}@usmail.com`;
        const created = await onCreateCompleteAccount({
          accountCode: cleanCode,
          advertiserName: cleanName,
          businessIdentifier: (businessIdentifier.trim() || cleanCode).slice(0, 120),
          megaPassword: megaPassword.trim() || undefined,
          gmailEmail: cleanEmail,
          gmailProvider: domain || 'gmail.com',
          gmailPassword: gmailPassword.trim() || undefined,
          usMailEmail: resolvedUsMail,
          usMailPassword: usMailPassword.trim() || undefined,
          assignedIpAddress: normalizedIp,
          proxyReference: proxyReference.trim() || undefined,
          ipProxyLabel: `${cleanName} (${primaryCity}, ${primaryState})`,
          ipRestrictionEnabled: true,
          status,
          primaryState,
          primaryCity,
          targetZip,
          mobileNumber: cleanMobile,
          age: parsedAge,
          profilePhotoUrl: profilePhotoUrl || undefined,
          tokenBalance: cleanBalance,
          autoPostWomenSeekMen,
          environment,
          notes: notes.trim(),
        });

        const openedAccount: AdvertiserAccount = {
          id: created?.accountId || cleanCode,
          ownerId: '',
          accountCode: cleanCode,
          advertiserName: cleanName,
          businessIdentifier: (businessIdentifier.trim() || cleanCode).slice(0, 120),
          email: cleanEmail,
          gmailEmail: cleanEmail,
          usMailEmail: resolvedUsMail,
          assignedIpAddress: normalizedIp || undefined,
          proxyReference: proxyReference.trim() || undefined,
          status,
          verificationStatus: status === 'ACTIVE' ? 'VERIFIED_MANUAL' : 'PENDING_CONFIRMATION',
          availabilityStatus: status === 'ACTIVE' ? 'AVAILABLE' : 'PAUSED',
          primaryState,
          primaryCity,
          targetZip,
          environment,
          tokenBalance: cleanBalance,
          ...(cleanMobile ? { mobileNumber: cleanMobile } : {}),
          ...(parsedAge !== undefined ? { age: parsedAge } : {}),
          ...(profilePhotoUrl ? { profilePhotoUrl } : {}),
          ...(created?.tokenPrefix ? { profileTokenPrefix: created.tokenPrefix } : {}),
          notes: notes.trim(),
          lastSyncedAt: new Date().toISOString(),
        };
        setSelectedAccount(openedAccount);

        setAddOpen(false);
        setAccountCode('');
        setAdvertiserName('');
        setBusinessIdentifier('');
        setMegaPassword('');
        setEmail('');
        setGmailPassword('');
        setUsMailEmail('');
        setUsMailPassword('');
        setAssignedIpAddress('');
        setProxyReference('');
        setMobileNumber('');
        setAgeInput('');
        setProfilePhotoUrl('');
        setTokenBalance(getVariedStarterTokenBalance(accounts.length + 2));
        setAutoPostWomenSeekMen(true);
        setNotes('');

        onNotify(
          created?.starterAdId ? 'Account Added to Central Dashboard & Ad Posted' : 'Account Added',
          created?.starterAdId
            ? `${cleanCode} saved (${cleanBalance} tokens) · Token ${created.tokenPrefix || 'generated'} · WOMEN SEEK MEN Ad ${created.starterAdId}.`
            : `Authorized advertiser account ${cleanCode} saved & synced to central Dashboard.`,
          'success'
        );
        return;
      }

      const generatedToken = await generateTokenSafely();

      const accountPayload: Omit<AdvertiserAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
        accountCode: cleanCode,
        advertiserName: cleanName,
        businessIdentifier: businessIdentifier.trim(),
        email: cleanEmail,
        status,
        verificationStatus: 'PENDING_CONFIRMATION',
        availabilityStatus: status === 'ACTIVE' ? 'AVAILABLE' : 'PAUSED',
        primaryState,
        primaryCity,
        targetZip,
        environment,
        tokenBalance: cleanBalance,
        ...(cleanMobile ? { mobileNumber: cleanMobile } : {}),
        ...(parsedAge !== undefined ? { age: parsedAge } : {}),
        ...(profilePhotoUrl ? { profilePhotoUrl } : {}),
        ...(generatedToken ? { profileTokenPrefix: generatedToken.tokenPrefix } : {}),
        notes: notes.trim(),
      };

      const newAccountId = await onCreateAccount(accountPayload);

      const warnings: string[] = [];

      if (generatedToken) {
        try {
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
            expirationType: generatedToken.expirationType,
            neverExpires: generatedToken.neverExpires,
            validityDays: generatedToken.validityDays,
            rateLimitPerMin: generatedToken.rateLimitPerMin,
          });
          registerEphemeralToken(newAccountId, generatedToken.plaintextTokenOnce);
        } catch {
          warnings.push('token log skipped');
        }
      }

      if (autoPostWomenSeekMen) {
        try {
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
        } catch {
          warnings.push('starter ad skipped');
        }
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
      setMegaPassword('');
      setEmail('');
      setGmailPassword('');
      setUsMailEmail('');
      setUsMailPassword('');
      setAssignedIpAddress('');
      setProxyReference('');
      setMobileNumber('');
      setAgeInput('');
      setProfilePhotoUrl('');
      setTokenBalance(getVariedStarterTokenBalance(accounts.length + 2));
      setAutoPostWomenSeekMen(true);
      setNotes('');

      onNotify(
        autoPostWomenSeekMen && !warnings.includes('starter ad skipped')
          ? 'Account Created & Ad Auto-Posted'
          : 'Account Added',
        warnings.length > 0
          ? `Account ${cleanCode} saved (${cleanBalance} tokens); optional ${warnings.join(' and ')}.`
          : autoPostWomenSeekMen
          ? `Account ${cleanCode} created (${cleanBalance} tokens) and starter "WOMEN SEEK MEN" ad posted automatically for manual editing.`
          : `Authorized advertiser account ${cleanCode} saved (${cleanBalance} tokens).`,
        warnings.length > 0 ? 'warning' : 'success'
      );
    } catch (err) {
      onNotify(
        isFirestorePermissionError(err) ? 'Firestore Rules Update Needed' : 'Failed to Add Account',
        parseFriendlyError(err, 'Unable to add account.'),
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const existingAccountKeys = useMemo(
    () => new Set(accounts.map((a) => `${a.accountCode.trim().toLowerCase()}::${a.environment}`)),
    [accounts]
  );

  const classifyCsvRows = (
    rows: ParsedAccountRow[] | null,
    targetEnv: CsvImportTargetEnv,
    skipDupes: boolean,
    replaceDemo: boolean = csvReplaceDemoSandbox
  ) => {
    if (!rows) {
      return {
        items: [] as {
          row: ParsedAccountRow;
          targetEnvs: EnvironmentMode[];
          importableEnvs: EnvironmentMode[];
          isDuplicateExisting: boolean;
          isDuplicateInFile: boolean;
        }[],
        duplicateCount: 0,
        importableEntries: [] as { row: ParsedAccountRow; environment: EnvironmentMode }[],
        importableRowCount: 0,
      };
    }

    const seenInFile = new Set<string>();
    let duplicateCount = 0;
    const importableEntries: { row: ParsedAccountRow; environment: EnvironmentMode }[] = [];

    const items = rows.map((row) => {
      const codeKey = row.accountCode.trim().toLowerCase();
      const targetEnvs = getTargetEnvironments(
        targetEnv,
        targetEnv === 'both' ? undefined : row.environment
      );
      let anyExisting = false;
      let anyInFile = false;
      const importableEnvs: EnvironmentMode[] = [];

      for (const env of targetEnvs) {
        const envKey = `${codeKey}::${env}`;
        // When replacing existing Demo Sandbox accounts, do not treat existing demo IDs as duplicates
        const ignoreExistingForEnv = replaceDemo && env === 'demo_sandbox' && targetEnv !== 'production';
        const existsAlready = !ignoreExistingForEnv && existingAccountKeys.has(envKey);
        const dupInFile = seenInFile.has(envKey);
        seenInFile.add(envKey);
        if (existsAlready) anyExisting = true;
        if (dupInFile) anyInFile = true;
        if (existsAlready || dupInFile) {
          duplicateCount += 1;
        }
        if (!skipDupes || (!existsAlready && !dupInFile)) {
          importableEnvs.push(env);
          importableEntries.push({ row, environment: env });
        }
      }

      return {
        row,
        targetEnvs,
        importableEnvs,
        isDuplicateExisting: anyExisting && importableEnvs.length === 0,
        isDuplicateInFile: anyInFile && importableEnvs.length === 0,
      };
    });

    const importableRowCount = items.filter((it) => it.importableEnvs.length > 0).length;
    return { items, duplicateCount, importableEntries, importableRowCount };
  };

  const csvRowClassification = useMemo(
    () => classifyCsvRows(csvPreview, csvDefaultEnv, csvSkipDuplicates, csvReplaceDemoSandbox),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [csvPreview, existingAccountKeys, csvSkipDuplicates, csvDefaultEnv, csvReplaceDemoSandbox]
  );

  useEffect(() => {
    return () => {
      if (csvDebounceRef.current !== null) {
        window.clearTimeout(csvDebounceRef.current);
      }
    };
  }, []);

  const resetCsvValidation = () => {
    setCsvPreview(null);
    setCsvErrors([]);
    setCsvWarnings([]);
    setCsvDetectedHeaders([]);
    setCsvMissingEmailCol(false);
    setCsvNeedsRulesPublish(false);
    setCsvValidationSource(null);
  };

  const openCsvModal = () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setCsvOpen(true);
    setCsvDragActive(false);
  };

  const runCsvValidation = async (
    rawCsv: string,
    fillDefaultsOverride: boolean = csvFillDefaults,
    defaultEnvOverride: CsvImportTargetEnv = csvDefaultEnv,
    emailColOverrideArg: number | undefined = csvEmailColOverride,
    allowGeneratedEmailArg: boolean = csvAllowGeneratedEmail
  ): Promise<CsvParseResult | null> => {
    const trimmed = rawCsv.trim();
    if (!trimmed) {
      setCsvPreview([]);
      setCsvErrors(['CSV input is empty. Upload a .csv file, click "Load Sample", or paste CSV rows.']);
      setCsvWarnings([]);
      setCsvDetectedHeaders([]);
      setCsvMissingEmailCol(false);
      setCsvValidationSource('local');
      return null;
    }

    const parserDefaultEnv: EnvironmentMode =
      defaultEnvOverride === 'demo_sandbox' ? 'demo_sandbox' : 'production';

    setValidatingCsv(true);
    try {
      let result: CsvParseResult;
      const estimatedBytes = new Blob([rawCsv]).size;
      if (estimatedBytes > MAX_CSV_FILE_BYTES) {
        const errResult: CsvParseResult = {
          validRows: [],
          errors: ['CSV content exceeds the 20 MB maximum upload limit. Split the file and try again.'],
          warnings: [],
        };
        setCsvPreview([]);
        setCsvErrors(errResult.errors);
        setCsvWarnings([]);
        setCsvDetectedHeaders([]);
        setCsvMissingEmailCol(false);
        setCsvValidationSource('local');
        return errResult;
      }

      const localParse = () =>
        parseAccountsCsv(rawCsv, {
          fillMissingDefaults: fillDefaultsOverride,
          defaultEnvironment: parserDefaultEnv,
          ...(emailColOverrideArg !== undefined ? { emailColumnIndex: emailColOverrideArg } : {}),
          allowGeneratedEmail: allowGeneratedEmailArg,
        });

      // Use instant local validation for large (> 2 MB) uploads so 20 MB files parse without network lag
      if (isApiBackendConfigured() && estimatedBytes <= 2 * 1024 * 1024) {
        try {
          result = await apiFetch<CsvParseResult>('/api/accounts/validate-csv', {
            method: 'POST',
            body: JSON.stringify({
              csvText: rawCsv,
              fillMissingDefaults: fillDefaultsOverride,
              defaultEnvironment: parserDefaultEnv,
              ...(emailColOverrideArg !== undefined ? { emailColumnIndex: emailColOverrideArg } : {}),
              allowGeneratedEmail: allowGeneratedEmailArg,
            }),
          });
          setCsvValidationSource('server');
        } catch {
          result = localParse();
          setCsvValidationSource('local');
        }
      } else {
        result = localParse();
        setCsvValidationSource('local');
      }

      setCsvPreview(result.validRows || []);
      setCsvErrors(result.errors || []);
      setCsvWarnings(result.warnings || []);
      setCsvDetectedHeaders(result.detectedRawHeaders || []);
      setCsvMissingEmailCol(Boolean(result.missingEmailColumn));
      return result;
    } catch (err) {
      onNotify('CSV Validation Error', err instanceof Error ? err.message : 'Failed to parse CSV', 'error');
      return null;
    } finally {
      setValidatingCsv(false);
    }
  };

  const scheduleCsvAutoValidation = (nextText: string) => {
    if (csvDebounceRef.current !== null) {
      window.clearTimeout(csvDebounceRef.current);
    }
    if (!nextText.trim()) {
      resetCsvValidation();
      return;
    }
    csvDebounceRef.current = window.setTimeout(() => {
      void runCsvValidation(nextText, csvFillDefaults, csvDefaultEnv);
    }, 350);
  };

  const handleValidateCsv = async () => {
    await runCsvValidation(csvText, csvFillDefaults, csvDefaultEnv);
  };

  const handleCsvFileSelected = (file: File | null | undefined) => {
    if (!file) return;
    if (file.size > MAX_CSV_FILE_BYTES) {
      onNotify(
        'File Too Large',
        `Selected file is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Please choose a CSV file up to 20 MB.`,
        'warning'
      );
      if (csvFileInputRef.current) csvFileInputRef.current.value = '';
      return;
    }
    if (file.size === 0) {
      onNotify('Empty File', `"${file.name}" is empty. Choose a file with account rows.`, 'warning');
      if (csvFileInputRef.current) csvFileInputRef.current.value = '';
      return;
    }
    setCsvFileName(`${file.name} (${file.size >= 1024 * 1024 ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`})`);
    setCsvEmailColOverride(undefined);
    setCsvAllowGeneratedEmail(false);

    const reader = new FileReader();
    reader.onload = () => {
      const buffer = reader.result as ArrayBuffer;
      const bytes = new Uint8Array(buffer);

      // Detect binary Excel workbooks (.xlsx / .zip or legacy .xls)
      const isZipXlsx = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
      const isLegacyXls = bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
      if (isZipXlsx || isLegacyXls) {
        setCsvText('');
        setCsvPreview([]);
        setCsvWarnings([]);
        setCsvDetectedHeaders([]);
        setCsvMissingEmailCol(false);
        setCsvErrors([
          `"${file.name}" is a binary Excel workbook (.xlsx/.xls), not a plain CSV file. In Excel or Google Sheets, choose File → Save As / Download → CSV (UTF-8) and upload that file.`,
        ]);
        return;
      }

      // Auto-detect UTF-16 LE/BE (common from Excel "Unicode Text" exports) vs UTF-8
      let encoding = 'utf-8';
      if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        encoding = 'utf-16le';
      } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        encoding = 'utf-16be';
      } else {
        const sampleLen = Math.min(bytes.length, 256);
        let evenNuls = 0;
        let oddNuls = 0;
        for (let i = 0; i < sampleLen; i += 1) {
          if (bytes[i] === 0x00) {
            if (i % 2 === 0) evenNuls += 1;
            else oddNuls += 1;
          }
        }
        if (oddNuls > sampleLen * 0.2) encoding = 'utf-16le';
        else if (evenNuls > sampleLen * 0.2) encoding = 'utf-16be';
      }

      let content = '';
      try {
        content = new TextDecoder(encoding).decode(bytes);
      } catch {
        content = new TextDecoder('utf-8').decode(bytes);
      }

      setCsvText(content);
      if (csvDebounceRef.current !== null) {
        window.clearTimeout(csvDebounceRef.current);
      }
      void runCsvValidation(content, csvFillDefaults, csvDefaultEnv, undefined, false);
    };
    reader.onerror = () => {
      onNotify('File Read Error', `Unable to read "${file.name}". Please try again.`, 'error');
    };
    reader.readAsArrayBuffer(file);
    // Reset input value so re-selecting the same edited file always triggers onChange
    if (csvFileInputRef.current) csvFileInputRef.current.value = '';
  };

  const handleDownloadCsvTemplate = () => {
    const templateCsv = [
      'accountCode,advertiserName,businessIdentifier,email,mobileNumber,age,status,primaryState,primaryCity,targetZip,tokenBalance,notes',
      'MP-ACC-201,"Aria Vance Studio",BIZ-NY-9021,aria.studio.ops@example.com,+1-212-555-0148,26,ACTIVE,NY,"New York City",10019,48,"Authorized adult advertiser onboarding"',
      'MP-ACC-202,"Sienna Luxe, LLC",BIZ-FL-4410,sienna.ops@example.com,+1-305-555-0192,29,PENDING_VERIFICATION,FL,Miami,33131,100,"Awaiting compliance review"',
    ].join('\n');
    const blob = new Blob([templateCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'megamanager-accounts-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsvRows = async () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }

    if (csvDebounceRef.current !== null) {
      window.clearTimeout(csvDebounceRef.current);
    }

    // Auto-validate immediately if the admin pasted CSV text and clicked Import without pressing Validate first
    let activeClassification = csvRowClassification;
    if (csvPreview === null && csvText.trim()) {
      const validated = await runCsvValidation(csvText, csvFillDefaults, csvDefaultEnv);
      if (!validated || validated.validRows.length === 0) {
        onNotify(
          'No Valid Rows to Import',
          validated?.errors?.[0] || 'Please review the CSV issues highlighted below before importing.',
          'warning'
        );
        return;
      }
      activeClassification = classifyCsvRows(
        validated.validRows,
        csvDefaultEnv,
        csvSkipDuplicates,
        csvReplaceDemoSandbox
      );
    }

    const entriesToImport = activeClassification.importableEntries;
    if (entriesToImport.length === 0) {
      onNotify(
        'Nothing to Import',
        activeClassification.duplicateCount > 0
          ? 'All validated rows already exist in the selected environment(s). Uncheck "Skip duplicate Account IDs" to import copies.'
          : 'Upload a CSV file or paste valid account rows first.',
        'warning'
      );
      return;
    }

    const targetsDemoSandbox = entriesToImport.some((e) => e.environment === 'demo_sandbox');
    const shouldReplaceOldDemo = csvReplaceDemoSandbox && targetsDemoSandbox;
    const oldDemoAccountsToRemove = shouldReplaceOldDemo
      ? accounts.filter((a) => a.environment === 'demo_sandbox')
      : [];

    setImporting(true);
    setCsvNeedsRulesPublish(false);
    setImportProgress({
      current: 0,
      total: entriesToImport.length + oldDemoAccountsToRemove.length,
    });
    let completedCount = 0;
    let importedCount = 0;
    let demoCreatedCount = 0;
    let demoFailedCount = 0;
    let replacedDemoCount = 0;
    let sawPermissionError = false;
    let tokenApiAvailable = isApiBackendConfigured();
    const rowErrors: string[] = [];
    const postCreateWarnings: string[] = [];

    const importSingleEntry = async (entry: { row: ParsedAccountRow; environment: EnvironmentMode }) => {
      const { row, environment: rowEnv } = entry;
      const envTag = rowEnv === 'demo_sandbox' ? 'Demo Sandbox' : 'Production';
      try {
        let generatedToken: Awaited<ReturnType<typeof generateTokenSafely>> = null;
        if (tokenApiAvailable) {
          generatedToken = await generateTokenSafely();
          if (!generatedToken) {
            tokenApiAvailable = false;
          }
        }

        const rowTokenBalance = Number.isFinite(row.tokenBalance)
          ? Math.max(0, Math.min(1000000, Math.round(row.tokenBalance)))
          : getVariedStarterTokenBalance(row.accountCode);

        const resolvedStatus: AccountStatus = csvDefaultActive ? 'ACTIVE' : row.status;
        const resolvedVerification = csvDefaultActive
          ? 'VERIFIED_MANUAL'
          : row.verificationStatus || 'PENDING_CONFIRMATION';
        const resolvedAvailability = csvDefaultActive
          ? 'AVAILABLE'
          : row.availabilityStatus || (resolvedStatus === 'ACTIVE' ? 'AVAILABLE' : 'PAUSED');

        const newAccountId = await onCreateAccount({
          accountCode: row.accountCode,
          advertiserName: row.advertiserName,
          businessIdentifier: row.businessIdentifier,
          email: row.email,
          status: resolvedStatus,
          verificationStatus: resolvedVerification,
          availabilityStatus: resolvedAvailability,
          primaryState: row.primaryState,
          primaryCity: row.primaryCity,
          targetZip: row.targetZip,
          environment: rowEnv,
          tokenBalance: rowTokenBalance,
          ...(typeof row.age === 'number' ? { age: row.age } : {}),
          ...(row.mobileNumber ? { mobileNumber: row.mobileNumber } : {}),
          ...(generatedToken ? { profileTokenPrefix: generatedToken.tokenPrefix } : {}),
          notes:
            row.notes ||
            (rowEnv === 'demo_sandbox'
              ? 'Default Demo Sandbox account saved via authorized CSV import.'
              : 'Imported via authorized CSV batch.'),
        });

        importedCount += 1;
        if (rowEnv === 'demo_sandbox') {
          demoCreatedCount += 1;
        }

        if (generatedToken) {
          try {
            await onSaveProfileTokenCredential({
              label: `${row.accountCode} (${rowEnv === 'demo_sandbox' ? 'Demo' : 'Prod'}) Token`,
              tokenKind: 'INTERNAL_APP_TOKEN',
              provider: 'MEGAMANAGER_INTERNAL',
              tokenPrefix: generatedToken.tokenPrefix,
              tokenHash: generatedToken.tokenHash,
              status: 'ACTIVE',
              health: 'HEALTHY',
              scopes: ['profile:tokens', 'ad:women_seek_men'],
              expiresAt: generatedToken.expiresAt,
              expirationType: generatedToken.expirationType,
              neverExpires: generatedToken.neverExpires,
              validityDays: generatedToken.validityDays,
              rateLimitPerMin: generatedToken.rateLimitPerMin,
            });
            registerEphemeralToken(newAccountId, generatedToken.plaintextTokenOnce);
          } catch (tokErr) {
            postCreateWarnings.push(
              `${row.accountCode} (${envTag}): account saved, token log skipped (${
                tokErr instanceof Error ? tokErr.message : 'unknown error'
              }).`
            );
          }
        }

        if (csvAutoPostAds) {
          try {
            await onAutoPostAd(
              buildStarterWomenSeekMenAd({
                accountId: newAccountId,
                accountCode: row.accountCode,
                advertiserName: row.advertiserName,
                primaryCity: row.primaryCity,
                primaryState: row.primaryState,
                targetZip: row.targetZip,
                environment: rowEnv,
              })
            );
          } catch (adErr) {
            postCreateWarnings.push(
              `${row.accountCode} (${envTag}): account saved, starter ad skipped (${
                adErr instanceof Error ? adErr.message : 'unknown error'
              }).`
            );
          }
        }
      } catch (rowErr) {
        if (rowEnv === 'demo_sandbox') {
          demoFailedCount += 1;
        }
        if (isFirestorePermissionError(rowErr)) {
          sawPermissionError = true;
        }
        const friendly = parseFriendlyError(rowErr, 'Failed to import row');
        rowErrors.push(`${row.accountCode} (${envTag}): ${friendly}`);
      } finally {
        completedCount += 1;
        setImportProgress({
          current: completedCount,
          total: entriesToImport.length + oldDemoAccountsToRemove.length,
        });
      }
    };

    try {
      const CONCURRENCY = 4;
      for (let i = 0; i < entriesToImport.length; i += CONCURRENCY) {
        const chunk = entriesToImport.slice(i, i + CONCURRENCY);
        await Promise.all(chunk.map((entry) => importSingleEntry(entry)));
      }

      // Permanently remove replaced old Demo Sandbox accounts ONLY after all new demo records succeeded
      if (
        shouldReplaceOldDemo &&
        demoCreatedCount > 0 &&
        demoFailedCount === 0 &&
        oldDemoAccountsToRemove.length > 0
      ) {
        for (let i = 0; i < oldDemoAccountsToRemove.length; i += CONCURRENCY) {
          const chunk = oldDemoAccountsToRemove.slice(i, i + CONCURRENCY);
          await Promise.all(
            chunk.map(async (oldDemo) => {
              try {
                await onDeleteAccount(oldDemo.id, oldDemo.accountCode);
                replacedDemoCount += 1;
              } catch (delErr) {
                postCreateWarnings.push(
                  `Old demo ${oldDemo.accountCode}: could not remove (${parseFriendlyError(delErr, 'delete failed')}).`
                );
              } finally {
                completedCount += 1;
                setImportProgress({
                  current: completedCount,
                  total: entriesToImport.length + oldDemoAccountsToRemove.length,
                });
              }
            })
          );
        }
      }

      const skippedCount = csvSkipDuplicates ? activeClassification.duplicateCount : 0;

      if (rowErrors.length > 0) {
        setCsvNeedsRulesPublish(sawPermissionError);
        setCsvErrors(rowErrors);
        if (postCreateWarnings.length > 0) {
          setCsvWarnings(postCreateWarnings);
        }
        onNotify(
          importedCount > 0 ? 'Partial CSV Import' : 'CSV Import Failed',
          sawPermissionError
            ? ADMIN_RULES_PUBLISH_MESSAGE
            : `Saved ${importedCount} of ${entriesToImport.length} account record(s); ${rowErrors.length} failed.${
                skippedCount > 0 ? ` Skipped ${skippedCount} duplicate(s).` : ''
              }`,
          importedCount > 0 ? 'warning' : 'error'
        );
      } else {
        setCsvOpen(false);
        setCsvText('');
        setCsvFileName(null);
        resetCsvValidation();
        if (csvFileInputRef.current) {
          csvFileInputRef.current.value = '';
        }
        const envSummary =
          csvDefaultEnv === 'both'
            ? ' across both Demo Sandbox & Production'
            : csvDefaultEnv === 'demo_sandbox'
            ? ' in Demo Sandbox'
            : ' in Production';
        onNotify(
          'CSV Import Completed',
          `Permanently saved ${importedCount} ${csvDefaultActive ? 'active ' : ''}default account record(s)${envSummary}${
            replacedDemoCount > 0 ? ` and replaced ${replacedDemoCount} old Demo Sandbox account(s)` : ''
          }${csvAutoPostAds ? ' with starter ads' : ''}.${
            skippedCount > 0 ? ` Skipped ${skippedCount} duplicate(s).` : ''
          }${postCreateWarnings.length > 0 ? ` (${postCreateWarnings.length} non-fatal warning(s))` : ''}`,
          postCreateWarnings.length > 0 ? 'warning' : 'success'
        );
      }
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const handleConfirmReplaceDemoWithProduction = async () => {
    if (!canEdit || !onReplaceDemoWithProduction) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setReplacingDemo(true);
    setReplaceDemoProgress({ done: 0, total: Math.max(1, (activeProdCount || prodCount) + demoCount), phase: 'Starting sync' });
    try {
      const result = await onReplaceDemoWithProduction((done, total, phase) => {
        setReplaceDemoProgress({ done, total, phase });
      });
      setReplaceDemoConfirmOpen(false);
      if (result.failedCreates.length === 0 && result.failedDeletes.length === 0) {
        onNotify(
          'Demo Sandbox Defaults Updated',
          `Permanently saved ${result.createdCount} active Production account${
            result.createdCount === 1 ? '' : 's'
          } as Demo Sandbox defaults and replaced ${result.deletedCount} older sandbox account${
            result.deletedCount === 1 ? '' : 's'
          }.`,
          'success'
        );
      } else {
        onNotify(
          'Partial Demo Sandbox Sync',
          `Saved ${result.createdCount} default account(s) and removed ${result.deletedCount} old account(s). ${
            result.failedCreates[0] || result.failedDeletes[0] || ''
          }`,
          'warning'
        );
      }
    } catch (err) {
      onNotify(
        isFirestorePermissionError(err) ? 'Firestore Rules Update Needed' : 'Demo Sync Failed',
        parseFriendlyError(err, 'Unable to replace Demo Sandbox accounts.'),
        'error'
      );
    } finally {
      setReplacingDemo(false);
      setReplaceDemoProgress(null);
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
            value: envScopedAccounts.length,
            hint:
              envScopeFilter === 'all'
                ? `${prodCount} prod · ${demoCount} demo`
                : 'Click to show all statuses',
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
          ...(canEdit && onReplaceDemoWithProduction && prodCount > 0
            ? [
                {
                  label: replacingDemo ? 'Syncing Demo...' : 'Sync Prod → Demo',
                  icon: RefreshCw,
                  onClick: () => setReplaceDemoConfirmOpen(true),
                },
              ]
            : []),
          ...(canEdit
            ? [
                { label: 'Import CSV', icon: Upload, onClick: openCsvModal },
                { label: 'Add Account', icon: Plus, onClick: openAddModal, variant: 'primary' as const },
              ]
            : []),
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
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, advertiser, email, phone, city..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:border-blue-500 transition-all duration-150"
            />
          </div>

          {/* Interactive Environment Segmented Filter */}
          <div
            role="group"
            aria-label="Filter by environment"
            className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80"
          >
            {(
              [
                { id: 'all', label: `All (${accounts.length})` },
                { id: 'production', label: `Production (${prodCount})` },
                { id: 'demo_sandbox', label: `Demo Sandbox (${demoCount})` },
              ] as const
            ).map((tab) => {
              const active = envScopeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEnvScopeFilter(tab.id)}
                  className={`relative px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 cursor-pointer whitespace-nowrap tabular-nums ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="accountsEnvFilter"
                      transition={{ type: 'spring', stiffness: 480, damping: 36, mass: 0.7 }}
                      className="absolute inset-0 rounded-md bg-white dark:bg-slate-900 shadow-xs border border-slate-200/80 dark:border-slate-700/80"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100 transition-colors duration-150"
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

          <select
            value={archiveFilter}
            onChange={(e) => setArchiveFilter(e.target.value as 'active' | 'archived' | 'all')}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100 transition-colors duration-150"
            aria-label="Filter archived accounts"
          >
            <option value="active">Active Directory</option>
            <option value="archived">Archived Only</option>
            <option value="all">Include Archived</option>
          </select>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {canEdit
            ? 'Tip: Select rows (Shift-click for ranges) for batch status or delete.'
            : `Read-only Subscriber mode — only ${AUTHORIZED_ADMIN_EMAIL} can make changes.`}
        </p>
      </div>

      {/* One-click banner to replace legacy or out-of-sync Demo Sandbox accounts with active Production defaults */}
      {canEdit && onReplaceDemoWithProduction && prodCount > 0 && (hasLegacyDemoStubs || (envScopeFilter === 'demo_sandbox' && prodDemoCodesDiffer)) && (
        <div className="p-3 rounded-xl border border-blue-200/80 dark:border-blue-800/60 bg-gradient-to-r from-blue-50/90 via-sky-50/70 to-indigo-50/60 dark:from-blue-950/45 dark:via-slate-900/80 dark:to-indigo-950/35 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-blue-950 dark:text-blue-100">
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 ${replacingDemo ? 'animate-spin' : ''}`} />
            <span>
              {hasLegacyDemoStubs
                ? `Legacy sample demo accounts are still in Demo Sandbox (${demoCount} total). Replace them permanently with your ${
                    activeProdCount > 0 ? `${activeProdCount} active` : prodCount
                  } Production account${(activeProdCount || prodCount) === 1 ? '' : 's'} as permanent defaults.`
                : `Demo Sandbox (${demoCount}) differs from your ${
                    activeProdCount > 0 ? `${activeProdCount} active` : prodCount
                  } Production account${(activeProdCount || prodCount) === 1 ? '' : 's'}. Sync them permanently as default Demo Sandbox accounts.`}
            </span>
          </div>
          <button
            type="button"
            disabled={replacingDemo}
            onClick={() => setReplaceDemoConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-medium shadow-2xs cursor-pointer disabled:opacity-50 transition-all duration-150 whitespace-nowrap"
          >
            {replacingDemo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>
              {replacingDemo && replaceDemoProgress
                ? `${replaceDemoProgress.phase} (${replaceDemoProgress.done}/${replaceDemoProgress.total})`
                : 'Replace Demo with Active Prod'}
            </span>
          </button>
        </div>
      )}

      {/* Batch Action Bar */}
      <AnimatePresence>
        {canEdit && selectedAccounts.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="p-3.5 rounded-xl border border-blue-200/90 dark:border-blue-800/70 bg-gradient-to-r from-blue-50/95 via-sky-50/75 to-indigo-50/65 dark:from-blue-950/55 dark:via-slate-900/85 dark:to-indigo-950/45 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-2xs"
          >
            <div className="flex flex-wrap items-center gap-2.5 text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold text-blue-900 dark:text-blue-200">
                <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>
                  {selectedAccounts.length} account{selectedAccounts.length === 1 ? '' : 's'} selected
                </span>
              </span>
              {!allFilteredSelected && filtered.length > 0 && (
                <button
                  type="button"
                  disabled={batchUpdating || batchDeleting}
                  onClick={toggleSelectAllFiltered}
                  className="text-xs font-medium text-blue-700 dark:text-blue-300 hover:underline cursor-pointer disabled:opacity-50"
                >
                  Select all {filtered.length} shown
                </button>
              )}
              <button
                type="button"
                disabled={batchUpdating || batchDeleting}
                onClick={clearSelection}
                className="text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline-offset-2 hover:underline cursor-pointer disabled:opacity-50"
              >
                Clear
              </button>
              {batchProgress && (
                <span className="inline-flex items-center gap-1.5 text-xs text-blue-800 dark:text-blue-200 font-mono">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>
                    {batchProgress.label} ({batchProgress.done}/{batchProgress.total})
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={batchStatus}
                disabled={batchUpdating || batchDeleting}
                onChange={(e) => setBatchStatus(e.target.value as AccountStatus)}
                aria-label="Choose batch status"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                <option value="SUSPENDED">SUSPENDED</option>
                <option value="DISABLED">DISABLED</option>
                <option value="FAILED">FAILED</option>
              </select>
              <button
                type="button"
                disabled={batchUpdating || batchDeleting}
                onClick={() => void handleBatchStatusUpdate()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {batchUpdating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{batchUpdating ? 'Applying...' : 'Apply Status'}</span>
              </button>
              <button
                type="button"
                disabled={batchUpdating || batchDeleting}
                onClick={() => setBatchDeleteConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                {canEdit && (
                  <th className="w-10 px-4 py-3">
                    <input
                      ref={selectAllCheckboxRef}
                      type="checkbox"
                      checked={allFilteredSelected}
                      disabled={filtered.length === 0 || batchUpdating || batchDeleting}
                      onChange={toggleSelectAllFiltered}
                      aria-label="Select all visible accounts"
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  </th>
                )}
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
                <th className="px-4 py-3">Email &amp; Phone</th>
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
                  <td colSpan={canEdit ? 9 : 8} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                    No matching advertiser accounts found.
                  </td>
                </tr>
              ) : (
                filtered.map((acc) => {
                  const displayPhone = acc.mobileNumber?.trim() || phoneByAccountId[acc.id];
                  const isRowSelected = canEdit && effectiveSelectedIds.has(acc.id);
                  const hasPhoto = isSafeProfilePhotoUrl(acc.profilePhotoUrl);
                  const resolvedTokens =
                    typeof acc.tokenBalance === 'number'
                      ? acc.tokenBalance
                      : getVariedStarterTokenBalance(acc.accountCode);
                  return (
                    <tr
                      key={acc.id}
                      className={`transition-colors ${
                        isRowSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/25'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {canEdit && (
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={isRowSelected}
                            disabled={batchUpdating || batchDeleting}
                            onChange={() => {}}
                            onClick={(e) => toggleSelectRow(acc.id, e.shiftKey)}
                            aria-label={`Select account ${acc.accountCode}`}
                            className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <div className={DISPLAY_COLORS.code}>{acc.accountCode}</div>
                        <div className="text-[11px] text-slate-400">
                          {acc.environment === 'demo_sandbox' ? 'DEMO' : 'PROD'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedAccount(acc)}
                          className="flex items-center gap-3 text-left group cursor-pointer"
                          title={`Edit ${acc.advertiserName} profile`}
                        >
                          <div className="w-9 h-9 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 flex items-center justify-center">
                            {hasPhoto ? (
                              <img
                                src={acc.profilePhotoUrl}
                                alt={acc.advertiserName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                {getAdvertiserInitials(acc.advertiserName)}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className={`group-hover:underline truncate ${DISPLAY_COLORS.name}`}>
                              {acc.advertiserName}
                            </div>
                            <div className={`text-xs truncate ${DISPLAY_COLORS.code}`}>
                              {acc.businessIdentifier}
                              {typeof acc.age === 'number' ? ` · ${acc.age}y` : ''}
                            </div>
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className={DISPLAY_COLORS.email}>{acc.email}</div>
                        {displayPhone ? (
                          <div className={`text-[11px] mt-0.5 inline-flex items-center gap-1 ${DISPLAY_COLORS.phone}`}>
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{displayPhone}</span>
                          </div>
                        ) : canEdit ? (
                          <button
                            type="button"
                            onClick={() => setSelectedAccount(acc)}
                            className="text-[11px] mt-0.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                          >
                            + Add phone
                          </button>
                        ) : (
                          <div className="text-[11px] mt-0.5 text-slate-400">No phone listed</div>
                        )}
                      </td>
                      <td className={`px-4 py-3 text-xs whitespace-nowrap ${DISPLAY_COLORS.location}`}>
                        {acc.primaryCity}, {acc.primaryState} · <span className="font-mono">{acc.targetZip}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="space-y-1">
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
                          {acc.profileTokenPrefix && (
                            <span className="block font-mono text-[10px] text-amber-700 dark:text-amber-400">
                              Tok: {acc.profileTokenPrefix}…
                            </span>
                          )}
                          {(() => {
                            const ad =
                              advertisements.find(
                                (item) => item.accountId === acc.id && item.category === 'WOMEN SEEK MEN'
                              ) || advertisements.find((item) => item.accountId === acc.id);
                            if (!ad) return null;
                            return (
                              <span
                                className="block font-mono text-[10px] text-indigo-700 dark:text-indigo-400"
                                title={`${ad.category} · ${ad.title}`}
                              >
                                Ad: {ad.id.slice(0, 10)}…
                              </span>
                            );
                          })()}
                        </div>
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
                            {canEdit ? <Edit3 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            <span>{canEdit ? 'Edit' : 'View'}</span>
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await onUpdateAccount(acc.id, { archived: !acc.archived });
                                  onNotify(
                                    acc.archived ? 'Account Restored' : 'Account Archived',
                                    `${acc.accountCode} ${acc.archived ? 'restored to active list' : 'moved to archive'}.`,
                                    'info'
                                  );
                                } catch (err) {
                                  onNotify('Archive Failed', parseFriendlyError(err, 'Unable to update archive state.'), 'error');
                                }
                              }}
                              title={acc.archived ? 'Restore from archive' : 'Archive account'}
                              className="p-1.5 rounded-md text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
                              aria-label={acc.archived ? `Restore ${acc.accountCode}` : `Archive ${acc.accountCode}`}
                            >
                              {acc.archived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(acc)}
                              disabled={batchUpdating || batchDeleting}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-40"
                              aria-label={`Remove ${acc.accountCode}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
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
              {/* Profile Picture Upload */}
              <div className="flex items-center gap-3.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
                <div className="w-12 h-12 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0 flex items-center justify-center">
                  {isSafeProfilePhotoUrl(profilePhotoUrl) ? (
                    <img
                      src={profilePhotoUrl}
                      alt={advertiserName || 'Profile preview'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {getAdvertiserInitials(advertiserName)}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Profile Picture (Optional)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Upload JPG, PNG, WebP, or GIF up to 20 MB from your device.
                  </p>
                </div>
                <input
                  ref={addPhotoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => void handleAddPhotoSelected(e.target.files?.[0])}
                  className="hidden"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={addPhotoBusy || submitting}
                    onClick={() => addPhotoInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                  >
                    {addPhotoBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>{profilePhotoUrl ? 'Change' : 'Upload'}</span>
                  </button>
                  {profilePhotoUrl && (
                    <button
                      type="button"
                      disabled={addPhotoBusy || submitting}
                      onClick={() => setProfilePhotoUrl('')}
                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      aria-label="Remove profile photo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Advertiser Name *</span>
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
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-rose-500" />
                    <span>Account Password (Encrypted)</span>
                  </span>
                  <div className="relative">
                    <input
                      type={showModalPasswords.mega ? 'text' : 'password'}
                      value={megaPassword}
                      onChange={(e) => setMegaPassword(e.target.value)}
                      placeholder="Captured & shown on Dashboard"
                      className="w-full pl-3 pr-16 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalPasswords((prev) => ({ ...prev, mega: !prev.mega }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 text-[10px] font-semibold cursor-pointer"
                    >
                      {showModalPasswords.mega ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{showModalPasswords.mega ? 'Hide' : 'Show'}</span>
                    </button>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Gmail / Primary Email *</span>
                  <input
                    required
                    type="email"
                    minLength={5}
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="advertiser@gmail.com"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Gmail Password (Optional, Encrypted)
                  </span>
                  <div className="relative">
                    <input
                      type={showModalPasswords.gmail ? 'text' : 'password'}
                      value={gmailPassword}
                      onChange={(e) => setGmailPassword(e.target.value)}
                      placeholder="AES-256-GCM encrypted"
                      className="w-full pl-3 pr-16 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalPasswords((prev) => ({ ...prev, gmail: !prev.gmail }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 text-[10px] font-semibold cursor-pointer"
                    >
                      {showModalPasswords.gmail ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{showModalPasswords.gmail ? 'Hide' : 'Show'}</span>
                    </button>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">US Mail Email (Optional)</span>
                  <input
                    type="email"
                    maxLength={160}
                    value={usMailEmail}
                    onChange={(e) => setUsMailEmail(e.target.value)}
                    placeholder="Auto-paired @usmail.com if blank"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    US Mail Password (Optional, Encrypted)
                  </span>
                  <div className="relative">
                    <input
                      type={showModalPasswords.usMail ? 'text' : 'password'}
                      value={usMailPassword}
                      onChange={(e) => setUsMailPassword(e.target.value)}
                      placeholder="AES-256-GCM encrypted"
                      className="w-full pl-3 pr-16 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalPasswords((prev) => ({ ...prev, usMail: !prev.usMail }))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 text-[10px] font-semibold cursor-pointer"
                    >
                      {showModalPasswords.usMail ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{showModalPasswords.usMail ? 'Hide' : 'Show'}</span>
                    </button>
                  </div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center justify-between">
                    <span>Unique Proxy IP</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAssignedIpAddress(nextUniqueProxy.ipAddress);
                        setProxyReference(nextUniqueProxy.proxyReference);
                      }}
                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Unique</span>
                    </button>
                  </span>
                  <input
                    value={assignedIpAddress}
                    onChange={(e) => setAssignedIpAddress(e.target.value)}
                    placeholder="198.51.100.41"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Proxy Ref #</span>
                  <input
                    value={proxyReference}
                    onChange={(e) => setProxyReference(e.target.value)}
                    placeholder="5954"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Phone Number (Optional)
                  </span>
                  <input
                    type="tel"
                    maxLength={24}
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="+1 (212) 555-0199"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Age (18–99)
                  </span>
                  <input
                    type="number"
                    min={18}
                    max={99}
                    value={ageInput}
                    onChange={(e) => setAgeInput(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
              </div>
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
              className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Import Accounts from CSV
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Upload a CSV, TSV, or TXT file up to <strong>20 MB</strong> (up to {MAX_CSV_IMPORT_ROWS.toLocaleString()} rows per batch) or paste account rows/email lists directly. By default, imported accounts are saved in <strong>both Demo Sandbox and Production</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setCsvOpen(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 disabled:opacity-40 cursor-pointer transition-colors"
                  aria-label="Close CSV import modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Dropzone + quick actions */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setCsvDragActive(true);
                }}
                onDragLeave={() => setCsvDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setCsvDragActive(false);
                  handleCsvFileSelected(e.dataTransfer.files?.[0]);
                }}
                className={`rounded-xl border-2 border-dashed p-5 transition-all duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  csvDragActive
                    ? 'border-blue-500 bg-gradient-to-r from-blue-50 via-sky-50/90 to-indigo-50/70 dark:from-blue-950/50 dark:via-sky-950/35 dark:to-indigo-950/40 scale-[1.005]'
                    : 'border-slate-300 dark:border-slate-700 bg-gradient-to-r from-slate-50/90 via-white/80 to-blue-50/40 dark:from-slate-950/70 dark:via-slate-900/60 dark:to-blue-950/25'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0 shadow-2xs">
                    <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                      {csvFileName ? csvFileName : 'Drop a .csv file here or choose from your device'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Up to 20 MB · Comma, semicolon, tab, or pipe-separated · Headerless email lists supported.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    ref={csvFileInputRef}
                    type="file"
                    accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values,application/vnd.ms-excel"
                    onChange={(e) => handleCsvFileSelected(e.target.files?.[0])}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => csvFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-2xs disabled:opacity-50 cursor-pointer transition-all duration-150"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{csvFileName ? 'Replace File' : 'Choose CSV File'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleDownloadCsvTemplate}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Template</span>
                  </button>
                </div>
              </div>

              {/* Paste CSV Textarea */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="csv-paste-input"
                    className="text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    CSV Data (auto-validates when uploaded or pasted)
                  </label>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => {
                        setCsvFileName(null);
                        setCsvEmailColOverride(undefined);
                        setCsvAllowGeneratedEmail(false);
                        if (csvFileInputRef.current) csvFileInputRef.current.value = '';
                        setCsvText(SAMPLE_ACCOUNTS_CSV);
                        void runCsvValidation(SAMPLE_ACCOUNTS_CSV, csvFillDefaults, csvDefaultEnv, undefined, false);
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer disabled:opacity-50"
                    >
                      Load Sample
                    </button>
                    {csvText && (
                      <button
                        type="button"
                        disabled={importing}
                        onClick={() => {
                          if (csvDebounceRef.current !== null) {
                            window.clearTimeout(csvDebounceRef.current);
                          }
                          setCsvFileName(null);
                          setCsvEmailColOverride(undefined);
                          setCsvAllowGeneratedEmail(false);
                          if (csvFileInputRef.current) csvFileInputRef.current.value = '';
                          setCsvText('');
                          resetCsvValidation();
                        }}
                        className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer disabled:opacity-50"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  id="csv-paste-input"
                  rows={6}
                  value={csvText}
                  disabled={importing}
                  placeholder={SAMPLE_ACCOUNTS_CSV}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setCsvText(nextVal);
                    resetCsvValidation();
                    scheduleCsvAutoValidation(nextVal);
                  }}
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 focus-visible:border-blue-500 transition-all duration-150"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Required: <code className="font-mono">email</code> (or paste one email per line). Recognized columns:{' '}
                  <code className="font-mono">
                    accountCode, advertiserName, businessIdentifier, email, mobileNumber, age, status, primaryState, primaryCity, targetZip, tokenBalance, environment, notes
                  </code>
                  . Plaintext passwords/cookies/secrets are blocked automatically.
                </p>
              </div>

              {/* Import options */}
              <div className="space-y-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-gradient-to-r from-slate-50/90 to-slate-100/50 dark:from-slate-950/60 dark:to-slate-900/50 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-slate-600 dark:text-slate-400">Save Permanently To</span>
                    <select
                      value={csvDefaultEnv}
                      disabled={importing}
                      onChange={(e) => {
                        const nextEnv = e.target.value as CsvImportTargetEnv;
                        setCsvDefaultEnv(nextEnv);
                        if (csvPreview !== null && csvText.trim()) {
                          void runCsvValidation(csvText, csvFillDefaults, nextEnv);
                        }
                      }}
                      className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      <option value="both">Both (Demo Sandbox &amp; Production)</option>
                      <option value="demo_sandbox">Demo Sandbox only (permanent defaults)</option>
                      <option value="production">Production only</option>
                    </select>
                  </label>

                  <label className="flex items-start gap-2 pt-5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={csvDefaultActive}
                      disabled={importing}
                      onChange={(e) => setCsvDefaultActive(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-slate-700 dark:text-slate-300 leading-snug font-medium">
                      Save imported accounts as ACTIVE
                    </span>
                  </label>

                  {csvDefaultEnv !== 'production' && (
                    <label className="flex items-start gap-2 pt-5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={csvReplaceDemoSandbox}
                        disabled={importing}
                        onChange={(e) => setCsvReplaceDemoSandbox(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-slate-700 dark:text-slate-300 leading-snug font-medium">
                        Replace all {demoCount} existing Demo Sandbox account{demoCount === 1 ? '' : 's'}
                      </span>
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/80">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={csvFillDefaults}
                      disabled={importing}
                      onChange={(e) => {
                        const nextVal = e.target.checked;
                        setCsvFillDefaults(nextVal);
                        if (csvPreview !== null && csvText.trim()) {
                          void runCsvValidation(csvText, nextVal, csvDefaultEnv);
                        }
                      }}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-slate-700 dark:text-slate-300 leading-snug">
                      Auto-fill missing optional columns
                    </span>
                  </label>

                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={csvSkipDuplicates}
                      disabled={importing}
                      onChange={(e) => setCsvSkipDuplicates(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-slate-700 dark:text-slate-300 leading-snug">
                      Skip duplicate IDs per environment
                    </span>
                  </label>

                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={csvAutoPostAds}
                      disabled={importing}
                      onChange={(e) => setCsvAutoPostAds(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-slate-700 dark:text-slate-300 leading-snug">
                      Auto-post starter ad per account
                    </span>
                  </label>
                </div>
              </div>

              {/* Warnings */}
              {csvWarnings.length > 0 && (
                <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                  {csvWarnings.map((warn, i) => (
                    <p key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{warn}</span>
                    </p>
                  ))}
                </div>
              )}

              {/* Validation / Import Errors */}
              {csvErrors.length > 0 && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 space-y-1.5 max-h-44 overflow-y-auto">
                  <p className="font-semibold">
                    {csvErrors.length} issue{csvErrors.length === 1 ? '' : 's'} found:
                  </p>
                  {csvErrors.slice(0, 25).map((err, i) => (
                    <p key={i}>{err}</p>
                  ))}
                  {csvErrors.length > 25 && (
                    <p className="opacity-80">+{csvErrors.length - 25} more similar issue(s).</p>
                  )}
                  {csvNeedsRulesPublish && (onCopyFirestoreRules || firebaseRulesUrl) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {onCopyFirestoreRules && (
                        <button
                          type="button"
                          onClick={() => {
                            void Promise.resolve(onCopyFirestoreRules()).then(() => {
                              setCsvCopiedRules(true);
                              window.setTimeout(() => setCsvCopiedRules(false), 3000);
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium cursor-pointer transition-colors"
                        >
                          {csvCopiedRules ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{csvCopiedRules ? 'Rules Copied' : 'Copy Rules'}</span>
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

              {/* Quick Email Column Mapper / Placeholder Recovery Bar */}
              {(csvMissingEmailCol || csvEmailColOverride !== undefined || csvAllowGeneratedEmail) &&
                csvText.trim().length > 0 && (
                  <div className="p-3 rounded-lg border border-blue-200/90 dark:border-blue-800/70 bg-gradient-to-r from-blue-50/90 to-indigo-50/60 dark:from-blue-950/40 dark:to-indigo-950/30 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {csvDetectedHeaders.length > 0 && (
                        <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 font-medium">
                          <span>Email column:</span>
                          <select
                            value={csvEmailColOverride === undefined ? '' : String(csvEmailColOverride)}
                            disabled={importing}
                            onChange={(e) => {
                              const nextIdx = e.target.value === '' ? undefined : Number(e.target.value);
                              setCsvEmailColOverride(nextIdx);
                              const nextPlaceholder = nextIdx !== undefined ? false : csvAllowGeneratedEmail;
                              setCsvAllowGeneratedEmail(nextPlaceholder);
                              void runCsvValidation(
                                csvText,
                                csvFillDefaults,
                                csvDefaultEnv,
                                nextIdx,
                                nextPlaceholder
                              );
                            }}
                            className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          >
                            <option value="">Auto-detect</option>
                            {csvDetectedHeaders.map((header, idx) => (
                              <option key={`${header}-${idx}`} value={idx}>
                                {header} (Col {idx + 1})
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                    <label className="inline-flex items-center gap-2 text-blue-900 dark:text-blue-200 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={csvAllowGeneratedEmail}
                        disabled={importing}
                        onChange={(e) => {
                          const nextVal = e.target.checked;
                          const nextFill = nextVal ? true : csvFillDefaults;
                          setCsvAllowGeneratedEmail(nextVal);
                          if (nextVal && !csvFillDefaults) setCsvFillDefaults(true);
                          void runCsvValidation(
                            csvText,
                            nextFill,
                            csvDefaultEnv,
                            csvEmailColOverride,
                            nextVal
                          );
                        }}
                        className="rounded border-blue-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Generate placeholder emails for rows without one</span>
                    </label>
                  </div>
                )}

              {/* Preview Table */}
              {csvPreview && csvPreview.length > 0 && (
                <div className="space-y-2">
                  <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-gradient-to-r from-emerald-50 to-teal-50/60 dark:from-emerald-950/40 dark:to-teal-950/25 text-xs text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Validated {csvPreview.length} row(s) — {csvRowClassification.importableEntries.length} account record(s) ready to save
                        {csvDefaultEnv === 'both' ? ' (Demo Sandbox + Production)' : ''}
                        {csvRowClassification.duplicateCount > 0
                          ? ` · ${csvRowClassification.duplicateCount} duplicate entry${
                              csvRowClassification.duplicateCount === 1 ? '' : 's'
                            }${csvSkipDuplicates ? ' skipped' : ''}`
                          : ''}
                        .
                      </span>
                    </span>
                    {csvValidationSource && (
                      <span className="text-[11px] font-mono opacity-80">
                        {csvValidationSource === 'server' ? 'Server validated' : 'Instant validated'}
                      </span>
                    )}
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    <div className="max-h-56 overflow-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="px-3 py-2 font-medium">Account ID</th>
                            <th className="px-3 py-2 font-medium">Advertiser</th>
                            <th className="px-3 py-2 font-medium">Email</th>
                            <th className="px-3 py-2 font-medium">US Target</th>
                            <th className="px-3 py-2 font-medium">Environments</th>
                            <th className="px-3 py-2 font-medium">Tokens</th>
                            <th className="px-3 py-2 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {csvRowClassification.items
                            .slice(0, 200)
                            .map(({ row, importableEnvs, isDuplicateExisting, isDuplicateInFile }, idx) => {
                              const skipped = csvSkipDuplicates && importableEnvs.length === 0;
                              const envText = skipped
                                ? isDuplicateExisting
                                  ? 'Exists in target'
                                  : 'Dup in CSV'
                                : importableEnvs.length === 2
                                ? 'Prod + Demo'
                                : importableEnvs[0] === 'demo_sandbox'
                                ? 'Demo only'
                                : 'Prod only';
                              return (
                                <tr
                                  key={`${row.accountCode}-${idx}`}
                                  className={
                                    skipped
                                      ? 'bg-slate-50/80 dark:bg-slate-900/40 text-slate-400 line-through'
                                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors'
                                  }
                                >
                                  <td className="px-3 py-2 font-mono whitespace-nowrap">{row.accountCode}</td>
                                  <td className="px-3 py-2 max-w-[140px] truncate">{row.advertiserName}</td>
                                  <td className="px-3 py-2 max-w-[170px] truncate">{row.email}</td>
                                  <td className="px-3 py-2 whitespace-nowrap">
                                    {row.primaryCity}, {row.primaryState} {row.targetZip}
                                  </td>
                                  <td className="px-3 py-2 whitespace-nowrap text-slate-500 dark:text-slate-400 no-underline">
                                    {envText}
                                  </td>
                                  <td className="px-3 py-2 font-mono tabular-nums">{row.tokenBalance}</td>
                                  <td className="px-3 py-2 whitespace-nowrap">
                                    <StatusLabel status={csvDefaultActive ? 'ACTIVE' : row.status} />
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                    {csvRowClassification.items.length > 200 && (
                      <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                        Showing first 200 of {csvRowClassification.items.length.toLocaleString()} validated rows (all {csvRowClassification.importableEntries.length.toLocaleString()} records will be imported).
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Import Progress Bar */}
              {importing && importProgress && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                      <span>
                        Saving account record {importProgress.current} of {importProgress.total}...
                      </span>
                    </span>
                    <span className="font-mono tabular-nums">
                      {Math.round((importProgress.current / importProgress.total) * 100)}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <motion.div
                      initial={false}
                      animate={{ scaleX: importProgress.current / importProgress.total }}
                      transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full w-full origin-left bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-500"
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setCsvOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={validatingCsv || importing || !csvText.trim()}
                    onClick={handleValidateCsv}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    {validatingCsv && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{validatingCsv ? 'Validating...' : 'Re-validate'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleImportCsvRows()}
                    disabled={
                      importing ||
                      validatingCsv ||
                      !csvText.trim() ||
                      (csvPreview !== null && csvRowClassification.importableEntries.length === 0)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-xs disabled:opacity-50 cursor-pointer transition-all duration-150"
                  >
                    {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {importing
                        ? `Saving (${importProgress?.current ?? 0}/${importProgress?.total ?? 0})...`
                        : csvRowClassification.importableEntries.length > 0
                        ? `Import ${csvRowClassification.importableEntries.length} Record${
                            csvRowClassification.importableEntries.length === 1 ? '' : 's'
                          }`
                        : 'Validate & Import'}
                    </span>
                  </button>
                </div>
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
        readOnly={!canEdit}
        ephemeralPlaintextToken={
          liveSelectedAccount ? ephemeralProfileTokens[liveSelectedAccount.id] : undefined
        }
        onProfileTokenGenerated={(acctId, plaintext, prefix) => {
          registerEphemeralToken(acctId, plaintext);
          setSelectedAccount((prev) =>
            prev && prev.id === acctId ? { ...prev, profileTokenPrefix: prefix } : prev
          );
        }}
        onSaveProfileTokenCredential={onSaveProfileTokenCredential}
        onCreateStarterAd={(acct) =>
          onAutoPostAd(
            buildStarterWomenSeekMenAd({
              accountId: acct.id,
              accountCode: acct.accountCode,
              advertiserName: acct.advertiserName,
              primaryCity: acct.primaryCity,
              primaryState: acct.primaryState,
              targetZip: acct.targetZip,
              environment: acct.environment,
            })
          )
        }
        onEditAd={onEditAd}
        onClose={() => setSelectedAccount(null)}
        onSaveUpdates={async (id, updates) => {
          await onUpdateAccount(id, updates);
          setSelectedAccount((prev) => (prev ? { ...prev, ...updates } : null));
          onNotify('Profile Saved', 'Advertiser profile, contact info, and status updated.', 'success');
        }}
        onCopyFirestoreRules={onCopyFirestoreRules}
        firebaseRulesUrl={firebaseRulesUrl}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Advertiser Account?"
        description={`Are you sure you want to remove account ${deleteTarget?.accountCode} (${deleteTarget?.advertiserName})? This action cannot be undone.`}
        confirmLabel="Remove Account"
        destructive
        busy={deletingSingle}
        onCancel={() => {
          if (!deletingSingle) setDeleteTarget(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeletingSingle(true);
          try {
            await onDeleteAccount(deleteTarget.id, deleteTarget.accountCode);
            setSelectedIds((prev) => {
              const next = new Set(prev);
              next.delete(deleteTarget.id);
              return next;
            });
            if (selectedAccount?.id === deleteTarget.id) {
              setSelectedAccount(null);
            }
            setDeleteTarget(null);
            onNotify('Account Removed', 'The account record has been removed.', 'info');
          } catch (err) {
            onNotify('Remove Failed', parseFriendlyError(err, 'Unable to remove account.'), 'error');
          } finally {
            setDeletingSingle(false);
          }
        }}
      />

      <ConfirmDialog
        open={batchDeleteConfirmOpen}
        title={`Remove ${selectedAccounts.length} Advertiser Account${selectedAccounts.length === 1 ? '' : 's'}?`}
        description={`This will permanently remove ${selectedAccounts.length} selected account record${
          selectedAccounts.length === 1 ? '' : 's'
        } (${selectedAccounts
          .slice(0, 5)
          .map((a) => a.accountCode)
          .join(', ')}${selectedAccounts.length > 5 ? `, +${selectedAccounts.length - 5} more` : ''}). This action cannot be undone.`}
        confirmLabel={`Remove ${selectedAccounts.length} Account${selectedAccounts.length === 1 ? '' : 's'}`}
        destructive
        busy={batchDeleting}
        onCancel={() => {
          if (!batchDeleting) setBatchDeleteConfirmOpen(false);
        }}
        onConfirm={() => void handleBatchDeleteConfirmed()}
      />

      <ConfirmDialog
        open={replaceDemoConfirmOpen}
        title="Replace Demo Sandbox with Active Production Accounts?"
        description={
          activeProdCount > 0
            ? `This will permanently save your ${activeProdCount} ACTIVE Production account${
                activeProdCount === 1 ? '' : 's'
              } into Firestore as the default Demo Sandbox accounts and remove all ${demoCount} existing Demo Sandbox account${
                demoCount === 1 ? '' : 's'
              }. New defaults are saved first so no data is lost if a write fails.`
            : `No Production accounts are marked ACTIVE yet. This will copy all ${prodCount} Production account${
                prodCount === 1 ? '' : 's'
              } as ACTIVE permanent default Demo Sandbox accounts and remove all ${demoCount} older Demo Sandbox account${
                demoCount === 1 ? '' : 's'
              }.`
        }
        confirmLabel={
          replacingDemo && replaceDemoProgress
            ? `Syncing (${replaceDemoProgress.done}/${replaceDemoProgress.total})...`
            : `Replace Demo (${activeProdCount > 0 ? activeProdCount : prodCount} Active)`
        }
        busy={replacingDemo}
        onCancel={() => {
          if (!replacingDemo) setReplaceDemoConfirmOpen(false);
        }}
        onConfirm={() => void handleConfirmReplaceDemoWithProduction()}
      />
    </div>
  );
}
