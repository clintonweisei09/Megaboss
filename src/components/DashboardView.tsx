import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Upload,
  Download,
  RefreshCw,
  Search,
  Eye,
  EyeOff,
  Edit3,
  Trash2,
  Mail,
  MapPin,
  BarChart3,
  Zap,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Layers,
  Globe,
  Lock,
  Info,
  X,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  Megaphone,
  Sparkles,
  AlertTriangle,
  FileSpreadsheet,
} from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { US_STATES, getCitiesByState } from '../data/usLocations.ts';
import {
  DASHBOARD_SAMPLE_CSV,
  exportAccountsToCsv,
  parseDashboardImportRows,
  type DashboardImportRow,
} from '../lib/csvUtils.ts';
import { ADMIN_ONLY_ERROR_MESSAGE } from '../lib/accessControl.ts';
import {
  allocateUniqueProxyAssignment,
  findProxyOrIpConflict,
  validateClientIpAddress,
} from '../lib/ipValidation.ts';
import {
  buildProxyMapNodes,
  summarizeRegionalResidency,
} from '../lib/usResidencyMap.ts';
import type {
  AccountStatus,
  Advertisement,
  AdvertiserAccount,
  AuditLog,
  AuthorizedIpRecord,
  EmailConnection,
  EnvironmentMode,
  GmailAccountRecord,
  IpAccessLogRecord,
  NavSection,
  UsMailAccountRecord,
} from '../types/megamanager.ts';

export interface CompleteAccountCreatedResult {
  accountId: string;
  accountCode: string;
  advertiserName: string;
  tokenPrefix?: string;
  plaintextTokenOnce?: string;
  starterAdId?: string;
}

export interface DashboardImportResult {
  importedCount: number;
  skipped: Array<{ email: string; reason: string }>;
  createdSummaries: CompleteAccountCreatedResult[];
}

interface DashboardViewProps {
  accounts: AdvertiserAccount[];
  gmailAccounts: GmailAccountRecord[];
  usMailAccounts: UsMailAccountRecord[];
  authorizedIps: AuthorizedIpRecord[];
  emailConnections: EmailConnection[];
  advertisements?: Advertisement[];
  ephemeralProfileTokens?: Record<string, string>;
  auditLogs: AuditLog[];
  ipAccessLogs: IpAccessLogRecord[];
  canEdit: boolean;
  clientIp?: string;
  clientCountryCode?: string;
  clientLocationLabel?: string;
  isUsResident?: boolean;
  onNavigate: (section: NavSection) => void;
  onRefreshWorkspace: () => Promise<void>;
  onCreateCompleteAccount: (input: CompleteAccountFormInput) => Promise<CompleteAccountCreatedResult | void>;
  onUpdateCompleteAccount: (account: AdvertiserAccount, input: CompleteAccountFormInput) => Promise<void>;
  onImportDashboardAccounts?: (
    rows: DashboardImportRow[],
    options: { autoAssignUniqueProxies: boolean; sealProvidedPasswords: boolean }
  ) => Promise<DashboardImportResult>;
  onQuickSetAccountPassword?: (
    account: AdvertiserAccount,
    kind: 'GMAIL' | 'US_MAIL' | 'MEGA',
    plaintext: string
  ) => Promise<void>;
  onDeleteAccount: (account: AdvertiserAccount) => Promise<void>;
  onAutoPostStarterAd?: (account: AdvertiserAccount) => Promise<string>;
  onRevealCredential: (credentialId: string) => Promise<string>;
  onInspectInMegaAccounts: (accountId: string) => void;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export interface CompleteAccountFormInput {
  accountCode: string;
  advertiserName: string;
  businessIdentifier: string;
  megaPassword?: string;
  gmailEmail: string;
  gmailProvider: string;
  gmailPassword?: string;
  usMailEmail: string;
  usMailPassword?: string;
  assignedIpAddress: string;
  proxyReference?: string;
  ipProxyLabel?: string;
  ipRestrictionEnabled: boolean;
  status: AccountStatus;
  primaryState: string;
  primaryCity: string;
  targetZip: string;
  mobileNumber: string;
  age?: number;
  profilePhotoUrl?: string;
  tokenBalance?: number;
  autoPostWomenSeekMen?: boolean;
  environment: EnvironmentMode;
  notes: string;
}

const PAGE_SIZE = 10;

function mapAccountStatusLabel(status: string): 'Active' | 'Pending' | 'Inactive' {
  const upper = status.toUpperCase();
  if (upper === 'ACTIVE') return 'Active';
  if (upper.includes('PENDING')) return 'Pending';
  return 'Inactive';
}

function formatShortTimestamp(val: unknown): string {
  if (!val) return 'Just now';
  if (typeof val === 'string') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
    return val;
  }
  if (typeof val === 'object' && 'seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
    const d = new Date((val as { seconds: number }).seconds * 1000);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return 'Recent';
}

function GoogleProviderLogo() {
  return (
    <span className="w-5 h-5 rounded-full bg-white border border-slate-200 flex items-center justify-center shrink-0">
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
        />
      </svg>
    </span>
  );
}

export function DashboardView({
  accounts,
  gmailAccounts,
  usMailAccounts,
  authorizedIps,
  emailConnections,
  advertisements = [],
  ephemeralProfileTokens = {},
  auditLogs,
  ipAccessLogs,
  canEdit,
  clientIp,
  clientCountryCode = 'US',
  clientLocationLabel,
  isUsResident = true,
  onNavigate,
  onRefreshWorkspace,
  onCreateCompleteAccount,
  onUpdateCompleteAccount,
  onImportDashboardAccounts,
  onQuickSetAccountPassword,
  onDeleteAccount,
  onAutoPostStarterAd,
  onRevealCredential,
  onInspectInMegaAccounts,
  onNotify,
}: DashboardViewProps) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);

  // Authorized credential reveal state (in memory only)
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, string>>({});
  const [revealingKey, setRevealingKey] = useState<string | null>(null);
  const [revealingPageAll, setRevealingPageAll] = useState(false);
  const [createdSummary, setCreatedSummary] = useState<CompleteAccountCreatedResult | null>(null);
  const [copiedIdTag, setCopiedIdTag] = useState<string | null>(null);
  const [postingStarterAdId, setPostingStarterAdId] = useState(false);

  // Quick Set Password modal
  const [quickSetTarget, setQuickSetTarget] = useState<{
    account: AdvertiserAccount;
    kind: 'GMAIL' | 'US_MAIL' | 'MEGA';
    emailLabel: string;
  } | null>(null);
  const [quickSetValue, setQuickSetValue] = useState('');
  const [savingQuickSet, setSavingQuickSet] = useState(false);

  // Direct Dashboard Import Accounts modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRawText, setImportRawText] = useState('');
  const [importAutoProxy, setImportAutoProxy] = useState(true);
  const [importSealPasswords, setImportSealPasswords] = useState(true);
  const [importingAccounts, setImportingAccounts] = useState(false);
  const [lastImportResult, setLastImportResult] = useState<DashboardImportResult | null>(null);

  // Add / Edit Account Modal
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AdvertiserAccount | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formBiz, setFormBiz] = useState('');
  const [formMegaPassword, setFormMegaPassword] = useState('');
  const [formGmailEmail, setFormGmailEmail] = useState('');
  const [formGmailProvider, setFormGmailProvider] = useState('gmail.com');
  const [formGmailPassword, setFormGmailPassword] = useState('');
  const [formUsMailEmail, setFormUsMailEmail] = useState('');
  const [formUsMailPassword, setFormUsMailPassword] = useState('');
  const [formIpAddress, setFormIpAddress] = useState('');
  const [formProxyRef, setFormProxyRef] = useState('');
  const [formIpLabel, setFormIpLabel] = useState('');
  const [formIpRestrict, setFormIpRestrict] = useState(true);
  const [formStatus, setFormStatus] = useState<AccountStatus>('ACTIVE');
  const [formState, setFormState] = useState('NY');
  const [formCity, setFormCity] = useState('New York City');
  const [formZip, setFormZip] = useState('10019');
  const [formMobile, setFormMobile] = useState('');
  const [formEnv, setFormEnv] = useState<EnvironmentMode>('production');
  const [formNotes, setFormNotes] = useState('');
  const [showFormPasswords, setShowFormPasswords] = useState<{
    mega: boolean;
    gmail: boolean;
    usMail: boolean;
  }>({ mega: false, gmail: false, usMail: false });

  // Quick View Modal & Delete Confirm
  const [viewAccount, setViewAccount] = useState<AdvertiserAccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdvertiserAccount | null>(null);
  const [deleting, setDeleting] = useState(false);

  const starterAdByAccountId = useMemo(() => {
    const map = new Map<string, Advertisement>();
    for (const ad of advertisements) {
      const existing = map.get(ad.accountId);
      if (!existing || (existing.category !== 'WOMEN SEEK MEN' && ad.category === 'WOMEN SEEK MEN')) {
        map.set(ad.accountId, ad);
      }
    }
    return map;
  }, [advertisements]);

  const handleCopyText = async (value: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedIdTag(tag);
      window.setTimeout(() => setCopiedIdTag((prev) => (prev === tag ? null : prev)), 2000);
    } catch {
      onNotify('Copy Unavailable', 'Clipboard access was blocked by the browser.', 'warning');
    }
  };

  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.archived),
    [accounts]
  );

  const residencyNodes = useMemo(
    () =>
      buildProxyMapNodes(authorizedIps, accounts, {
        clientCountryCode,
      }),
    [authorizedIps, accounts, clientCountryCode]
  );

  const regionalSummaries = useMemo(
    () => summarizeRegionalResidency(residencyNodes, clientCountryCode),
    [residencyNodes, clientCountryCode]
  );

  // Dynamic Summary Metrics calculated exclusively from database records (never hardcoded)
  const summaryStats = useMemo(() => {
    const gmailMap = new Map<string, { active: boolean }>();
    for (const g of gmailAccounts) {
      gmailMap.set(g.email.trim().toLowerCase(), { active: g.status === 'ACTIVE' });
    }
    for (const ec of emailConnections) {
      const key = ec.email.trim().toLowerCase();
      if (!gmailMap.has(key)) {
        gmailMap.set(key, { active: ec.connectionHealth === 'HEALTHY' });
      }
    }
    for (const acc of activeAccounts) {
      const candidate = (acc.gmailEmail || acc.email || '').trim().toLowerCase();
      if (candidate && candidate.includes('@') && !gmailMap.has(candidate)) {
        gmailMap.set(candidate, { active: acc.status === 'ACTIVE' });
      }
    }
    const totalGmail = gmailMap.size;
    const activeGmail = Array.from(gmailMap.values()).filter((v) => v.active).length;

    const totalMega = activeAccounts.length;
    const activeMega = activeAccounts.filter((a) => a.status === 'ACTIVE').length;

    const usMailMap = new Map<string, { active: boolean }>();
    for (const u of usMailAccounts) {
      usMailMap.set(u.email.trim().toLowerCase(), { active: u.status === 'ACTIVE' });
    }
    for (const acc of activeAccounts) {
      const candidate = (acc.usMailEmail || '').trim().toLowerCase();
      if (candidate && candidate.includes('@') && !usMailMap.has(candidate)) {
        usMailMap.set(candidate, { active: acc.status === 'ACTIVE' });
      }
    }
    const totalUsMail = usMailMap.size;
    const activeUsMail = Array.from(usMailMap.values()).filter((v) => v.active).length;

    const totalIps = authorizedIps.length;
    const onlineIps = authorizedIps.filter((ip) => ip.status === 'ACTIVE').length;

    return {
      totalGmail,
      activeGmail,
      totalMega,
      activeMega,
      totalUsMail,
      activeUsMail,
      totalIps,
      onlineIps,
    };
  }, [activeAccounts, gmailAccounts, usMailAccounts, authorizedIps, emailConnections]);

  const enrichedRows = useMemo(() => {
    const gmailById = new Map(gmailAccounts.map((g) => [g.id, g]));
    const usMailById = new Map(usMailAccounts.map((u) => [u.id, u]));
    const ipById = new Map(authorizedIps.map((ip) => [ip.id, ip]));

    return activeAccounts.map((acc) => {
      const linkedGmail = acc.gmailAccountId
        ? gmailById.get(acc.gmailAccountId)
        : gmailAccounts.find((g) => g.linkedMegaAccountId === acc.id);
      const linkedUsMail = acc.usMailAccountId
        ? usMailById.get(acc.usMailAccountId)
        : usMailAccounts.find((u) => u.linkedMegaAccountId === acc.id);
      const linkedIp = acc.assignedIpId
        ? ipById.get(acc.assignedIpId)
        : authorizedIps.find((ip) => ip.associatedAccountId === acc.id);

      const gmailEmail = acc.gmailEmail || linkedGmail?.email || acc.email || '—';
      const gmailProvider =
        acc.gmailProvider ||
        linkedGmail?.provider ||
        (gmailEmail.includes('@') ? gmailEmail.split('@')[1] : 'gmail.com');
      const gmailCredId = acc.gmailCredentialId || linkedGmail?.credentialId || '';
      const usMailEmail = acc.usMailEmail || linkedUsMail?.email || '—';
      const usMailCredId = acc.usMailCredentialId || linkedUsMail?.credentialId || '';
      const ipAddress = acc.assignedIpAddress || linkedIp?.ipAddress || '—';
      const proxyReference = acc.proxyReference || linkedIp?.proxyReference || '';
      const ipStatus = linkedIp?.status || (ipAddress !== '—' ? 'ACTIVE' : 'UNASSIGNED');

      return {
        account: acc,
        gmailEmail,
        gmailProvider,
        gmailCredId,
        megaLabel: acc.advertiserName || acc.accountCode,
        megaSub: acc.accountCode,
        megaCredId: acc.megaCredentialId || '',
        usMailEmail,
        usMailCredId,
        ipAddress,
        proxyReference,
        ipStatus,
        statusLabel: mapAccountStatusLabel(acc.status),
      };
    });
  }, [activeAccounts, gmailAccounts, usMailAccounts, authorizedIps]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enrichedRows;
    return enrichedRows.filter((row) => {
      return (
        row.gmailEmail.toLowerCase().includes(q) ||
        row.gmailProvider.toLowerCase().includes(q) ||
        row.megaLabel.toLowerCase().includes(q) ||
        row.megaSub.toLowerCase().includes(q) ||
        row.usMailEmail.toLowerCase().includes(q) ||
        row.ipAddress.toLowerCase().includes(q) ||
        row.account.primaryCity.toLowerCase().includes(q) ||
        row.account.primaryState.toLowerCase().includes(q) ||
        row.statusLabel.toLowerCase().includes(q)
      );
    });
  }, [enrichedRows, search]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const paginatedRows = filteredRows.slice(pageStart, pageStart + PAGE_SIZE);

  // Merge real recent activity from Firestore auditLogs + server ipAccessLogs
  const recentActivity = useMemo(() => {
    const items: Array<{
      id: string;
      timeText: string;
      sortMs: number;
      summary: string;
      tone: 'green' | 'blue' | 'purple' | 'red';
    }> = [];

    for (const log of auditLogs.slice(0, 12)) {
      let sortMs = 0;
      if (
        log.createdAt &&
        typeof log.createdAt === 'object' &&
        'seconds' in log.createdAt &&
        typeof (log.createdAt as { seconds: unknown }).seconds === 'number'
      ) {
        sortMs = (log.createdAt as { seconds: number }).seconds * 1000;
      }
      const actionUpper = log.action.toUpperCase();
      const tone: 'green' | 'blue' | 'purple' | 'red' =
        actionUpper.includes('DELETE') || actionUpper.includes('REVOKE') || actionUpper.includes('REJECT')
          ? 'red'
          : actionUpper.includes('CREATE') || actionUpper.includes('ADD')
          ? 'purple'
          : actionUpper.includes('ACTIVATE') || actionUpper.includes('VERIF')
          ? 'green'
          : 'blue';

      items.push({
        id: `audit-${log.id}`,
        timeText: formatShortTimestamp(log.createdAt),
        sortMs,
        summary: log.summary,
        tone,
      });
    }

    for (const ipLog of ipAccessLogs.slice(0, 8)) {
      const sortMs = ipLog.recordedAt ? Date.parse(ipLog.recordedAt) || 0 : 0;
      const tone: 'green' | 'blue' | 'purple' | 'red' =
        ipLog.outcome.includes('REJECTED') || ipLog.outcome.includes('BLOCKED') || ipLog.outcome === 'IP_REVOKED'
          ? 'red'
          : ipLog.outcome === 'IP_ADDED'
          ? 'purple'
          : ipLog.outcome === 'LOGIN_ALLOWED'
          ? 'green'
          : 'blue';
      items.push({
        id: `ip-${ipLog.id}`,
        timeText: formatShortTimestamp(ipLog.recordedAt || ipLog.createdAt),
        sortMs,
        summary: ipLog.reason,
        tone,
      });
    }

    return items.sort((a, b) => b.sortMs - a.sortMs).slice(0, 5);
  }, [auditLogs, ipAccessLogs]);

  const parsedImport = useMemo(
    () =>
      importRawText.trim()
        ? parseDashboardImportRows(importRawText, { defaultEnvironment: 'production', maxRows: 100 })
        : { validRows: [], errors: [], warnings: [] },
    [importRawText]
  );

  const nextUniqueProxyForForm = useMemo(() => {
    const excludeAcctId = editingAccount?.id;
    return allocateUniqueProxyAssignment({
      existingIps: [
        ...accounts
          .filter((a) => !a.archived && a.id !== excludeAcctId)
          .map((a) => a.assignedIpAddress || ''),
        ...authorizedIps
          .filter((ip) => ip.associatedAccountId !== excludeAcctId)
          .map((ip) => ip.ipAddress),
      ],
      existingProxyRefs: [
        ...accounts
          .filter((a) => !a.archived && a.id !== excludeAcctId)
          .map((a) => a.proxyReference || ''),
        ...authorizedIps
          .filter((ip) => ip.associatedAccountId !== excludeAcctId)
          .map((ip) => ip.proxyReference || ''),
      ],
      seedIndex: accounts.length,
    });
  }, [accounts, authorizedIps, editingAccount]);

  const openAddModal = () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setEditingAccount(null);
    setFormCode(`MP-${Date.now().toString().slice(-5)}`);
    setFormName('');
    setFormBiz('');
    setFormMegaPassword('');
    setFormGmailEmail('');
    setFormGmailProvider('gmail.com');
    setFormGmailPassword('');
    setFormUsMailEmail('');
    setFormUsMailPassword('');
    setFormIpAddress(nextUniqueProxyForForm.ipAddress);
    setFormProxyRef(nextUniqueProxyForForm.proxyReference);
    setFormIpLabel('Dedicated Account Proxy');
    setFormIpRestrict(true);
    setFormStatus('ACTIVE');
    setFormState('NY');
    setFormCity('New York City');
    setFormZip('10019');
    setFormMobile('');
    setFormEnv('production');
    setFormNotes('');
    setShowFormPasswords({ mega: false, gmail: false, usMail: false });
    setFormModalOpen(true);
  };

  const openEditModal = (acc: AdvertiserAccount) => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setEditingAccount(acc);
    setFormCode(acc.accountCode);
    setFormName(acc.advertiserName);
    setFormBiz(acc.businessIdentifier);
    setFormMegaPassword('');
    setFormGmailEmail(acc.gmailEmail || acc.email || '');
    setFormGmailProvider(acc.gmailProvider || 'gmail.com');
    setFormGmailPassword('');
    setFormUsMailEmail(acc.usMailEmail || '');
    setFormUsMailPassword('');
    setFormIpAddress(acc.assignedIpAddress || '');
    setFormProxyRef(acc.proxyReference || '');
    setFormIpLabel('Assigned Account Proxy');
    setFormIpRestrict(Boolean(acc.ipRestrictionEnabled));
    setFormStatus(acc.status);
    setFormState(acc.primaryState);
    setFormCity(acc.primaryCity);
    setFormZip(acc.targetZip);
    setFormMobile(acc.mobileNumber || '');
    setFormEnv(acc.environment);
    setFormNotes(acc.notes || '');
    setShowFormPasswords({ mega: false, gmail: false, usMail: false });
    setFormModalOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    let normalizedIp = '';
    if (formIpAddress.trim()) {
      const ipCheck = validateClientIpAddress(formIpAddress);
      if (!ipCheck.valid) {
        onNotify(
          ipCheck.isSuspectMistypedExample ? 'Corrected IP Required' : 'Invalid IP Address',
          ipCheck.error || 'Enter a valid IPv4 or IPv6 address before saving.',
          'error'
        );
        return;
      }
      normalizedIp = ipCheck.normalized;
    }

    const conflictCheck = findProxyOrIpConflict({
      ipAddress: normalizedIp,
      proxyReference: formProxyRef.trim(),
      currentAccountId: editingAccount?.id,
      currentEmail: formGmailEmail.trim(),
      existingAccounts: accounts,
      existingIps: authorizedIps,
    });
    if (conflictCheck.conflict) {
      onNotify(
        'Unique Proxy Required',
        conflictCheck.message || 'Each email and account must use a unique proxy IP and Proxy Number.',
        'error'
      );
      return;
    }

    setSavingForm(true);
    try {
      const payload: CompleteAccountFormInput = {
        accountCode: formCode.trim(),
        advertiserName: formName.trim(),
        businessIdentifier: (formBiz.trim() || formName.trim() || formCode.trim()).slice(0, 120),
        megaPassword: formMegaPassword.trim() || undefined,
        gmailEmail: formGmailEmail.trim(),
        gmailProvider: formGmailProvider.trim() || 'gmail.com',
        gmailPassword: formGmailPassword.trim() || undefined,
        usMailEmail: formUsMailEmail.trim(),
        usMailPassword: formUsMailPassword.trim() || undefined,
        assignedIpAddress: normalizedIp,
        proxyReference: formProxyRef.trim() || undefined,
        ipProxyLabel: formIpLabel.trim() || 'Dedicated Account Proxy',
        ipRestrictionEnabled: formIpRestrict,
        status: formStatus,
        primaryState: formState,
        primaryCity: formCity,
        targetZip: formZip,
        mobileNumber: formMobile.trim(),
        environment: formEnv,
        notes: formNotes.trim(),
      };
      if (editingAccount) {
        await onUpdateCompleteAccount(editingAccount, payload);
        onNotify('Account Updated', `Saved changes to ${payload.advertiserName || payload.accountCode}.`, 'success');
      } else {
        const result = await onCreateCompleteAccount(payload);
        if (result) {
          setCreatedSummary(result);
        }
        setSearch('');
        setPage(1);
        onNotify(
          'Account Added',
          result?.starterAdId
            ? `Created ${payload.accountCode} with profile token and WOMEN SEEK MEN Ad ID (${result.starterAdId}).`
            : `Created account ${payload.advertiserName || payload.accountCode}.`,
          'success'
        );
      }
      setFormModalOpen(false);
      setFormMegaPassword('');
      setFormGmailPassword('');
      setFormUsMailPassword('');
    } catch (err) {
      onNotify('Save Failed', err instanceof Error ? err.message : 'Unable to save account.', 'error');
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleRevealSecret = async (cacheKey: string, credentialId: string) => {
    if (revealedSecrets[cacheKey]) {
      setRevealedSecrets((prev) => {
        const next = { ...prev };
        delete next[cacheKey];
        return next;
      });
      return;
    }
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    if (!credentialId) {
      onNotify('No Password Saved', 'Use Set or Edit to encrypt and store a password for this email.', 'info');
      return;
    }
    setRevealingKey(cacheKey);
    try {
      const plaintext = await onRevealCredential(credentialId);
      setRevealedSecrets((prev) => ({ ...prev, [cacheKey]: plaintext }));
    } catch (err) {
      onNotify('Decrypt Failed', err instanceof Error ? err.message : 'Unable to decrypt password.', 'error');
    } finally {
      setRevealingKey(null);
    }
  };

  const pageHasRevealedSecrets = useMemo(
    () =>
      paginatedRows.some(
        (r) =>
          Boolean(revealedSecrets[`gmail-${r.account.id}`]) ||
          Boolean(revealedSecrets[`usmail-${r.account.id}`]) ||
          Boolean(revealedSecrets[`mega-${r.account.id}`])
      ),
    [paginatedRows, revealedSecrets]
  );

  const handleToggleRevealPagePasswords = async () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    if (pageHasRevealedSecrets) {
      setRevealedSecrets({});
      return;
    }
    setRevealingPageAll(true);
    try {
      const updates: Record<string, string> = {};
      for (const row of paginatedRows) {
        if (row.gmailCredId && !revealedSecrets[`gmail-${row.account.id}`]) {
          try {
            updates[`gmail-${row.account.id}`] = await onRevealCredential(row.gmailCredId);
          } catch {
            // Skip undecryptable entry
          }
        }
        if (row.usMailCredId && !revealedSecrets[`usmail-${row.account.id}`]) {
          try {
            updates[`usmail-${row.account.id}`] = await onRevealCredential(row.usMailCredId);
          } catch {
            // Skip undecryptable entry
          }
        }
        if (row.megaCredId && !revealedSecrets[`mega-${row.account.id}`]) {
          try {
            updates[`mega-${row.account.id}`] = await onRevealCredential(row.megaCredId);
          } catch {
            // Skip undecryptable entry
          }
        }
      }
      if (Object.keys(updates).length === 0) {
        onNotify(
          'No Saved Passwords on Page',
          'Use "Set" or "Import Accounts" to store AES-256-GCM encrypted password sets first.',
          'info'
        );
      } else {
        setRevealedSecrets((prev) => ({ ...prev, ...updates }));
      }
    } finally {
      setRevealingPageAll(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportAccountsToCsv(filteredRows.map((r) => r.account));
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `megamanager-accounts-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(
      'CSV Exported',
      `Exported ${filteredRows.length} account record(s). Passwords are excluded by security policy.`,
      'success'
    );
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshWorkspace();
      onNotify('Workspace Refreshed', 'Live database metrics and IP authorization status synchronized.', 'success');
    } catch (err) {
      onNotify('Refresh Failed', err instanceof Error ? err.message : 'Unable to refresh.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const availableCities = useMemo(() => getCitiesByState(formState), [formState]);

  return (
    <div className="space-y-6">
      {/* Row 1: Four Vibrant Summary Panels */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('gmail')}
          className="bg-card-gmail text-white rounded-2xl p-5 shadow-md shadow-blue-900/15 hover:shadow-lg hover:-translate-y-0.5 transition-all text-left flex items-center gap-4 cursor-pointer"
        >
          <div className="w-14 h-14 rounded-2xl bg-white flex items-center justify-center shrink-0 shadow-sm">
            <svg viewBox="0 0 24 24" className="w-8 h-8" aria-hidden="true">
              <path fill="#EA4335" d="M20 6v12h-3V9.5L12 13.5 7 9.5V18H4V6l8 6 8-6z" />
              <path fill="#4285F4" d="M4 6v12h3V9.5L4 6z" />
              <path fill="#34A853" d="M20 6v12h-3V9.5L20 6z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-3xl font-bold font-display tabular-nums leading-none">
              {summaryStats.totalGmail}
            </p>
            <p className="text-sm font-semibold text-white/95 mt-1.5">Gmail Accounts</p>
            <p className="text-xs font-medium text-emerald-200 mt-0.5 tabular-nums">
              ↑ {summaryStats.activeGmail} Active
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('mega')}
          className="bg-card-mega text-white rounded-2xl p-5 shadow-md shadow-rose-900/15 hover:shadow-lg hover:-translate-y-0.5 transition-all text-left flex items-center gap-4 cursor-pointer"
        >
          <div className="w-14 h-14 rounded-full bg-white flex items-center justify-center shrink-0 shadow-sm">
            <span className="text-2xl font-extrabold text-rose-600 font-display">M</span>
          </div>
          <div className="min-w-0">
            <p className="text-3xl font-bold font-display tabular-nums leading-none">
              {summaryStats.totalMega}
            </p>
            <p className="text-sm font-semibold text-white/95 mt-1.5">Mega Accounts</p>
            <p className="text-xs font-medium text-emerald-100 mt-0.5 tabular-nums">
              ↑ {summaryStats.activeMega} Active
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('mega')}
          className="bg-card-usmail text-white rounded-2xl p-5 shadow-md shadow-emerald-900/15 hover:shadow-lg hover:-translate-y-0.5 transition-all text-left flex items-center gap-4 cursor-pointer"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Mail className="w-8 h-8 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-3xl font-bold font-display tabular-nums leading-none">
              {summaryStats.totalUsMail}
            </p>
            <p className="text-sm font-semibold text-white/95 mt-1.5">US Mail Accounts</p>
            <p className="text-xs font-medium text-emerald-50 mt-0.5 tabular-nums">
              ↑ {summaryStats.activeUsMail} Active
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('proxy_ip')}
          className="bg-card-ip text-white rounded-2xl p-5 shadow-md shadow-purple-900/15 hover:shadow-lg hover:-translate-y-0.5 transition-all text-left flex items-center gap-4 cursor-pointer"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <MapPin className="w-8 h-8 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-3xl font-bold font-display tabular-nums leading-none">
              {summaryStats.totalIps}
            </p>
            <p className="text-sm font-semibold text-white/95 mt-1.5">IP Addresses</p>
            <p className="text-xs font-medium text-purple-100 mt-0.5 tabular-nums">
              ↑ {summaryStats.onlineIps} Online
            </p>
          </div>
        </button>
      </div>

      {/* Active US Residency & Proxy Region Status Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl px-4 py-3 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold tracking-tight ${
              isUsResident
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/90 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80 residency-pulse-badge'
                : 'bg-rose-50 text-rose-700 border border-rose-200/90 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isUsResident
                  ? 'residency-pulse-dot bg-emerald-500 text-emerald-500'
                  : 'bg-rose-500'
              }`}
            />
            <span>{isUsResident ? 'US Residency Verified' : `Non-US Restricted (${clientCountryCode})`}</span>
          </span>
          <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
            {clientLocationLabel
              ? `${clientLocationLabel}${clientIp ? ` · ${clientIp}` : ''}`
              : clientIp
              ? `Session IP ${clientIp}`
              : 'US Residents Only enforcement active'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {regionalSummaries.map((reg) => {
            const isVerifiedActive = reg.residencyStatus === 'US_RESIDENT_VERIFIED';
            const isRestricted = reg.residencyStatus === 'NON_US_RESTRICTED';
            return (
              <button
                key={reg.region}
                type="button"
                onClick={() => onNavigate('proxy_ip')}
                title={`Open US Proxy & Residency Map for ${reg.region} (${reg.activeProxies} active / ${reg.totalProxies} total)`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  isVerifiedActive
                    ? 'residency-pulse-badge bg-emerald-50/90 hover:bg-emerald-100/90 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:hover:bg-emerald-950/80 dark:border-emerald-800/80 dark:text-emerald-200'
                    : isRestricted
                    ? 'bg-rose-50/90 hover:bg-rose-100/90 border-rose-200 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800/70 dark:text-rose-300'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800/70 dark:hover:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {isVerifiedActive ? (
                  <span className="residency-pulse-dot w-1.5 h-1.5 rounded-full bg-emerald-500 text-emerald-500 shrink-0" />
                ) : (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isRestricted ? 'bg-rose-500' : 'bg-slate-400'
                    }`}
                  />
                )}
                <span>{reg.region}</span>
                <span className="font-bold">
                  {isVerifiedActive ? 'US Verified' : isRestricted ? 'Restricted' : 'Standby'}
                </span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">
                  ({reg.activeProxies}/{reg.totalProxies})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Newly Created Profile Token & Posted WOMEN SEEK MEN Ad ID Summary */}
      {createdSummary && (
        <div className="bg-gradient-to-r from-amber-50 via-white to-indigo-50 dark:from-amber-950/40 dark:via-slate-900 dark:to-indigo-950/40 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Profile Ready: {createdSummary.advertiserName} ({createdSummary.accountCode})
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {(createdSummary.plaintextTokenOnce || createdSummary.tokenPrefix) && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-950 border border-amber-200 dark:border-amber-800">
                  <span className="font-semibold text-amber-800 dark:text-amber-300">Profile Token:</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">
                    {createdSummary.plaintextTokenOnce || `${createdSummary.tokenPrefix}...`}
                  </span>
                  {createdSummary.plaintextTokenOnce && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(createdSummary.plaintextTokenOnce!, 'banner-token')
                      }
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-semibold cursor-pointer"
                    >
                      {copiedIdTag === 'banner-token' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedIdTag === 'banner-token' ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                </div>
              )}
              {createdSummary.starterAdId && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-950 border border-indigo-200 dark:border-indigo-800">
                  <Megaphone className="w-3.5 h-3.5 text-rose-600" />
                  <span className="font-semibold text-indigo-800 dark:text-indigo-300">
                    WOMEN SEEK MEN Ad ID:
                  </span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">
                    {createdSummary.starterAdId}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(createdSummary.starterAdId!, 'banner-ad')}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-semibold cursor-pointer"
                  >
                    {copiedIdTag === 'banner-ad' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedIdTag === 'banner-ad' ? 'Copied' : 'Copy ID'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCreatedSummary(null)}
            className="self-start lg:self-center p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            aria-label="Dismiss created profile summary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Row 2: Main Account List Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {/* Toolbar */}
        <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white leading-tight">
                Account List
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete linked Gmail, MegaPersonals, US Mail, and IP records
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-initial min-w-[210px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search any account..."
                className="w-full sm:w-56 pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Account</span>
              </button>
            )}

            {canEdit && onImportDashboardAccounts && (
              <button
                type="button"
                onClick={() => {
                  setLastImportResult(null);
                  setImportModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import Accounts</span>
              </button>
            )}

            {canEdit && filteredRows.length > 0 && (
              <button
                type="button"
                disabled={revealingPageAll}
                onClick={() => void handleToggleRevealPagePasswords()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                title="Show or hide encrypted account, Gmail & US Mail passwords on this page"
              >
                {pageHasRevealedSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>
                  {revealingPageAll
                    ? 'Decrypting...'
                    : pageHasRevealedSecrets
                    ? 'Hide Passwords'
                    : 'Show Passwords'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70 dark:text-emerald-300 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-100 hover:bg-sky-200 text-blue-700 dark:bg-blue-950/60 dark:hover:bg-blue-900/70 dark:text-blue-300 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto px-4 pt-3 pb-1">
          <table className="w-full text-left border-collapse rounded-xl overflow-hidden">
            <thead>
              <tr className="bg-table-navy text-white text-xs font-semibold">
                <th className="py-3 px-3 rounded-tl-xl whitespace-nowrap">#</th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">Gmail.com</span>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-sky-300" />
                    Gmail Email
                  </span>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-sky-300" />
                    Password
                  </span>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center">
                      M
                    </span>
                    Mega Accounts
                  </span>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-emerald-300" />
                    US Mail
                  </span>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-sky-300" />
                    Password
                  </span>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-purple-300" />
                    IP Address
                  </span>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-sky-300" />
                    Status
                  </span>
                </th>
                <th className="py-3 px-3 rounded-tr-xl text-center whitespace-nowrap">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 px-4 text-center text-slate-500 dark:text-slate-400">
                    <div className="max-w-md mx-auto space-y-2.5">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {accounts.length === 0
                          ? 'No account records stored yet'
                          : 'No accounts match your search filter'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {accounts.length === 0
                          ? 'Use Add Account or Import Accounts in the toolbar above to store your first record.'
                          : 'Clear the search box or inspect your full account directory in Mega Accounts.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row, idx) => {
                  const rowNum = pageStart + idx + 1;
                  const gmailSecretKey = `gmail-${row.account.id}`;
                  const usMailSecretKey = `usmail-${row.account.id}`;
                  const gmailRevealed = revealedSecrets[gmailSecretKey];
                  const usMailRevealed = revealedSecrets[usMailSecretKey];

                  return (
                    <tr
                      key={row.account.id}
                      className="hover:bg-blue-50/45 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-3 font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                        {rowNum}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                          <GoogleProviderLogo />
                          <span>{row.gmailProvider}</span>
                        </span>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span>{row.gmailEmail}</span>
                          {row.gmailEmail !== '—' && (
                            <button
                              type="button"
                              onClick={() => void handleCopyText(row.gmailEmail, `ge-${row.account.id}`)}
                              className="p-0.5 rounded text-slate-400 hover:text-blue-600 cursor-pointer"
                              title="Copy Gmail address"
                              aria-label={`Copy ${row.gmailEmail}`}
                            >
                              {copiedIdTag === `ge-${row.account.id}` ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {row.gmailCredId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-slate-700 dark:text-slate-200 tracking-wider">
                              {gmailRevealed ? gmailRevealed : '••••••••'}
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => void handleToggleRevealSecret(gmailSecretKey, row.gmailCredId)}
                                disabled={revealingKey === gmailSecretKey}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-blue-100 text-blue-700 dark:bg-slate-800 dark:hover:bg-blue-950/70 dark:text-blue-300 text-[10px] font-semibold cursor-pointer disabled:opacity-60"
                                title={gmailRevealed ? 'Hide password' : 'Show encrypted password'}
                                aria-label={gmailRevealed ? 'Hide Gmail password' : 'Show Gmail password'}
                              >
                                {gmailRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                <span>
                                  {revealingKey === gmailSecretKey ? '...' : gmailRevealed ? 'Hide' : 'Show'}
                                </span>
                              </button>
                            )}
                            {gmailRevealed && (
                              <button
                                type="button"
                                onClick={() => void handleCopyText(gmailRevealed, `gp-${row.account.id}`)}
                                className="p-1 rounded text-slate-400 hover:text-emerald-600 cursor-pointer"
                                title="Copy Gmail password"
                                aria-label="Copy Gmail password"
                              >
                                {copiedIdTag === `gp-${row.account.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-slate-400 text-[11px]">Not set</span>
                            {canEdit && onQuickSetAccountPassword && (
                              <button
                                type="button"
                                onClick={() => {
                                  setQuickSetTarget({
                                    account: row.account,
                                    kind: 'GMAIL',
                                    emailLabel: row.gmailEmail,
                                  });
                                  setQuickSetValue('');
                                }}
                                className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-blue-700 dark:bg-slate-800 dark:text-blue-300 text-[10px] font-semibold cursor-pointer"
                              >
                                Set
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {(() => {
                          const megaSecretKey = `mega-${row.account.id}`;
                          const megaRevealed = revealedSecrets[megaSecretKey];
                          const starterAd = starterAdByAccountId.get(row.account.id);
                          const copyableToken =
                            ephemeralProfileTokens[row.account.id] || row.account.profileTokenPrefix || '';
                          return (
                            <div className="flex items-start gap-2">
                              <span className="w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
                                M
                              </span>
                              <div className="min-w-0 space-y-0.5">
                                <p className="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[180px]">
                                  {row.megaLabel}
                                </p>
                                <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                  {row.megaSub} · {row.account.primaryCity}, {row.account.primaryState}{' '}
                                  {row.account.targetZip}
                                </p>
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  {row.megaCredId ? (
                                    <span className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] text-slate-700 dark:text-slate-200">
                                      <span>Pwd: {megaRevealed ? megaRevealed : '••••••••'}</span>
                                      {canEdit && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleToggleRevealSecret(megaSecretKey, row.megaCredId)
                                          }
                                          disabled={revealingKey === megaSecretKey}
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white hover:bg-blue-50 text-blue-700 dark:bg-slate-900 dark:hover:bg-blue-950/70 dark:text-blue-300 font-sans text-[10px] font-semibold cursor-pointer disabled:opacity-60"
                                          title={megaRevealed ? 'Hide account password' : 'Show account password'}
                                          aria-label={megaRevealed ? 'Hide account password' : 'Show account password'}
                                        >
                                          {megaRevealed ? (
                                            <EyeOff className="w-3 h-3" />
                                          ) : (
                                            <Eye className="w-3 h-3" />
                                          )}
                                          <span>
                                            {revealingKey === megaSecretKey
                                              ? '...'
                                              : megaRevealed
                                              ? 'Hide'
                                              : 'Show'}
                                          </span>
                                        </button>
                                      )}
                                      {megaRevealed && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleCopyText(megaRevealed, `mp-${row.account.id}`)
                                          }
                                          className="text-slate-400 hover:text-emerald-600 cursor-pointer"
                                          title="Copy account password"
                                        >
                                          {copiedIdTag === `mp-${row.account.id}` ? (
                                            <Check className="w-3 h-3 text-emerald-600" />
                                          ) : (
                                            <Copy className="w-3 h-3" />
                                          )}
                                        </button>
                                      )}
                                    </span>
                                  ) : (
                                    canEdit &&
                                    onQuickSetAccountPassword && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setQuickSetTarget({
                                            account: row.account,
                                            kind: 'MEGA',
                                            emailLabel: `${row.megaLabel} (${row.megaSub})`,
                                          });
                                          setQuickSetValue('');
                                        }}
                                        className="px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 text-[9px] font-semibold cursor-pointer"
                                        title="Set encrypted account password"
                                      >
                                        + Set Account Pwd
                                      </button>
                                    )
                                  )}
                                  {row.account.profileTokenPrefix && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyText(copyableToken, `tok-${row.account.id}`)
                                      }
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-mono text-[9px] hover:bg-amber-100 cursor-pointer"
                                      title={
                                        ephemeralProfileTokens[row.account.id]
                                          ? 'Copy full profile SHA-256 token'
                                          : 'Copy profile token prefix'
                                      }
                                    >
                                      <span>Tok:{row.account.profileTokenPrefix}…</span>
                                      {copiedIdTag === `tok-${row.account.id}` ? (
                                        <Check className="w-2.5 h-2.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-2.5 h-2.5 opacity-70" />
                                      )}
                                    </button>
                                  )}
                                  {starterAd && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyText(starterAd.id, `ad-${starterAd.id}`)
                                      }
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono text-[9px] hover:bg-indigo-100 cursor-pointer"
                                      title={`Copy ${starterAd.category} Ad ID: ${starterAd.id}`}
                                    >
                                      <span>Ad:{starterAd.id.slice(0, 8)}…</span>
                                      {copiedIdTag === `ad-${starterAd.id}` ? (
                                        <Check className="w-2.5 h-2.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-2.5 h-2.5 opacity-70" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span>{row.usMailEmail}</span>
                          {row.usMailEmail !== '—' && (
                            <button
                              type="button"
                              onClick={() => void handleCopyText(row.usMailEmail, `ue-${row.account.id}`)}
                              className="p-0.5 rounded text-slate-400 hover:text-emerald-600 cursor-pointer"
                              title="Copy US Mail address"
                              aria-label={`Copy ${row.usMailEmail}`}
                            >
                              {copiedIdTag === `ue-${row.account.id}` ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {row.usMailCredId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-slate-700 dark:text-slate-200 tracking-wider">
                              {usMailRevealed ? usMailRevealed : '••••••••'}
                            </span>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => void handleToggleRevealSecret(usMailSecretKey, row.usMailCredId)}
                                disabled={revealingKey === usMailSecretKey}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-blue-100 text-blue-700 dark:bg-slate-800 dark:hover:bg-blue-950/70 dark:text-blue-300 text-[10px] font-semibold cursor-pointer disabled:opacity-60"
                                title={usMailRevealed ? 'Hide password' : 'Show encrypted password'}
                                aria-label={usMailRevealed ? 'Hide US Mail password' : 'Show US Mail password'}
                              >
                                {usMailRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                <span>
                                  {revealingKey === usMailSecretKey ? '...' : usMailRevealed ? 'Hide' : 'Show'}
                                </span>
                              </button>
                            )}
                            {usMailRevealed && (
                              <button
                                type="button"
                                onClick={() => void handleCopyText(usMailRevealed, `up-${row.account.id}`)}
                                className="p-1 rounded text-slate-400 hover:text-emerald-600 cursor-pointer"
                                title="Copy US Mail password"
                                aria-label="Copy US Mail password"
                              >
                                {copiedIdTag === `up-${row.account.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-slate-400 text-[11px]">Not set</span>
                            {canEdit && onQuickSetAccountPassword && (
                              <button
                                type="button"
                                onClick={() => {
                                  setQuickSetTarget({
                                    account: row.account,
                                    kind: 'US_MAIL',
                                    emailLabel:
                                      row.usMailEmail !== '—'
                                        ? row.usMailEmail
                                        : `${row.gmailEmail.split('@')[0]}@usmail.com`,
                                  });
                                  setQuickSetValue('');
                                }}
                                className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-emerald-100 text-emerald-700 dark:bg-slate-800 dark:text-emerald-300 text-[10px] font-semibold cursor-pointer"
                              >
                                Set
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap tabular-nums">
                        {row.ipAddress !== '—' ? (
                          <div className="flex flex-col">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  row.ipStatus === 'ACTIVE'
                                    ? `bg-emerald-500 text-emerald-500 ${isUsResident ? 'residency-pulse-dot' : ''}`
                                    : row.ipStatus === 'REVOKED' || row.ipStatus === 'BLOCKED'
                                    ? 'bg-red-500'
                                    : 'bg-slate-400'
                                }`}
                              />
                              <span>{row.ipAddress}</span>
                            </span>
                            {row.proxyReference && (
                              <span className="text-[10px] text-indigo-600 dark:text-indigo-400 pl-3.5">
                                Proxy #{row.proxyReference}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                            row.statusLabel === 'Active'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : row.statusLabel === 'Pending'
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              row.statusLabel === 'Active'
                                ? 'bg-emerald-500'
                                : row.statusLabel === 'Pending'
                                ? 'bg-amber-500'
                                : 'bg-rose-500'
                            }`}
                          />
                          <span>{row.statusLabel}</span>
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewAccount(row.account)}
                            className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:hover:bg-blue-900/70 dark:text-blue-400 cursor-pointer transition-colors"
                            title="View account details"
                            aria-label={`View ${row.megaLabel}`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(row.account)}
                            className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-blue-600 dark:bg-sky-950/60 dark:hover:bg-sky-900/70 dark:text-sky-400 cursor-pointer transition-colors"
                            title="Edit account"
                            aria-label={`Edit ${row.megaLabel}`}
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
                              setDeleteTarget(row.account);
                            }}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:hover:bg-rose-900/70 dark:text-rose-400 cursor-pointer transition-colors"
                            title="Delete account"
                            aria-label={`Delete ${row.megaLabel}`}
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

        {/* Pagination Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Showing {filteredRows.length === 0 ? 0 : pageStart + 1} to{' '}
            {Math.min(pageStart + PAGE_SIZE, filteredRows.length)} of {filteredRows.length} entries
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {(() => {
              const windowSize = Math.min(5, totalPages);
              const maxStart = Math.max(1, totalPages - windowSize + 1);
              const startPage = Math.max(1, Math.min(maxStart, safePage - Math.floor(windowSize / 2)));
              return Array.from({ length: windowSize }, (_, i) => {
                const p = startPage + i;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    className={`w-8 h-8 rounded-lg text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                      safePage === p
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {p}
                  </button>
                );
              });
            })()}
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Row 3: Quick Statistics & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Quick Statistics Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Quick Statistics
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-sky-50/90 dark:bg-sky-950/35 border border-sky-100 dark:border-sky-900/50 p-3.5 text-center space-y-1.5">
              <div className="w-8 h-8 mx-auto rounded-lg bg-white dark:bg-slate-900 flex items-center justify-center shadow-2xs">
                <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                  <path fill="#EA4335" d="M20 6v12h-3V9.5L12 13.5 7 9.5V18H4V6l8 6 8-6z" />
                  <path fill="#4285F4" d="M4 6v12h3V9.5L4 6z" />
                  <path fill="#34A853" d="M20 6v12h-3V9.5L20 6z" />
                </svg>
              </div>
              <p className="text-xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
                {summaryStats.totalGmail}
              </p>
              <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 leading-tight">
                Total Gmail Accounts
              </p>
            </div>

            <div className="rounded-xl bg-rose-50/90 dark:bg-rose-950/35 border border-rose-100 dark:border-rose-900/50 p-3.5 text-center space-y-1.5">
              <div className="w-8 h-8 mx-auto rounded-full bg-rose-600 text-white text-xs font-bold flex items-center justify-center shadow-2xs">
                M
              </div>
              <p className="text-xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
                {summaryStats.totalMega}
              </p>
              <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 leading-tight">
                Total Mega Accounts
              </p>
            </div>

            <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-100 dark:border-emerald-900/50 p-3.5 text-center space-y-1.5">
              <div className="w-8 h-8 mx-auto rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
                <Mail className="w-4 h-4" />
              </div>
              <p className="text-xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
                {summaryStats.totalUsMail}
              </p>
              <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 leading-tight">
                Total US Mail Accounts
              </p>
            </div>

            <div className="rounded-xl bg-purple-50/90 dark:bg-purple-950/35 border border-purple-100 dark:border-purple-900/50 p-3.5 text-center space-y-1.5">
              <div className="w-8 h-8 mx-auto rounded-lg bg-purple-600 text-white flex items-center justify-center shadow-2xs">
                <MapPin className="w-4 h-4" />
              </div>
              <p className="text-xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
                {summaryStats.totalIps}
              </p>
              <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 leading-tight">
                Total IP Addresses
              </p>
            </div>
          </div>
        </div>

        {/* Recent Activity Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Zap className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Recent Activity
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('logs')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentActivity.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Real activity events will appear here automatically as accounts, emails, and IP rules are managed.
            </div>
          ) : (
            <div className="space-y-3">
              {recentActivity.map((item) => (
                <div key={item.id} className="flex items-start gap-3 text-xs">
                  <span
                    className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                      item.tone === 'green'
                        ? 'bg-emerald-500'
                        : item.tone === 'purple'
                        ? 'bg-purple-500'
                        : item.tone === 'red'
                        ? 'bg-rose-500'
                        : 'bg-blue-500'
                    }`}
                  />
                  <span className="font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    {item.timeText}
                  </span>
                  <span className="text-slate-700 dark:text-slate-200 line-clamp-1">{item.summary}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Complete Account Modal */}
      <AnimatePresence>
        {formModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !savingForm) setFormModalOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl"
            >
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {editingAccount ? `Edit Account (${editingAccount.accountCode})` : 'Add Complete Account Record'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Passwords are encrypted at rest with AES-256-GCM and never exported in CSV files.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveForm} className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Account Code *</span>
                    <input
                      required
                      disabled={Boolean(editingAccount)}
                      value={formCode}
                      onChange={(e) => setFormCode(e.target.value)}
                      placeholder="MP-PROD-001"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">MegaPersonals Name / ID *</span>
                    <input
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Aria Vance Studio"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </label>

                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Account / MegaPersonals Password (AES-256-GCM Encrypted)
                    </span>
                    <div className="relative">
                      <input
                        type={showFormPasswords.mega ? 'text' : 'password'}
                        value={formMegaPassword}
                        onChange={(e) => setFormMegaPassword(e.target.value)}
                        placeholder={
                          editingAccount?.megaCredentialId
                            ? 'Leave blank to keep existing'
                            : 'Enter account password (shown via Show)'
                        }
                        className="w-full pl-3 pr-16 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowFormPasswords((prev) => ({ ...prev, mega: !prev.mega }))}
                        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-slate-700 dark:bg-slate-800 dark:hover:bg-blue-950/60 dark:text-slate-200 text-[10px] font-semibold cursor-pointer"
                      >
                        {showFormPasswords.mega ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{showFormPasswords.mega ? 'Hide' : 'Show'}</span>
                      </button>
                    </div>
                  </label>
                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Business / Account Reference (Optional)
                    </span>
                    <input
                      value={formBiz}
                      onChange={(e) => setFormBiz(e.target.value)}
                      placeholder="AUTH-NY-9001"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </label>

                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Gmail Email *</span>
                    <input
                      required
                      type="email"
                      value={formGmailEmail}
                      onChange={(e) => setFormGmailEmail(e.target.value)}
                      placeholder="account@gmail.com"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Gmail Password (AES-256-GCM Encrypted)
                    </span>
                    <div className="relative">
                      <input
                        type={showFormPasswords.gmail ? 'text' : 'password'}
                        value={formGmailPassword}
                        onChange={(e) => setFormGmailPassword(e.target.value)}
                        placeholder={
                          editingAccount?.gmailCredentialId
                            ? 'Leave blank to keep existing'
                            : 'Enter Gmail password (shown via Show)'
                        }
                        className="w-full pl-3 pr-16 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowFormPasswords((prev) => ({ ...prev, gmail: !prev.gmail }))}
                        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-slate-700 dark:bg-slate-800 dark:hover:bg-blue-950/60 dark:text-slate-200 text-[10px] font-semibold cursor-pointer"
                      >
                        {showFormPasswords.gmail ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{showFormPasswords.gmail ? 'Hide' : 'Show'}</span>
                      </button>
                    </div>
                  </label>

                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">US Mail Email</span>
                    <input
                      type="email"
                      value={formUsMailEmail}
                      onChange={(e) => setFormUsMailEmail(e.target.value)}
                      placeholder="account@usmail.com"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      US Mail Password (AES-256-GCM Encrypted)
                    </span>
                    <div className="relative">
                      <input
                        type={showFormPasswords.usMail ? 'text' : 'password'}
                        value={formUsMailPassword}
                        onChange={(e) => setFormUsMailPassword(e.target.value)}
                        placeholder={
                          editingAccount?.usMailCredentialId
                            ? 'Leave blank to keep existing'
                            : 'Enter US Mail password (shown via Show)'
                        }
                        className="w-full pl-3 pr-16 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowFormPasswords((prev) => ({ ...prev, usMail: !prev.usMail }))}
                        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-slate-700 dark:bg-slate-800 dark:hover:bg-blue-950/60 dark:text-slate-200 text-[10px] font-semibold cursor-pointer"
                      >
                        {showFormPasswords.usMail ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{showFormPasswords.usMail ? 'Hide' : 'Show'}</span>
                      </button>
                    </div>
                  </label>

                  <div className="grid grid-cols-3 gap-2 sm:col-span-1">
                    <label className="space-y-1 block col-span-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between gap-1">
                        <span>Unique Proxy IP *</span>
                        <button
                          type="button"
                          onClick={() => {
                            setFormIpAddress(nextUniqueProxyForForm.ipAddress);
                            setFormProxyRef(nextUniqueProxyForForm.proxyReference);
                          }}
                          className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Unique</span>
                        </button>
                      </span>
                      <input
                        value={formIpAddress}
                        onChange={(e) => setFormIpAddress(e.target.value)}
                        placeholder="198.51.100.41"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </label>
                    <label className="space-y-1 block col-span-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">Proxy Ref</span>
                      <input
                        value={formProxyRef}
                        onChange={(e) => setFormProxyRef(e.target.value)}
                        placeholder="5954"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                      />
                    </label>
                  </div>
                  {(() => {
                    if (!formIpAddress.trim()) return null;
                    const check = validateClientIpAddress(formIpAddress);
                    if (check.valid) return null;
                    return (
                      <div className="sm:col-span-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2">
                        <span>{check.error}</span>
                        {check.suggestedCorrection && (
                          <button
                            type="button"
                            onClick={() => setFormIpAddress(check.suggestedCorrection || '192.168.10.1')}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                          >
                            Use {check.suggestedCorrection}
                          </button>
                        )}
                      </div>
                    );
                  })()}
                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Status</span>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as AccountStatus)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="PENDING_VERIFICATION">PENDING VERIFICATION</option>
                      <option value="PENDING_APPROVAL">PENDING APPROVAL</option>
                      <option value="SUSPENDED">INACTIVE / SUSPENDED</option>
                      <option value="DISABLED">DISABLED</option>
                    </select>
                  </label>

                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">US State</span>
                    <select
                      value={formState}
                      onChange={(e) => {
                        const next = e.target.value;
                        setFormState(next);
                        const firstCity = getCitiesByState(next)[0];
                        if (firstCity) {
                          setFormCity(firstCity.name);
                          if (firstCity.zipCodes[0]) setFormZip(firstCity.zipCodes[0]);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {US_STATES.map((st) => (
                        <option key={st.code} value={st.code}>
                          {st.name} ({st.code})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">City</span>
                    <select
                      value={formCity}
                      onChange={(e) => {
                        setFormCity(e.target.value);
                        const match = availableCities.find((c) => c.name === e.target.value);
                        if (match?.zipCodes[0]) setFormZip(match.zipCodes[0]);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {formCity && !availableCities.some((c) => c.name === formCity) && (
                        <option value={formCity}>{formCity}</option>
                      )}
                      {availableCities.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">ZIP Code</span>
                    <input
                      required
                      value={formZip}
                      onChange={(e) => setFormZip(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Mobile Phone (Optional)</span>
                    <input
                      value={formMobile}
                      onChange={(e) => setFormMobile(e.target.value)}
                      placeholder="+1 (305) 555-0199"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </label>
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIpRestrict}
                    onChange={(e) => setFormIpRestrict(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-slate-700 dark:text-slate-300 font-medium">
                    Authorize assigned IP on application login allowlist
                  </span>
                </label>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={savingForm}
                    onClick={() => setFormModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingForm}
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm disabled:opacity-60 cursor-pointer"
                  >
                    {savingForm ? 'Encrypting & Saving...' : editingAccount ? 'Save Changes' : 'Create Account'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* View Account Summary Modal */}
      <AnimatePresence>
        {viewAccount && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setViewAccount(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 bg-table-navy text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-sky-300" />
                  <div>
                    <h3 className="font-display text-sm font-bold">{viewAccount.advertiserName}</h3>
                    <p className="text-[11px] font-mono text-blue-200">{viewAccount.accountCode}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewAccount(null)}
                  className="p-1 rounded text-blue-200 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Gmail Email</span>
                    <p className="font-semibold text-slate-900 dark:text-white">{viewAccount.gmailEmail || viewAccount.email}</p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">US Mail</span>
                    <p className="font-semibold text-slate-900 dark:text-white">{viewAccount.usMailEmail || 'Unlinked'}</p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Assigned IP</span>
                    <p className="font-mono font-semibold text-slate-900 dark:text-white">{viewAccount.assignedIpAddress || 'Unassigned'}</p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Location</span>
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {viewAccount.primaryCity}, {viewAccount.primaryState} {viewAccount.targetZip}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Account Password</span>
                    {viewAccount.megaCredentialId ? (
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {revealedSecrets[`mega-${viewAccount.id}`] || '••••••••'}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleRevealSecret(
                                `mega-${viewAccount.id}`,
                                viewAccount.megaCredentialId || ''
                              )
                            }
                            disabled={revealingKey === `mega-${viewAccount.id}`}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-blue-700 dark:bg-slate-800 dark:text-blue-300 text-[10px] font-semibold cursor-pointer"
                            title="Show or hide account password"
                          >
                            {revealedSecrets[`mega-${viewAccount.id}`] ? (
                              <EyeOff className="w-3 h-3" />
                            ) : (
                              <Eye className="w-3 h-3" />
                            )}
                            <span>{revealedSecrets[`mega-${viewAccount.id}`] ? 'Hide' : 'Show'}</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="font-mono text-slate-400">Not set</p>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Gmail Password</span>
                    {viewAccount.gmailCredentialId ? (
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {revealedSecrets[`gmail-${viewAccount.id}`] || '••••••••'}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleRevealSecret(
                                `gmail-${viewAccount.id}`,
                                viewAccount.gmailCredentialId || ''
                              )
                            }
                            disabled={revealingKey === `gmail-${viewAccount.id}`}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-blue-700 dark:bg-slate-800 dark:text-blue-300 text-[10px] font-semibold cursor-pointer"
                            title="Show or hide Gmail password"
                          >
                            {revealedSecrets[`gmail-${viewAccount.id}`] ? (
                              <EyeOff className="w-3 h-3" />
                            ) : (
                              <Eye className="w-3 h-3" />
                            )}
                            <span>{revealedSecrets[`gmail-${viewAccount.id}`] ? 'Hide' : 'Show'}</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="font-mono text-slate-400">Not set</p>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">US Mail Password</span>
                    {viewAccount.usMailCredentialId ? (
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {revealedSecrets[`usmail-${viewAccount.id}`] || '••••••••'}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleRevealSecret(
                                `usmail-${viewAccount.id}`,
                                viewAccount.usMailCredentialId || ''
                              )
                            }
                            disabled={revealingKey === `usmail-${viewAccount.id}`}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-blue-100 text-blue-700 dark:bg-slate-800 dark:text-blue-300 text-[10px] font-semibold cursor-pointer"
                            title="Show or hide US Mail password"
                          >
                            {revealedSecrets[`usmail-${viewAccount.id}`] ? (
                              <EyeOff className="w-3 h-3" />
                            ) : (
                              <Eye className="w-3 h-3" />
                            )}
                            <span>{revealedSecrets[`usmail-${viewAccount.id}`] ? 'Hide' : 'Show'}</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <p className="font-mono text-slate-400">Not set</p>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Phone</span>
                    <p className="font-semibold text-slate-900 dark:text-white">{viewAccount.mobileNumber || '—'}</p>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Environment</span>
                    <p className="font-mono font-semibold text-blue-600 dark:text-blue-400">{viewAccount.environment}</p>
                  </div>
                </div>

                {/* Generated Profile Token & Posted WOMEN SEEK MEN Ad ID */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                        Generated Profile Token
                      </span>
                      <p className="font-mono text-xs text-slate-900 dark:text-slate-100 truncate">
                        {ephemeralProfileTokens[viewAccount.id]
                          ? ephemeralProfileTokens[viewAccount.id]
                          : viewAccount.profileTokenPrefix
                          ? `${viewAccount.profileTokenPrefix}... (SHA-256 stored)`
                          : 'No token generated yet'}
                      </p>
                    </div>
                    {ephemeralProfileTokens[viewAccount.id] && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(ephemeralProfileTokens[viewAccount.id], `modal-tok-${viewAccount.id}`)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        {copiedIdTag === `modal-tok-${viewAccount.id}` ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedIdTag === `modal-tok-${viewAccount.id}` ? 'Copied' : 'Copy Token'}</span>
                      </button>
                    )}
                  </div>

                  {(() => {
                    const starterAd = starterAdByAccountId.get(viewAccount.id);
                    return (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                        <div className="min-w-0">
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                            Posted Ad ID ({starterAd?.category || 'WOMEN SEEK MEN'})
                          </span>
                          <p className="font-mono text-xs text-indigo-700 dark:text-indigo-300 truncate">
                            {starterAd ? `${starterAd.id} · ${starterAd.status}` : 'No WOMEN SEEK MEN ad posted yet'}
                          </p>
                        </div>
                        {starterAd ? (
                          <button
                            type="button"
                            onClick={() => void handleCopyText(starterAd.id, `modal-ad-${starterAd.id}`)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                          >
                            {copiedIdTag === `modal-ad-${starterAd.id}` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedIdTag === `modal-ad-${starterAd.id}` ? 'Copied' : 'Copy Ad ID'}</span>
                          </button>
                        ) : (
                          canEdit &&
                          onAutoPostStarterAd && (
                            <button
                              type="button"
                              disabled={postingStarterAdId}
                              onClick={async () => {
                                setPostingStarterAdId(true);
                                try {
                                  const newAdId = await onAutoPostStarterAd(viewAccount);
                                  onNotify(
                                    'WOMEN SEEK MEN Ad Posted',
                                    `Created Ad ID ${newAdId} for ${viewAccount.accountCode}.`,
                                    'success'
                                  );
                                } catch (err) {
                                  onNotify(
                                    'Ad Creation Failed',
                                    err instanceof Error ? err.message : 'Unable to create ad.',
                                    'error'
                                  );
                                } finally {
                                  setPostingStarterAdId(false);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-60"
                            >
                              {postingStarterAdId ? 'Posting...' : "+ Auto-Post 'WOMEN SEEK MEN'"}
                            </button>
                          )
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const id = viewAccount.id;
                      setViewAccount(null);
                      onInspectInMegaAccounts(id);
                    }}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                  >
                    Open Full Profile in Mega Accounts
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quick Set Encrypted Password Modal */}
      <AnimatePresence>
        {quickSetTarget && onQuickSetAccountPassword && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !savingQuickSet) setQuickSetTarget(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Set Encrypted{' '}
                    {quickSetTarget.kind === 'MEGA'
                      ? 'Account / MegaPersonals'
                      : quickSetTarget.kind === 'GMAIL'
                      ? 'Gmail'
                      : 'US Mail'}{' '}
                    Password
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {quickSetTarget.emailLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickSetTarget(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSavingQuickSet(true);
                  try {
                    await onQuickSetAccountPassword(
                      quickSetTarget.account,
                      quickSetTarget.kind,
                      quickSetValue
                    );
                    onNotify(
                      'Password Encrypted',
                      `Saved AES-256-GCM credential for ${quickSetTarget.emailLabel}.`,
                      'success'
                    );
                    setQuickSetTarget(null);
                    setQuickSetValue('');
                  } catch (err) {
                    onNotify(
                      'Save Failed',
                      err instanceof Error ? err.message : 'Unable to encrypt password.',
                      'error'
                    );
                  } finally {
                    setSavingQuickSet(false);
                  }
                }}
                className="p-5 space-y-4 text-xs"
              >
                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    New Password (Sealed with AES-256-GCM)
                  </span>
                  <input
                    required
                    minLength={4}
                    type="password"
                    autoFocus
                    value={quickSetValue}
                    onChange={(e) => setQuickSetValue(e.target.value)}
                    placeholder="Enter password to encrypt & store"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={savingQuickSet}
                    onClick={() => setQuickSetTarget(null)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingQuickSet}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    {savingQuickSet ? 'Encrypting...' : 'Encrypt & Save'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Direct Dashboard Import Accounts Modal */}
      <AnimatePresence>
        {importModalOpen && onImportDashboardAccounts && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !importingAccounts) setImportModalOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl"
            >
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FileSpreadsheet className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Import Accounts to Dashboard
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Upload CSV/TSV/TXT or paste email &amp; password sets. Every account gets a unique Proxy IP, Profile Token, and WOMEN SEEK MEN Ad ID.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={importingAccounts}
                  onClick={() => setImportModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Upload CSV / TSV / TXT File</span>
                    <input
                      type="file"
                      accept=".csv,.tsv,.txt,text/csv,text/plain"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          setImportRawText(typeof reader.result === 'string' ? reader.result : '');
                          setLastImportResult(null);
                        };
                        reader.readAsText(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setImportRawText(DASHBOARD_SAMPLE_CSV);
                      setLastImportResult(null);
                    }}
                    className="px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold cursor-pointer"
                  >
                    Load Sample Email &amp; Password Set CSV
                  </button>
                </div>

                <textarea
                  rows={5}
                  value={importRawText}
                  onChange={(e) => {
                    setImportRawText(e.target.value);
                    setLastImportResult(null);
                  }}
                  placeholder={
                    'Paste CSV rows or simple email,password lines, e.g.:\ngmailEmail,gmailPassword,usMailEmail,usMailPassword,advertiserName,assignedIpAddress,proxyReference\nuser1@gmail.com,Secret123!,user1@usmail.com,UsPass456!,Amber Studio,198.51.100.41,5954'
                  }
                  className="w-full px-3 py-2.5 font-mono text-[11px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />

                <div className="flex flex-wrap items-center gap-5">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={importAutoProxy}
                      onChange={(e) => setImportAutoProxy(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      Auto-assign unique Proxy IP &amp; Proxy # per email/account
                    </span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={importSealPasswords}
                      onChange={(e) => setImportSealPasswords(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      Encrypt Gmail &amp; US Mail password sets (AES-256-GCM)
                    </span>
                  </label>
                </div>

                {parsedImport.errors.length > 0 && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Import Validation Notes</span>
                    </div>
                    {parsedImport.errors.slice(0, 4).map((err, i) => (
                      <p key={i}>{err}</p>
                    ))}
                  </div>
                )}

                {parsedImport.validRows.length > 0 && (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                      <span>Ready to Import: {parsedImport.validRows.length} Account(s)</span>
                      <span className="text-[11px] font-normal text-slate-500">
                        Unique proxy per account enforced
                      </span>
                    </div>
                    <div className="overflow-x-auto max-h-48">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                            <th className="py-1.5 px-2.5">Gmail Email</th>
                            <th className="py-1.5 px-2.5">Gmail Pass</th>
                            <th className="py-1.5 px-2.5">US Mail</th>
                            <th className="py-1.5 px-2.5">US Mail Pass</th>
                            <th className="py-1.5 px-2.5">Mega Name</th>
                            <th className="py-1.5 px-2.5">Proxy / IP</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {parsedImport.validRows.slice(0, 8).map((r, i) => (
                            <tr key={`${r.gmailEmail}-${i}`}>
                              <td className="py-1.5 px-2.5 font-medium">{r.gmailEmail}</td>
                              <td className="py-1.5 px-2.5 font-mono">
                                {r.gmailPassword ? '•••••••• (AES)' : 'Not set'}
                              </td>
                              <td className="py-1.5 px-2.5">{r.usMailEmail}</td>
                              <td className="py-1.5 px-2.5 font-mono">
                                {r.usMailPassword ? '•••••••• (AES)' : 'Not set'}
                              </td>
                              <td className="py-1.5 px-2.5">{r.advertiserName}</td>
                              <td className="py-1.5 px-2.5 font-mono text-indigo-600 dark:text-indigo-400">
                                {r.assignedIpAddress || 'Auto-Unique'}
                                {r.proxyReference ? ` (#${r.proxyReference})` : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {lastImportResult && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 space-y-1">
                    <p className="font-semibold">
                      Imported {lastImportResult.importedCount} account(s) onto Dashboard
                      {lastImportResult.skipped.length > 0
                        ? ` (${lastImportResult.skipped.length} skipped)`
                        : '.'}
                    </p>
                    {lastImportResult.skipped.slice(0, 3).map((s, idx) => (
                      <p key={idx} className="text-[11px]">
                        Skipped {s.email}: {s.reason}
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={importingAccounts}
                    onClick={() => setImportModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={importingAccounts || parsedImport.validRows.length === 0}
                    onClick={async () => {
                      setImportingAccounts(true);
                      try {
                        const res = await onImportDashboardAccounts(parsedImport.validRows, {
                          autoAssignUniqueProxies: importAutoProxy,
                          sealProvidedPasswords: importSealPasswords,
                        });
                        setLastImportResult(res);
                        if (res.createdSummaries.length > 0) {
                          setCreatedSummary(res.createdSummaries[0]);
                        }
                        onNotify(
                          'Accounts Imported',
                          `Added ${res.importedCount} account(s) with unique proxies to Dashboard.`,
                          res.importedCount > 0 ? 'success' : 'warning'
                        );
                        if (res.importedCount > 0 && res.skipped.length === 0) {
                          setImportModalOpen(false);
                          setImportRawText('');
                        }
                      } catch (err) {
                        onNotify(
                          'Import Failed',
                          err instanceof Error ? err.message : 'Unable to import accounts.',
                          'error'
                        );
                      } finally {
                        setImportingAccounts(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {importingAccounts
                        ? 'Importing & Encrypting...'
                        : `Import ${parsedImport.validRows.length} Account(s)`}
                    </span>
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Account Record?"
        description={`Remove "${deleteTarget?.advertiserName || deleteTarget?.accountCode}" from MegaManager? This action is logged and cannot be undone.`}
        confirmLabel="Delete Account"
        destructive
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await onDeleteAccount(deleteTarget);
            setDeleteTarget(null);
            onNotify('Account Deleted', `Removed ${deleteTarget.accountCode}.`, 'info');
          } catch (err) {
            onNotify('Delete Failed', err instanceof Error ? err.message : 'Unable to delete account.', 'error');
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
