import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Cpu,
  Mail,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  FileText,
  ShieldCheck,
  Search,
  Trash2,
  X,
  Link2,
  ExternalLink,
  Clock,
  Users,
  Megaphone,
  Copy,
  Check,
  KeyRound,
  Upload,
  Sparkles,
} from 'lucide-react';
import { StatusLabel } from './StatusLabel.tsx';
import { apiFetch, isApiBackendConfigured } from '../lib/apiClient.ts';
import { ADMIN_ONLY_ERROR_MESSAGE } from '../lib/accessControl.ts';
import { parseCsvMatrix } from '../lib/csvUtils.ts';
import type {
  Advertisement,
  AdvertiserAccount,
  ApprovalRequest,
  AuthorizedIpRecord,
  AutomationExecution,
  AutomationWorkflow,
  AutomationWorkflowPlatform,
  AutomationWorkflowStatus,
  AutomationWorkflowTrigger,
  GmailAccountRecord,
  IntegrationCredential,
  NavSection,
} from '../types/megamanager.ts';

export interface WorkflowBackendExecutionResponse {
  status: AutomationWorkflowStatus;
  progressPercent: number;
  setupStage?: string;
  oauthConnected?: boolean;
  connectedEmail?: string;
  manualCompleted?: boolean;
  executionResult: string;
  lastError?: string;
  startedAt: string;
  completedAt?: string;
  lastActivityAt: string;
}

interface BulkQuotaStatus {
  limit: number;
  usedLast24h: number;
  remainingToday: number;
  windowHours: number;
  nextResetAt: string | null;
}

interface PreparedBulkResponse {
  ok: boolean;
  error?: string;
  quota: BulkQuotaStatus;
  accepted: Array<{
    accountCode: string;
    advertiserName: string;
    email: string;
    gmailProvider: string;
    primaryState: string;
    primaryCity: string;
    targetZip: string;
    mobileNumber?: string;
    ipAddress?: string;
    ipVersion?: 'IPv4' | 'IPv6';
    proxyReference?: string;
    profileToken: {
      plaintextTokenOnce: string;
      tokenPrefix: string;
      tokenHash: string;
      expiresAt: string;
      expirationType: 'NEVER_EXPIRES';
      neverExpires: true;
      validityDays: null;
      scopes: string[];
      rateLimitPerMin: number;
    };
    starterAdDraft: {
      title: string;
      category: 'WOMEN SEEK MEN';
      description: string;
      targetCity: string;
      targetState: string;
      targetZip: string;
      age: number;
    };
  }>;
  rejected: Array<{
    rowIndex: number;
    email: string;
    accountCode: string;
    reason: string;
  }>;
}

interface OnboardedRunRow {
  accountId: string;
  accountCode: string;
  advertiserName: string;
  email: string;
  tokenPrefix: string;
  plaintextTokenOnce: string;
  adId: string;
  adCategory: 'WOMEN SEEK MEN';
  ipAddress?: string;
}

interface AutomationDashboardViewProps {
  workflows: AutomationWorkflow[];
  executions: AutomationExecution[];
  accounts: AdvertiserAccount[];
  gmailAccounts: GmailAccountRecord[];
  advertisements?: Advertisement[];
  ephemeralProfileTokens?: Record<string, string>;
  googleAccessToken: string | null;
  userEmail: string;
  canEdit: boolean;
  onReconnectGoogle: () => Promise<string | null>;
  onCreateWorkflow: (
    payload: Omit<AutomationWorkflow, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<string>;
  onUpdateWorkflow: (id: string, updates: Partial<AutomationWorkflow>) => Promise<void>;
  onDeleteWorkflow: (id: string) => Promise<void>;
  onRecordExecution: (
    payload: Omit<AutomationExecution, 'id' | 'ownerId' | 'createdAt'>
  ) => Promise<string>;
  onCreateAccount?: (
    payload: Omit<AdvertiserAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<string>;
  onCreateGmailAccount?: (
    payload: Omit<GmailAccountRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<string>;
  onCreateAuthorizedIp?: (
    payload: Omit<AuthorizedIpRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<string>;
  onSaveProfileTokenCredential?: (
    payload: Omit<IntegrationCredential, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onRegisterEphemeralToken?: (accountId: string, plaintext: string) => void;
  onAutoPostAd?: (
    payload: Omit<Advertisement, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<string>;
  onSubmitApproval?: (
    payload: Omit<ApprovalRequest, 'id' | 'ownerId' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onNavigate?: (section: NavSection) => void;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function progressWidthClass(percent: number): string {
  if (percent >= 95) return 'w-full';
  if (percent >= 75) return 'w-3/4';
  if (percent >= 60) return 'w-2/3';
  if (percent >= 45) return 'w-1/2';
  if (percent >= 30) return 'w-1/3';
  if (percent >= 20) return 'w-1/4';
  if (percent >= 10) return 'w-1/6';
  return 'w-0';
}

function formatTs(val: unknown): string {
  if (!val) return '—';
  if (typeof val === 'string') {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
    return val;
  }
  return '—';
}

const SAMPLE_BULK_ONBOARDING_TEXT = [
  'accountCode,advertiserName,email,primaryState,primaryCity,targetZip,ipAddress,proxyReference',
  'MP-AUTO-101,Maya Luxe Studio,maya.luxe.ops@gmail.com,NY,New York City,10019,198.51.100.14,5954',
  'MP-AUTO-102,Elena Hart Studio,elena.hart.ops@gmail.com,FL,Miami,33131,198.51.100.15,5955',
  'MP-AUTO-103,Chloe Vance VIP,chloe.vance.ops@gmail.com,CA,Los Angeles,90028,203.0.113.24,5956',
].join('\n');

function parseBulkRowsFromText(rawText: string): Array<{
  accountCode: string;
  advertiserName: string;
  email: string;
  primaryState: string;
  primaryCity: string;
  targetZip: string;
  mobileNumber?: string;
  ipAddress?: string;
  proxyReference?: string;
}> {
  const { rows } = parseCsvMatrix(rawText);
  if (rows.length === 0) return [];
  const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const headerKeys = rows[0].map(norm);
  const looksLikeHeader = headerKeys.some((h) =>
    ['email', 'emailaddress', 'gmail', 'accountcode', 'advertisername', 'name'].includes(h)
  );
  const dataRows = looksLikeHeader ? rows.slice(1) : rows;

  const findIdx = (aliases: string[], fallback?: number): number => {
    if (!looksLikeHeader) return fallback ?? -1;
    const found = headerKeys.findIndex((h) => aliases.includes(h));
    return found >= 0 ? found : -1;
  };

  const idxCode = findIdx(['accountcode', 'accountid', 'code', 'id'], 0);
  const idxName = findIdx(['advertisername', 'name', 'fullname', 'profilename'], 1);
  const idxEmail = findIdx(['email', 'emailaddress', 'gmail', 'gmailaddress', 'contactemail'], 2);
  const idxState = findIdx(['primarystate', 'state', 'statecode'], 3);
  const idxCity = findIdx(['primarycity', 'city', 'market'], 4);
  const idxZip = findIdx(['targetzip', 'zip', 'zipcode', 'postalcode'], 5);
  const idxIp = findIdx(['ipaddress', 'ip', 'assignedip', 'assignedipaddress'], 6);
  const idxProxy = findIdx(['proxyreference', 'proxy', 'proxynumber', 'proxyref'], 7);
  const idxPhone = findIdx(['mobilenumber', 'phone', 'mobile'], -1);

  return dataRows
    .map((cols, i) => {
      let email = idxEmail >= 0 ? (cols[idxEmail] || '').trim() : '';
      if (!email) {
        email = cols.find((c) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.trim()))?.trim() || '';
      }
      const rawCode = (idxCode >= 0 ? cols[idxCode] : '') || `MP-AUTO-${String(i + 1).padStart(3, '0')}`;
      const accountCode = rawCode.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || `MP-AUTO-${i + 1}`;
      const rawName = (idxName >= 0 ? cols[idxName] : '') || email.split('@')[0]?.replace(/[._-]+/g, ' ') || accountCode;
      const advertiserName = rawName.trim().slice(0, 120) || accountCode;
      const primaryState = ((idxState >= 0 ? cols[idxState] : '') || 'NY').trim().slice(0, 2).toUpperCase();
      const primaryCity = ((idxCity >= 0 ? cols[idxCity] : '') || 'New York City').trim().slice(0, 80);
      const targetZip = ((idxZip >= 0 ? cols[idxZip] : '') || '10019').trim().slice(0, 10);
      const ipAddress = idxIp >= 0 ? (cols[idxIp] || '').trim() : '';
      const proxyReference = idxProxy >= 0 ? (cols[idxProxy] || '').trim() : '';
      const mobileNumber = idxPhone >= 0 ? (cols[idxPhone] || '').trim() : '';

      return {
        accountCode,
        advertiserName,
        email,
        primaryState,
        primaryCity,
        targetZip,
        ...(mobileNumber ? { mobileNumber } : {}),
        ...(ipAddress ? { ipAddress } : {}),
        ...(proxyReference ? { proxyReference } : {}),
      };
    })
    .filter((r) => Boolean(r.email));
}

export function AutomationDashboardView({
  workflows,
  executions,
  accounts,
  gmailAccounts,
  advertisements = [],
  ephemeralProfileTokens = {},
  googleAccessToken,
  userEmail,
  canEdit,
  onReconnectGoogle,
  onCreateWorkflow,
  onUpdateWorkflow,
  onDeleteWorkflow,
  onRecordExecution,
  onCreateAccount,
  onCreateGmailAccount,
  onCreateAuthorizedIp,
  onSaveProfileTokenCredential,
  onRegisterEphemeralToken,
  onAutoPostAd,
  onSubmitApproval,
  onNavigate,
  onNotify,
}: AutomationDashboardViewProps) {
  // Gmail Setup Form State
  const [selectedGmailId, setSelectedGmailId] = useState('');
  const [customGmailEmail, setCustomGmailEmail] = useState('');
  const [gmailWorkflowName, setGmailWorkflowName] = useState('Gmail OAuth Connection Setup');
  const [gmailTrigger, setGmailTrigger] = useState<AutomationWorkflowTrigger>('OAUTH_CALLBACK');
  const [busyGmail, setBusyGmail] = useState(false);

  // MegaPersonals Setup Form State
  const [selectedMegaId, setSelectedMegaId] = useState('');
  const [customMegaRef, setCustomMegaRef] = useState('');
  const [megaAssociatedGmail, setMegaAssociatedGmail] = useState('');
  const [megaWorkflowName, setMegaWorkflowName] = useState('MegaPersonals Authorized Setup');
  const [megaTrigger, setMegaTrigger] = useState<AutomationWorkflowTrigger>('MANUAL');
  const [busyMega, setBusyMega] = useState(false);

  // Bulk Authorized Onboarding (100/24h Quota) State
  const [quota, setQuota] = useState<BulkQuotaStatus>({
    limit: 100,
    usedLast24h: 0,
    remainingToday: 100,
    windowHours: 24,
    nextResetAt: null,
  });
  const [bulkText, setBulkText] = useState(SAMPLE_BULK_ONBOARDING_TEXT);
  const [bulkEnvironment, setBulkEnvironment] = useState<'production' | 'demo_sandbox'>('production');
  const [busyBulk, setBusyBulk] = useState(false);
  const [onboardedRuns, setOnboardedRuns] = useState<OnboardedRunRow[]>([]);
  const [bulkRejections, setBulkRejections] = useState<PreparedBulkResponse['rejected']>([]);

  // WOMEN SEEK MEN Ad Pipeline State
  const [dispatchApprovals, setDispatchApprovals] = useState(false);
  const [busyAdBatch, setBusyAdBatch] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Table filter & logs drawer
  const [search, setSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'ALL' | AutomationWorkflowPlatform>('ALL');
  const [busyWorkflowId, setBusyWorkflowId] = useState<string | null>(null);
  const [logsTargetWorkflow, setLogsTargetWorkflow] = useState<AutomationWorkflow | null>(null);

  const refreshQuota = useCallback(async () => {
    if (!isApiBackendConfigured()) return;
    try {
      const q = await apiFetch<BulkQuotaStatus>('/api/automation/quota');
      setQuota(q);
    } catch {
      // Ignore transient quota poll error
    }
  }, []);

  useEffect(() => {
    void refreshQuota();
  }, [refreshQuota]);

  const handleCopyTokenOrId = async (value: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(tag);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      onNotify('Copy Blocked', 'Copy the value manually from the row.', 'info');
    }
  };

  const womenSeekMenAds = useMemo(
    () => advertisements.filter((ad) => ad.category === 'WOMEN SEEK MEN'),
    [advertisements]
  );

  const accountsMissingWsmAd = useMemo(() => {
    const covered = new Set(womenSeekMenAds.map((ad) => ad.accountId));
    return accounts.filter((a) => !a.archived && !covered.has(a.id));
  }, [accounts, womenSeekMenAds]);

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const gmailById = useMemo(() => new Map(gmailAccounts.map((g) => [g.id, g])), [gmailAccounts]);

  // Overview KPI calculations from live Firestore collections
  const overviewStats = useMemo(() => {
    const totalWorkflows = workflows.length;
    const activeWorkflows = workflows.filter(
      (w) => w.status === 'RUNNING' || w.status === 'MANUAL_ACTION_REQUIRED'
    ).length;
    const pausedWorkflows = workflows.filter((w) => w.status === 'PAUSED').length;
    const completedExecutions = executions.filter((e) => e.status === 'COMPLETED').length;
    const failedExecutions = executions.filter((e) => e.status === 'FAILED').length;
    return {
      totalWorkflows,
      activeWorkflows,
      pausedWorkflows,
      completedExecutions,
      failedExecutions,
    };
  }, [workflows, executions]);

  const latestGmailWorkflow = useMemo(
    () => workflows.find((w) => w.platform === 'GMAIL') || null,
    [workflows]
  );
  const latestMegaWorkflow = useMemo(
    () => workflows.find((w) => w.platform === 'MEGAPERSONALS') || null,
    [workflows]
  );

  const filteredWorkflows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workflows.filter((wf) => {
      if (platformFilter !== 'ALL' && wf.platform !== platformFilter) return false;
      if (!q) return true;
      return (
        wf.workflowName.toLowerCase().includes(q) ||
        wf.accountRef.toLowerCase().includes(q) ||
        (wf.gmailEmail || '').toLowerCase().includes(q) ||
        wf.status.toLowerCase().includes(q) ||
        (wf.executionResult || '').toLowerCase().includes(q)
      );
    });
  }, [workflows, search, platformFilter]);

  const selectedWorkflowLogs = useMemo(() => {
    if (!logsTargetWorkflow) return [];
    return executions
      .filter((ex) => ex.workflowId === logsTargetWorkflow.id)
      .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));
  }, [executions, logsTargetWorkflow]);

  const executeBackendWorkflowAction = async (
    workflow: AutomationWorkflow,
    action: 'START' | 'PAUSE' | 'RESUME' | 'COMPLETE_MANUAL'
  ) => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setBusyWorkflowId(workflow.id);
    try {
      const linkedAccount = workflow.accountId ? accountById.get(workflow.accountId) : undefined;
      const res = await apiFetch<WorkflowBackendExecutionResponse>('/api/automation/workflows/execute', {
        method: 'POST',
        includeGoogleAccessToken: true,
        googleAccessToken,
        body: JSON.stringify({
          workflowId: workflow.id,
          workflowName: workflow.workflowName,
          platform: workflow.platform,
          action,
          accountRef: workflow.accountRef,
          gmailEmail: workflow.gmailEmail || linkedAccount?.gmailEmail || linkedAccount?.email || '',
          assignedIpAddress: linkedAccount?.assignedIpAddress || '',
          currentProgress: workflow.progressPercent,
          environment: workflow.environment,
        }),
      });

      await onUpdateWorkflow(workflow.id, {
        status: res.status,
        progressPercent: res.progressPercent,
        setupStage: res.setupStage,
        oauthConnected:
          typeof res.oauthConnected === 'boolean' ? res.oauthConnected : workflow.oauthConnected,
        manualCompleted:
          typeof res.manualCompleted === 'boolean' ? res.manualCompleted : workflow.manualCompleted,
        startedAt: workflow.startedAt || res.startedAt,
        completedAt: res.completedAt || (res.status === 'COMPLETED' ? res.lastActivityAt : ''),
        lastActivityAt: res.lastActivityAt,
        executionResult: res.executionResult,
        lastError: res.lastError || '',
      });

      await onRecordExecution({
        workflowId: workflow.id,
        workflowName: workflow.workflowName,
        accountRef: workflow.accountRef,
        platform: workflow.platform,
        trigger: workflow.trigger,
        status: res.status,
        summary: res.executionResult,
        errorMessage: res.lastError,
        actorEmail: userEmail,
        startedAt: res.startedAt,
        completedAt: res.completedAt,
        environment: workflow.environment,
      });

      onNotify(
        `${workflow.platform} Workflow ${res.status.replace(/_/g, ' ')}`,
        res.lastError || res.executionResult,
        res.status === 'FAILED' ? 'error' : res.status === 'COMPLETED' ? 'success' : 'info'
      );
    } catch (err) {
      onNotify('Execution Error', err instanceof Error ? err.message : 'Unable to execute workflow.', 'error');
    } finally {
      setBusyWorkflowId(null);
    }
  };

  const handleStartGmailWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    const selectedGmail = selectedGmailId ? gmailById.get(selectedGmailId) : null;
    const targetEmail = (selectedGmail?.email || customGmailEmail).trim();
    const wfName = gmailWorkflowName.trim() || 'Gmail OAuth Connection Setup';

    setBusyGmail(true);
    try {
      const res = await apiFetch<WorkflowBackendExecutionResponse>('/api/automation/workflows/execute', {
        method: 'POST',
        includeGoogleAccessToken: true,
        googleAccessToken,
        body: JSON.stringify({
          platform: 'GMAIL',
          action: 'START',
          accountRef: targetEmail || 'UNSPECIFIED',
          gmailEmail: targetEmail,
          environment: 'production',
        }),
      });

      const workflowId = await onCreateWorkflow({
        workflowName: wfName,
        accountRef: targetEmail || 'Unassigned Gmail',
        gmailAccountId: selectedGmail?.id,
        gmailEmail: targetEmail || undefined,
        platform: 'GMAIL',
        trigger: gmailTrigger,
        status: res.status,
        progressPercent: res.progressPercent,
        setupStage: res.setupStage,
        startedAt: res.startedAt,
        completedAt: res.completedAt,
        lastActivityAt: res.lastActivityAt,
        executionResult: res.executionResult,
        lastError: res.lastError,
        oauthConnected: res.oauthConnected,
        environment: 'production',
      });

      await onRecordExecution({
        workflowId,
        workflowName: wfName,
        accountRef: targetEmail || 'Unassigned Gmail',
        platform: 'GMAIL',
        trigger: gmailTrigger,
        status: res.status,
        summary: res.executionResult,
        errorMessage: res.lastError,
        actorEmail: userEmail,
        startedAt: res.startedAt,
        completedAt: res.completedAt,
        environment: 'production',
      });

      onNotify(
        `Gmail Workflow: ${res.status.replace(/_/g, ' ')}`,
        res.lastError || res.executionResult,
        res.status === 'FAILED' ? 'error' : res.status === 'COMPLETED' ? 'success' : 'info'
      );
    } catch (err) {
      onNotify('Workflow Failed', err instanceof Error ? err.message : 'Unable to start Gmail workflow.', 'error');
    } finally {
      setBusyGmail(false);
    }
  };

  const handleStartMegaWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    const selectedAcct = selectedMegaId ? accountById.get(selectedMegaId) : null;
    const accountRef = selectedAcct
      ? `${selectedAcct.advertiserName} (${selectedAcct.accountCode})`
      : customMegaRef.trim();
    const associatedGmail = (
      megaAssociatedGmail ||
      selectedAcct?.gmailEmail ||
      selectedAcct?.email ||
      ''
    ).trim();
    const wfName = megaWorkflowName.trim() || 'MegaPersonals Authorized Setup';

    setBusyMega(true);
    try {
      const res = await apiFetch<WorkflowBackendExecutionResponse>('/api/automation/workflows/execute', {
        method: 'POST',
        body: JSON.stringify({
          platform: 'MEGAPERSONALS',
          action: 'START',
          accountRef,
          gmailEmail: associatedGmail,
          assignedIpAddress: selectedAcct?.assignedIpAddress || '',
          environment: selectedAcct?.environment || 'production',
        }),
      });

      const workflowId = await onCreateWorkflow({
        workflowName: wfName,
        accountRef: accountRef || 'Unassigned Reference',
        accountId: selectedAcct?.id,
        gmailAccountId: selectedAcct?.gmailAccountId,
        gmailEmail: associatedGmail || undefined,
        platform: 'MEGAPERSONALS',
        trigger: megaTrigger,
        status: res.status,
        progressPercent: res.progressPercent,
        setupStage: res.setupStage,
        startedAt: res.startedAt,
        completedAt: res.completedAt,
        lastActivityAt: res.lastActivityAt,
        executionResult: res.executionResult,
        lastError: res.lastError,
        environment: selectedAcct?.environment || 'production',
      });

      await onRecordExecution({
        workflowId,
        workflowName: wfName,
        accountRef: accountRef || 'Unassigned Reference',
        platform: 'MEGAPERSONALS',
        trigger: megaTrigger,
        status: res.status,
        summary: res.executionResult,
        errorMessage: res.lastError,
        actorEmail: userEmail,
        startedAt: res.startedAt,
        completedAt: res.completedAt,
        environment: selectedAcct?.environment || 'production',
      });

      onNotify(
        `MegaPersonals Setup: ${res.status.replace(/_/g, ' ')}`,
        res.lastError || res.executionResult,
        res.status === 'FAILED' ? 'error' : 'info'
      );
    } catch (err) {
      onNotify(
        'Workflow Failed',
        err instanceof Error ? err.message : 'Unable to start MegaPersonals setup workflow.',
        'error'
      );
    } finally {
      setBusyMega(false);
    }
  };

  const handleRunBulkOnboarding = async () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    if (!onCreateAccount || !onAutoPostAd || !onSaveProfileTokenCredential) {
      onNotify('Configuration Error', 'Bulk onboarding persistence handlers are not connected.', 'error');
      return;
    }
    const parsedRows = parseBulkRowsFromText(bulkText);
    if (parsedRows.length === 0) {
      onNotify('No Valid Rows', 'Paste at least 1 row containing an email address.', 'warning');
      return;
    }
    if (parsedRows.length > 100) {
      onNotify('Daily Limit Exceeded', 'Maximum 100 accounts can be onboarded per 24-hour window.', 'error');
      return;
    }

    setBusyBulk(true);
    setBulkRejections([]);
    const startedAt = new Date().toISOString();
    try {
      const plan = await apiFetch<PreparedBulkResponse>('/api/automation/bulk-onboarding/plan', {
        method: 'POST',
        body: JSON.stringify({ rows: parsedRows }),
      });
      setQuota(plan.quota);
      setBulkRejections(plan.rejected || []);

      if (!plan.ok || plan.accepted.length === 0) {
        onNotify('Bulk Onboarding Blocked', plan.error || 'No valid rows accepted.', 'error');
        return;
      }

      const createdRows: OnboardedRunRow[] = [];
      for (const item of plan.accepted) {
        let gmailAccountId: string | undefined;
        if (onCreateGmailAccount) {
          gmailAccountId = await onCreateGmailAccount({
            email: item.email,
            provider: item.gmailProvider,
            status: 'ACTIVE',
            oauthConnected: Boolean(googleAccessToken),
            connectionHealth: googleAccessToken ? 'HEALTHY' : 'NEEDS_REAUTH',
          });
        }

        let assignedIpId: string | undefined;
        if (item.ipAddress && onCreateAuthorizedIp) {
          try {
            await apiFetch('/api/ip-auth/allowlist', {
              method: 'POST',
              body: JSON.stringify({
                ipAddress: item.ipAddress,
                proxyLabel: `${item.advertiserName} IP`,
                proxyReference: item.proxyReference,
                associatedAccountLabel: `${item.advertiserName} (${item.accountCode})`,
                associatedGmailEmail: item.email,
                status: 'ACTIVE',
                enforceLoginRestriction: true,
              }),
            });
            assignedIpId = await onCreateAuthorizedIp({
              ipAddress: item.ipAddress,
              ipVersion: item.ipVersion || 'IPv4',
              proxyLabel: `${item.advertiserName} IP`,
              proxyReference: item.proxyReference,
              associatedAccountLabel: `${item.advertiserName} (${item.accountCode})`,
              associatedGmailEmail: item.email,
              connectionStatus: 'ONLINE',
              status: 'ACTIVE',
              enforceLoginRestriction: true,
              lastConnectionStatus: 'NEVER',
            });
          } catch {
            // Continue onboarding even if duplicate IP is already registered
          }
        }

        const accountId = await onCreateAccount({
          accountCode: item.accountCode,
          advertiserName: item.advertiserName,
          businessIdentifier: `BIZ-${item.primaryState}-${item.accountCode.slice(-3)}`,
          email: item.email,
          status: 'ACTIVE',
          verificationStatus: 'PENDING_CONFIRMATION',
          availabilityStatus: 'AVAILABLE',
          primaryState: item.primaryState,
          primaryCity: item.primaryCity,
          targetZip: item.targetZip,
          mobileNumber: item.mobileNumber,
          environment: bulkEnvironment,
          profileTokenPrefix: item.profileToken.tokenPrefix,
          gmailAccountId,
          gmailProvider: item.gmailProvider,
          gmailEmail: item.email,
          assignedIpId,
          assignedIpAddress: item.ipAddress,
          proxyReference: item.proxyReference,
          ipRestrictionEnabled: Boolean(item.ipAddress),
          notes: 'Onboarded via Bulk Authorized Onboarding Pipeline (100/24h quota).',
        });

        onRegisterEphemeralToken?.(accountId, item.profileToken.plaintextTokenOnce);

        await onSaveProfileTokenCredential({
          label: `Profile Token · ${item.accountCode}`,
          tokenKind: 'INTERNAL_APP_TOKEN',
          provider: 'MEGAMANAGER_INTERNAL',
          tokenPrefix: item.profileToken.tokenPrefix,
          tokenHash: item.profileToken.tokenHash,
          status: 'ACTIVE',
          health: 'HEALTHY',
          scopes: item.profileToken.scopes,
          expiresAt: item.profileToken.expiresAt,
          expirationType: 'NEVER_EXPIRES',
          neverExpires: true,
          validityDays: null,
          rateLimitPerMin: item.profileToken.rateLimitPerMin,
        });

        const adId = await onAutoPostAd({
          title: item.starterAdDraft.title,
          category: 'WOMEN SEEK MEN',
          description: item.starterAdDraft.description,
          accountId,
          accountCode: item.accountCode,
          targetState: item.starterAdDraft.targetState,
          targetCity: item.starterAdDraft.targetCity,
          targetZip: item.starterAdDraft.targetZip,
          imageUrls: [],
          status: 'MANUAL_PUBLISH_REQUIRED',
          publishMode: 'MANUAL_HANDOFF',
          confirmationRef: '',
          environment: bulkEnvironment,
        });

        createdRows.push({
          accountId,
          accountCode: item.accountCode,
          advertiserName: item.advertiserName,
          email: item.email,
          tokenPrefix: item.profileToken.tokenPrefix,
          plaintextTokenOnce: item.profileToken.plaintextTokenOnce,
          adId,
          adCategory: 'WOMEN SEEK MEN',
          ipAddress: item.ipAddress,
        });
      }

      setOnboardedRuns((prev) => [...createdRows, ...prev].slice(0, 100));

      const completedAt = new Date().toISOString();
      const summary = `Onboarded ${createdRows.length} authorized account(s), minted NEVER_EXPIRES SHA-256 profile tokens, and auto-posted ${createdRows.length} WOMEN SEEK MEN ad(s) (${plan.quota.remainingToday}/100 quota left in 24h).`;
      const wfId = await onCreateWorkflow({
        workflowName: 'Bulk Authorized Account & Token Pipeline',
        accountRef: `${createdRows.length} Accounts (${createdRows[0]?.accountCode || 'BATCH'})`,
        gmailEmail: createdRows[0]?.email,
        platform: 'GMAIL',
        trigger: 'MANUAL',
        status: 'COMPLETED',
        progressPercent: 100,
        setupStage: 'Bulk Onboarding & Starter Ads Saved',
        startedAt,
        completedAt,
        lastActivityAt: completedAt,
        executionResult: summary,
        oauthConnected: Boolean(googleAccessToken),
        environment: bulkEnvironment,
      });
      await onRecordExecution({
        workflowId: wfId,
        workflowName: 'Bulk Authorized Account & Token Pipeline',
        accountRef: `${createdRows.length} Accounts`,
        platform: 'GMAIL',
        trigger: 'MANUAL',
        status: 'COMPLETED',
        summary,
        actorEmail: userEmail,
        startedAt,
        completedAt,
        environment: bulkEnvironment,
      });

      onNotify('Bulk Onboarding Complete', summary, 'success');
    } catch (err) {
      onNotify(
        'Bulk Onboarding Failed',
        err instanceof Error ? err.message : 'Unable to execute bulk onboarding batch.',
        'error'
      );
    } finally {
      setBusyBulk(false);
    }
  };

  const handleRunWomenSeekMenBatch = async () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    if (!onAutoPostAd) {
      onNotify('Unavailable', 'Advertisement creation handler is not wired.', 'error');
      return;
    }
    const targetAccounts = accountsMissingWsmAd.slice(0, 100);
    if (targetAccounts.length === 0) {
      onNotify(
        'All Accounts Covered',
        'Every active account already has a WOMEN SEEK MEN advertisement.',
        'info'
      );
      return;
    }

    setBusyAdBatch(true);
    const startedAt = new Date().toISOString();
    try {
      const prep = await apiFetch<{
        prepared: Array<{
          accountId: string;
          accountCode: string;
          title: string;
          category: 'WOMEN SEEK MEN';
          description: string;
          targetCity: string;
          targetState: string;
          targetZip: string;
          age: number;
        }>;
        rejected: Array<{ accountCode: string; reason: string }>;
      }>('/api/automation/ads/prepare-batch', {
        method: 'POST',
        body: JSON.stringify({
          items: targetAccounts.map((a) => ({
            accountId: a.id,
            accountCode: a.accountCode,
            advertiserName: a.advertiserName,
            targetCity: a.primaryCity,
            targetState: a.primaryState,
            targetZip: a.targetZip,
            age: a.age || 24,
          })),
        }),
      });

      let postedCount = 0;
      const acctEnvById = new Map(targetAccounts.map((a) => [a.id, a.environment]));
      for (const item of prep.prepared) {
        const env = acctEnvById.get(item.accountId) || 'production';
        const adId = await onAutoPostAd({
          title: item.title,
          category: 'WOMEN SEEK MEN',
          description: item.description,
          accountId: item.accountId,
          accountCode: item.accountCode,
          targetState: item.targetState,
          targetCity: item.targetCity,
          targetZip: item.targetZip,
          imageUrls: [],
          status: dispatchApprovals ? 'PENDING_APPROVAL' : 'MANUAL_PUBLISH_REQUIRED',
          publishMode: 'MANUAL_HANDOFF',
          confirmationRef: '',
          environment: env,
        });
        postedCount += 1;

        if (dispatchApprovals && onSubmitApproval) {
          await onSubmitApproval({
            requestType: 'PUBLISH_AD',
            targetId: adId,
            targetTitle: item.title,
            accountCode: item.accountCode,
            requestedByEmail: userEmail,
            environment: env,
          });
        }
      }

      const completedAt = new Date().toISOString();
      const summary = `Auto-posted ${postedCount} WOMEN SEEK MEN advertisement(s)${
        prep.rejected.length > 0 ? ` (${prep.rejected.length} rejected by compliance guard)` : ''
      }. Ready for authorized publishing on MegaPersonals.`;
      const wfId = await onCreateWorkflow({
        workflowName: 'WOMEN SEEK MEN Automated Ad Batch',
        accountRef: `${postedCount} Advertiser Account(s)`,
        platform: 'MEGAPERSONALS',
        trigger: 'MANUAL',
        status: 'MANUAL_ACTION_REQUIRED',
        progressPercent: 85,
        setupStage: 'Ad IDs Generated · Portal Publish Ready',
        startedAt,
        lastActivityAt: completedAt,
        executionResult: summary,
        environment: 'production',
      });
      await onRecordExecution({
        workflowId: wfId,
        workflowName: 'WOMEN SEEK MEN Automated Ad Batch',
        accountRef: `${postedCount} Account(s)`,
        platform: 'MEGAPERSONALS',
        trigger: 'MANUAL',
        status: 'MANUAL_ACTION_REQUIRED',
        summary,
        actorEmail: userEmail,
        startedAt,
        environment: 'production',
      });

      onNotify('WOMEN SEEK MEN Ads Posted', summary, 'success');
    } catch (err) {
      onNotify(
        'Ad Batch Failed',
        err instanceof Error ? err.message : 'Unable to auto-post WOMEN SEEK MEN ads.',
        'error'
      );
    } finally {
      setBusyAdBatch(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Automation Overview KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-card-gmail text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
          <div>
            <p className="text-2xl font-bold font-display tabular-nums">{overviewStats.totalWorkflows}</p>
            <p className="text-xs font-semibold text-white/95 mt-0.5">Total Workflows</p>
          </div>
          <Cpu className="w-7 h-7 text-white/80" />
        </div>
        <div className="bg-card-ip text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
          <div>
            <p className="text-2xl font-bold font-display tabular-nums">{overviewStats.activeWorkflows}</p>
            <p className="text-xs font-semibold text-white/95 mt-0.5">Active Workflows</p>
          </div>
          <Play className="w-7 h-7 text-white/80" />
        </div>
        <div className="bg-gradient-to-br from-amber-500 to-orange-600 text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
          <div>
            <p className="text-2xl font-bold font-display tabular-nums">{overviewStats.pausedWorkflows}</p>
            <p className="text-xs font-semibold text-white/95 mt-0.5">Paused Workflows</p>
          </div>
          <Pause className="w-7 h-7 text-white/80" />
        </div>
        <div className="bg-card-usmail text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
          <div>
            <p className="text-2xl font-bold font-display tabular-nums">{overviewStats.completedExecutions}</p>
            <p className="text-xs font-semibold text-white/95 mt-0.5">Completed Executions</p>
          </div>
          <CheckCircle2 className="w-7 h-7 text-white/80" />
        </div>
        <div className="bg-card-mega text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
          <div>
            <p className="text-2xl font-bold font-display tabular-nums">{overviewStats.failedExecutions}</p>
            <p className="text-xs font-semibold text-white/95 mt-0.5">Failed Executions</p>
          </div>
          <AlertTriangle className="w-7 h-7 text-white/80" />
        </div>
      </div>

      {/* Authorized Compliance Notice */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-2.5 text-slate-600 dark:text-slate-300">
          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <span>
            <strong>Authorized Automation Policy:</strong> Workflows record real backend API responses (Google OAuth
            profile checks and compliant preflight validations). No fake accounts, proxy verification evasion, or
            simulated successes are permitted.
          </span>
        </div>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('automation')}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Open Task Queue &rarr;
          </button>
        )}
      </div>

      {/* Dual Setup Workflow Interfaces: Gmail Account Setup & MegaPersonals Account Setup */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Panel 1: Gmail Account Setup */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Gmail Account Setup
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Authorized OAuth connection check, inbox profile validation &amp; manual fallback
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                googleAccessToken
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              {googleAccessToken ? 'OAuth Session Connected' : 'OAuth Authorization Needed'}
            </span>
          </div>

          <form onSubmit={handleStartGmailWorkflow} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Select Gmail Record</span>
                <select
                  value={selectedGmailId}
                  onChange={(e) => {
                    setSelectedGmailId(e.target.value);
                    const g = gmailById.get(e.target.value);
                    if (g) setCustomGmailEmail(g.email);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Custom / Manual Gmail Email</option>
                  {gmailAccounts.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.email} ({g.status})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Associated Gmail Email *</span>
                <input
                  type="email"
                  required
                  value={customGmailEmail}
                  onChange={(e) => setCustomGmailEmail(e.target.value)}
                  placeholder="operator@gmail.com"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Workflow Name</span>
                <input
                  required
                  value={gmailWorkflowName}
                  onChange={(e) => setGmailWorkflowName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Trigger Mode</span>
                <select
                  value={gmailTrigger}
                  onChange={(e) => setGmailTrigger(e.target.value as AutomationWorkflowTrigger)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="OAUTH_CALLBACK">OAUTH_CALLBACK</option>
                  <option value="MANUAL">MANUAL</option>
                  <option value="SCHEDULED">SCHEDULED</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {canEdit && (
                <button
                  type="submit"
                  disabled={busyGmail}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{busyGmail ? 'Running Check...' : 'Start Connection Workflow'}</span>
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => void onReconnectGoogle().catch(() => {})}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-700 dark:text-blue-300 font-semibold cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{googleAccessToken ? 'Refresh Google OAuth' : 'Authorize Google OAuth'}</span>
                </button>
              )}

              {canEdit && latestGmailWorkflow && latestGmailWorkflow.status !== 'COMPLETED' && (
                <button
                  type="button"
                  disabled={busyWorkflowId === latestGmailWorkflow.id}
                  onClick={() => void executeBackendWorkflowAction(latestGmailWorkflow, 'COMPLETE_MANUAL')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Complete Manually</span>
                </button>
              )}
            </div>
          </form>

          {latestGmailWorkflow && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Latest Gmail Workflow: {latestGmailWorkflow.gmailEmail || latestGmailWorkflow.accountRef}
                </span>
                <StatusLabel status={latestGmailWorkflow.status} />
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    latestGmailWorkflow.status === 'FAILED'
                      ? 'bg-rose-500'
                      : latestGmailWorkflow.status === 'COMPLETED'
                      ? 'bg-emerald-500'
                      : 'bg-blue-600'
                  } ${progressWidthClass(latestGmailWorkflow.progressPercent)}`}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>{latestGmailWorkflow.setupStage || 'Ready'}</span>
                <span className="font-mono tabular-nums">{latestGmailWorkflow.progressPercent}%</span>
              </div>
              {latestGmailWorkflow.lastError && (
                <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px]">
                  {latestGmailWorkflow.lastError}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Panel 2: MegaPersonals Account Setup */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center font-display font-bold text-lg">
                M
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  MegaPersonals Account Setup
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Authorized account verification preflight, Gmail link check &amp; official portal handoff
                </p>
              </div>
            </div>
            <a
              href="https://megapersonals.eu"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <span>Official Portal</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <form onSubmit={handleStartMegaWorkflow} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">MegaPersonals Account</span>
                <select
                  value={selectedMegaId}
                  onChange={(e) => {
                    setSelectedMegaId(e.target.value);
                    const acct = accountById.get(e.target.value);
                    if (acct) {
                      setCustomMegaRef(`${acct.advertiserName} (${acct.accountCode})`);
                      setMegaAssociatedGmail(acct.gmailEmail || acct.email || '');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Custom Account Reference</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.advertiserName} ({a.accountCode})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Account Reference *</span>
                <input
                  required
                  value={customMegaRef}
                  onChange={(e) => setCustomMegaRef(e.target.value)}
                  placeholder="Aria Vance (MP-PROD-001)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Associated Gmail *</span>
                <input
                  required
                  type="email"
                  value={megaAssociatedGmail}
                  onChange={(e) => setMegaAssociatedGmail(e.target.value)}
                  placeholder="linked@gmail.com"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Workflow Name</span>
                <input
                  required
                  value={megaWorkflowName}
                  onChange={(e) => setMegaWorkflowName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Trigger</span>
                <select
                  value={megaTrigger}
                  onChange={(e) => setMegaTrigger(e.target.value as AutomationWorkflowTrigger)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="MANUAL">MANUAL</option>
                  <option value="SCHEDULED">SCHEDULED</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {canEdit && (
                <button
                  type="submit"
                  disabled={busyMega}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{busyMega ? 'Validating...' : 'Start MegaPersonals Setup'}</span>
                </button>
              )}

              {canEdit && latestMegaWorkflow && latestMegaWorkflow.status !== 'COMPLETED' && (
                <button
                  type="button"
                  disabled={busyWorkflowId === latestMegaWorkflow.id}
                  onClick={() => void executeBackendWorkflowAction(latestMegaWorkflow, 'COMPLETE_MANUAL')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Complete Manually</span>
                </button>
              )}
            </div>
          </form>

          {latestMegaWorkflow && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-800 dark:text-slate-100 block">
                    {latestMegaWorkflow.accountRef}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Gmail: {latestMegaWorkflow.gmailEmail || 'Unlinked'} · Last activity:{' '}
                    {formatTs(latestMegaWorkflow.lastActivityAt)}
                  </span>
                </div>
                <StatusLabel status={latestMegaWorkflow.status} />
              </div>
              <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    latestMegaWorkflow.status === 'FAILED'
                      ? 'bg-rose-500'
                      : latestMegaWorkflow.status === 'COMPLETED'
                      ? 'bg-emerald-500'
                      : 'bg-rose-600'
                  } ${progressWidthClass(latestMegaWorkflow.progressPercent)}`}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>{latestMegaWorkflow.setupStage || 'Ready'}</span>
                <span className="font-mono tabular-nums">{latestMegaWorkflow.progressPercent}%</span>
              </div>
              {latestMegaWorkflow.lastError && (
                <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px]">
                  {latestMegaWorkflow.lastError}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bulk Authorized Onboarding (100/24h Quota) + Automated WOMEN SEEK MEN Ad Pipeline */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Bulk Authorized Onboarding */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Bulk Authorized Onboarding (100 / 24h)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Onboard up to 100 authorized Gmail/Mega profiles per 24h, mint profile tokens, &amp; auto-post Ad IDs
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-mono font-semibold tabular-nums">
              {quota.usedLast24h} / {quota.limit} used ({quota.remainingToday} left)
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full bg-emerald-500 transition-all duration-300 ${progressWidthClass(
                  Math.round((quota.usedLast24h / Math.max(1, quota.limit)) * 100)
                )}`}
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Stages pre-authorized profiles, generates a <span className="font-mono">NEVER_EXPIRES</span> SHA-256 token inside
              every profile, and creates each starter <strong className="text-slate-700 dark:text-slate-200">WOMEN SEEK MEN</strong>{' '}
              Ad ID. Consumer Gmail signups and CAPTCHA evasion remain blocked.
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                CSV / Spreadsheet Batch Input
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={bulkEnvironment}
                  onChange={(e) => setBulkEnvironment(e.target.value as 'production' | 'demo_sandbox')}
                  aria-label="Target environment for bulk onboarding"
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-semibold"
                >
                  <option value="production">Production</option>
                  <option value="demo_sandbox">Demo Sandbox</option>
                </select>
                <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-[11px] cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>Load File</span>
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      void file.text().then((txt) => setBulkText(txt));
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setBulkText(SAMPLE_BULK_ONBOARDING_TEXT)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold text-[11px] cursor-pointer"
                >
                  Reset Sample
                </button>
              </div>
            </div>

            <textarea
              rows={5}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder="accountCode,advertiserName,email,primaryState,primaryCity,targetZip,ipAddress,proxyReference"
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-slate-100"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Detected {parseBulkRowsFromText(bulkText).length} row(s) with email
              </span>
              {canEdit && (
                <button
                  type="button"
                  disabled={busyBulk || quota.remainingToday === 0}
                  onClick={() => void handleRunBulkOnboarding()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{busyBulk ? 'Onboarding Batch...' : 'Run Bulk Onboarding + Tokens + Ads'}</span>
                </button>
              )}
            </div>
          </div>

          {bulkRejections.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-100 space-y-1">
              <p className="font-semibold">
                {bulkRejections.length} row(s) rejected by IP/compliance validation:
              </p>
              {bulkRejections.slice(0, 4).map((r) => (
                <p key={`${r.rowIndex}-${r.accountCode}`} className="font-mono">
                  Row {r.rowIndex} ({r.email || r.accountCode}): {r.reason}
                </p>
              ))}
            </div>
          )}

          {onboardedRuns.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                  Recently Created Profiles, Tokens &amp; WOMEN SEEK MEN Ad IDs ({onboardedRuns.length})
                </span>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-[11px]">
                {onboardedRuns.map((row) => (
                  <div key={row.accountId} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {row.accountCode} · {row.email}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1 font-mono">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200">
                          <KeyRound className="w-3 h-3" />
                          {row.tokenPrefix}…
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyTokenOrId(row.plaintextTokenOnce, `bulk-tok-${row.accountId}`)}
                          className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                        >
                          {copiedKey === `bulk-tok-${row.accountId}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === `bulk-tok-${row.accountId}` ? 'Copied Token' : 'Copy Token'}</span>
                        </button>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200">
                          Ad ID: {row.adId}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyTokenOrId(row.adId, `bulk-ad-${row.adId}`)}
                          className="inline-flex items-center gap-0.5 text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                        >
                          {copiedKey === `bulk-ad-${row.adId}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === `bulk-ad-${row.adId}` ? 'Copied Ad ID' : 'Copy Ad ID'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Automated WOMEN SEEK MEN Ad Pipeline */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Megaphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  WOMEN SEEK MEN Ad Automation Pipeline
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Auto-post compliant &ldquo;Women seek men&rdquo; ads across Mega accounts &amp; track generated Ad IDs
                </p>
              </div>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('advertisements')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Manage All Ads &rarr;
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 text-center text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800">
              <p className="text-lg font-bold font-display tabular-nums text-slate-900 dark:text-white">
                {womenSeekMenAds.length}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">WOMEN SEEK MEN Ads</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800">
              <p className="text-lg font-bold font-display tabular-nums text-amber-600 dark:text-amber-400">
                {accountsMissingWsmAd.length}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Accounts Need Ad</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800">
              <p className="text-lg font-bold font-display tabular-nums text-emerald-600 dark:text-emerald-400">
                {womenSeekMenAds.filter((a) => a.status === 'PUBLISHED_CONFIRMED').length}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Confirmed Live</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={dispatchApprovals}
                onChange={(e) => setDispatchApprovals(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Queue admin approval checkpoint per ad</span>
            </label>

            {canEdit && (
              <button
                type="button"
                disabled={busyAdBatch || accountsMissingWsmAd.length === 0}
                onClick={() => void handleRunWomenSeekMenBatch()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>
                  {busyAdBatch
                    ? 'Posting Batch...'
                    : `Auto-Post 'WOMEN SEEK MEN' (${accountsMissingWsmAd.length})`}
                </span>
              </button>
            )}
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px]">
              <span className="font-bold text-slate-800 dark:text-slate-100">
                Posted WOMEN SEEK MEN Ads &amp; Profile Tokens
              </span>
              <span className="text-slate-500 dark:text-slate-400">Category: WOMEN SEEK MEN</span>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-[11px]">
              {womenSeekMenAds.length === 0 ? (
                <div className="py-8 text-center text-slate-500 dark:text-slate-400">
                  No WOMEN SEEK MEN advertisements posted yet. Run the batch above or create an account.
                </div>
              ) : (
                womenSeekMenAds.slice(0, 20).map((ad) => {
                  const acct = accountById.get(ad.accountId);
                  const liveToken = ephemeralProfileTokens[ad.accountId];
                  return (
                    <div key={ad.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                          {ad.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1 font-mono text-[10px]">
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
                            Ad ID: {ad.id}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyTokenOrId(ad.id, `wsm-ad-${ad.id}`)}
                            className="inline-flex items-center gap-0.5 text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            {copiedKey === `wsm-ad-${ad.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === `wsm-ad-${ad.id}` ? 'Copied' : 'Copy ID'}</span>
                          </button>
                          {(liveToken || acct?.profileTokenPrefix) && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200">
                              Tok: {liveToken ? `${liveToken.slice(0, 14)}…` : `${acct?.profileTokenPrefix}…`}
                            </span>
                          )}
                          <span className="text-slate-500 dark:text-slate-400">
                            {ad.accountCode} · {ad.targetCity}, {ad.targetState}
                          </span>
                        </div>
                      </div>
                      <StatusLabel status={ad.status} />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Automation Workflow Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Automation Workflow Table ({filteredWorkflows.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live backend execution history, status transitions, and operator checkpoints.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search workflow, account ref, result..."
                className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-56"
              />
            </div>
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value as 'ALL' | AutomationWorkflowPlatform)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              aria-label="Filter workflow platform"
            >
              <option value="ALL">All Platforms</option>
              <option value="GMAIL">GMAIL</option>
              <option value="MEGAPERSONALS">MEGAPERSONALS</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto px-4 pt-3 pb-4">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-table-navy text-white font-semibold">
                <th className="py-3 px-3 rounded-tl-xl">Workflow Name</th>
                <th className="py-3 px-3">Account Reference</th>
                <th className="py-3 px-3">Platform</th>
                <th className="py-3 px-3">Trigger</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Started At</th>
                <th className="py-3 px-3">Completed At</th>
                <th className="py-3 px-3">Execution Result</th>
                <th className="py-3 px-3 rounded-tr-xl text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredWorkflows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No automation workflows created yet. Start a Gmail or MegaPersonals setup workflow above.
                  </td>
                </tr>
              ) : (
                filteredWorkflows.map((wf) => {
                  const isBusy = busyWorkflowId === wf.id;
                  return (
                    <tr key={wf.id} className="hover:bg-blue-50/35 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        <div>
                          <span>{wf.workflowName}</span>
                          <span className="block text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            {wf.progressPercent}% · {wf.setupStage || wf.status}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        <div>
                          <span>{wf.accountRef}</span>
                          {wf.gmailEmail && wf.gmailEmail !== wf.accountRef && (
                            <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                              {wf.gmailEmail}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] ${
                            wf.platform === 'GMAIL'
                              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          }`}
                        >
                          {wf.platform}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {wf.trigger}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusLabel status={wf.status} />
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {formatTs(wf.startedAt)}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {formatTs(wf.completedAt)}
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-300 max-w-xs">
                        <p className="line-clamp-2" title={wf.lastError || wf.executionResult || ''}>
                          {wf.lastError || wf.executionResult || '—'}
                        </p>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {canEdit && (wf.status === 'IDLE' || wf.status === 'FAILED' || wf.status === 'MANUAL_ACTION_REQUIRED') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void executeBackendWorkflowAction(wf, 'START')}
                              className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400 cursor-pointer disabled:opacity-50"
                              title="Start workflow"
                              aria-label={`Start ${wf.workflowName}`}
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canEdit && (wf.status === 'RUNNING' || wf.status === 'MANUAL_ACTION_REQUIRED') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void executeBackendWorkflowAction(wf, 'PAUSE')}
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400 cursor-pointer disabled:opacity-50"
                              title="Pause workflow"
                              aria-label={`Pause ${wf.workflowName}`}
                            >
                              <Pause className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canEdit && wf.status === 'PAUSED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void executeBackendWorkflowAction(wf, 'RESUME')}
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400 cursor-pointer disabled:opacity-50"
                              title="Resume workflow"
                              aria-label={`Resume ${wf.workflowName}`}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canEdit && wf.status !== 'COMPLETED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void executeBackendWorkflowAction(wf, 'COMPLETE_MANUAL')}
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-pointer disabled:opacity-50"
                              title="Mark manually completed"
                              aria-label={`Complete ${wf.workflowName} manually`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setLogsTargetWorkflow(wf)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                            title="View execution logs"
                            aria-label={`View logs for ${wf.workflowName}`}
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>

                          {canEdit && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await onDeleteWorkflow(wf.id);
                                  onNotify('Workflow Removed', `Deleted "${wf.workflowName}".`, 'info');
                                } catch (err) {
                                  onNotify('Delete Failed', err instanceof Error ? err.message : 'Error', 'error');
                                }
                              }}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400 cursor-pointer"
                              title="Delete workflow"
                              aria-label={`Delete ${wf.workflowName}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      {/* View Logs Modal */}
      <AnimatePresence>
        {logsTargetWorkflow && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setLogsTargetWorkflow(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="w-full max-w-2xl max-h-[85vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Execution Logs: {logsTargetWorkflow.workflowName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {logsTargetWorkflow.platform} · {logsTargetWorkflow.accountRef}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLogsTargetWorkflow(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto space-y-3 text-xs">
                {selectedWorkflowLogs.length === 0 ? (
                  <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No execution records found for this workflow yet.
                  </div>
                ) : (
                  selectedWorkflowLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusLabel status={log.status} />
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {formatTs(log.startedAt)}
                          {log.completedAt ? ` -> ${formatTs(log.completedAt)}` : ''}
                        </span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-100 font-medium">{log.summary}</p>
                      {log.errorMessage && (
                        <p className="text-rose-600 dark:text-rose-400 font-mono text-[11px]">
                          Error: {log.errorMessage}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Trigger: {log.trigger} {log.actorEmail ? `· Actor: ${log.actorEmail}` : ''}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
