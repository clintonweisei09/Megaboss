import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, Copy, ExternalLink, Lock, ShieldAlert, X } from 'lucide-react';
import firebaseConfig from '../firebase-applet-config.json';
import firestoreRulesSource from '../firestore.rules?raw';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGateScreen } from './components/GoogleSignInButton.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { ToastContainer, type ToastMessage } from './components/ToastContainer.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import {
  DashboardView,
  type CompleteAccountCreatedResult,
  type CompleteAccountFormInput,
} from './components/DashboardView.tsx';
import { GmailAccountsView } from './components/GmailAccountsView.tsx';
import { MegaAccountsHubView } from './components/MegaAccountsHubView.tsx';
import { ProxyIpView } from './components/ProxyIpView.tsx';
import { HelpSupportView } from './components/HelpSupportView.tsx';
import { EmailConnectionsView } from './components/EmailConnectionsView.tsx';
import { AdvertisementsView } from './components/AdvertisementsView.tsx';
import { CampaignsView } from './components/CampaignsView.tsx';
import { USLocationsView } from './components/USLocationsView.tsx';
import { AutomationView } from './components/AutomationView.tsx';
import { AutomationDashboardView } from './components/AutomationDashboardView.tsx';
import { TokenManagementView } from './components/TokenManagementView.tsx';
import { ActivityLogsView } from './components/ActivityLogsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { VerificationManagementView } from './components/VerificationManagementView.tsx';
import { IntegrationsView } from './components/IntegrationsView.tsx';
import { SecurityAlertCenter } from './components/SecurityAlertCenter.tsx';
import {
  clearCachedGoogleAccessToken,
  formatFirebaseAuthError,
  getCachedGoogleAccessToken,
  reconnectGmailOAuth,
  signInWithGoogle,
  signOutUser,
  subscribeAuthState,
  testConnection,
} from './lib/firebase.ts';
import {
  addNotification,
  appendAutomationLog,
  createAdLocation,
  createAdvertisement,
  createAdvertiserAccount,
  createAuthorizedIp,
  createAutomationTask,
  createAutomationWorkflow,
  createEmailConnection,
  createGmailAccount,
  createTemplate,
  createUsMailAccount,
  createVerificationRecord,
  deleteAdLocation,
  deleteAdvertisement,
  deleteAdvertiserAccount,
  deleteAuthorizedIp,
  deleteAutomationWorkflow,
  deleteGmailAccount,
  deleteUsMailAccount,
  ensureUserProfile,
  getEncryptedCredentialEnvelope,
  markNotificationRead,
  recordAuditLog,
  recordAutomationExecution,
  recordIpAccessLog,
  recordTokenRevocation,
  recordTokenUsageLog,
  replaceDemoSandboxWithProductionAccounts,
  resolveApprovalRequest,
  saveEncryptedCredentialEnvelope,
  saveIntegrationCredential,
  submitApprovalRequest,
  subscribeCollection,
  updateAdvertisement,
  updateAdvertiserAccount,
  updateAuthorizedIp,
  updateAutomationTask,
  updateAutomationWorkflow,
  updateEmailConnection,
  updateGmailAccount,
  updateIntegrationCredential,
  updateUsMailAccount,
  updateUserRole,
  updateVerificationRecord,
} from './lib/firestoreService.ts';
import { buildStarterWomenSeekMenAd, filterByEnvironment } from './lib/csvUtils.ts';
import { apiFetch, apiFetchRaw, isApiBackendConfigured } from './lib/apiClient.ts';
import {
  collectSecurityAlerts,
  loadSecurityAlertPrefs,
  playSecurityAlertTone,
  saveSecurityAlertPrefs,
  type SecurityAlertPrefs,
} from './lib/alertAudio.ts';
import {
  ADMIN_ONLY_ERROR_MESSAGE,
  AUTHORIZED_ADMIN_EMAIL,
  formatFriendlyAppError,
  formatUserRoleLabel,
  isAuthorizedAdminEmail,
  isFirestorePermissionError,
} from './lib/accessControl.ts';
import type {
  Advertisement,
  AdvertisementLocation,
  AdvertisementTemplate,
  AdvertiserAccount,
  ApprovalRequest,
  AuditLog,
  AuthorizedIpRecord,
  AutomationExecution,
  AutomationLog,
  AutomationTask,
  AutomationWorkflow,
  EmailConnection,
  EnvironmentMode,
  GmailAccountRecord,
  IntegrationCredential,
  IpAccessLogRecord,
  NavSection,
  NotificationItem,
  SiteMetrics,
  TokenRevocationRecord,
  TokenUsageLogRecord,
  UsMailAccountRecord,
  UserProfile,
  VerificationRecord,
} from './types/megamanager.ts';

interface VaultStatusState {
  configured: boolean;
  keyVersion: string;
  algorithm: string;
  warning: string | null;
}

interface IpContextState {
  clientIp: string;
  ipVersion: 'IPv4' | 'IPv6' | 'UNKNOWN';
  enforcementMode: 'MONITOR' | 'ENFORCE';
  isAllowlisted: boolean;
  logs: IpAccessLogRecord[];
  vaultStatus: VaultStatusState | null;
}

function MegaManagerShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [envFilter] = useState<'all' | EnvironmentMode>('all');
  const [pendingEditAdId, setPendingEditAdId] = useState<string | null>(null);
  const [inspectMegaAccountId, setInspectMegaAccountId] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('mm_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [rulesSyncRequired, setRulesSyncRequired] = useState(false);
  const [rulesBannerDismissed, setRulesBannerDismissed] = useState(false);
  const [rulesCopied, setRulesCopied] = useState(false);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [ipContext, setIpContext] = useState<IpContextState>({
    clientIp: '',
    ipVersion: 'UNKNOWN',
    enforcementMode: 'MONITOR',
    isAllowlisted: false,
    logs: [],
    vaultStatus: null,
  });
  const [ipBlockedState, setIpBlockedState] = useState<{
    clientIp: string;
    ipVersion: string;
    reason: string;
  } | null>(null);

  const listenerErrorsRef = useRef<Set<string>>(new Set());
  const lastSubscribedUidRef = useRef<string | null>(null);
  const isAuthorizedAdminRef = useRef(false);
  const ipCollectionLoadedRef = useRef(false);
  const [integrationsStatus, setIntegrationsStatus] = useState<{
    geminiConfigured: boolean;
    mapsConfigured: boolean;
    mapsBrowserKey: string;
    gmailOAuthSupported: boolean;
  }>({
    geminiConfigured: false,
    mapsConfigured: false,
    mapsBrowserKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
    gmailOAuthSupported: true,
  });
  const [siteMetrics, setSiteMetrics] = useState<SiteMetrics>({ totalVisitors: 0, totalViews: 0 });

  // Firestore Collections State
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [accounts, setAccounts] = useState<AdvertiserAccount[]>([]);
  const [gmailAccounts, setGmailAccounts] = useState<GmailAccountRecord[]>([]);
  const [usMailAccounts, setUsMailAccounts] = useState<UsMailAccountRecord[]>([]);
  const [authorizedIps, setAuthorizedIps] = useState<AuthorizedIpRecord[]>([]);
  const [ipAccessLogs, setIpAccessLogs] = useState<IpAccessLogRecord[]>([]);
  const [emailConnections, setEmailConnections] = useState<EmailConnection[]>([]);
  const [advertisements, setAdvertisements] = useState<Advertisement[]>([]);
  const [templates, setTemplates] = useState<AdvertisementTemplate[]>([]);
  const [locations, setLocations] = useState<AdvertisementLocation[]>([]);
  const [automationTasks, setAutomationTasks] = useState<AutomationTask[]>([]);
  const [automationLogs, setAutomationLogs] = useState<AutomationLog[]>([]);
  const [automationWorkflows, setAutomationWorkflows] = useState<AutomationWorkflow[]>([]);
  const [automationExecutions, setAutomationExecutions] = useState<AutomationExecution[]>([]);
  const [credentials, setCredentials] = useState<IntegrationCredential[]>([]);
  const [tokenRevocations, setTokenRevocations] = useState<TokenRevocationRecord[]>([]);
  const [tokenUsageLogs, setTokenUsageLogs] = useState<TokenUsageLogRecord[]>([]);
  const [approvalRequests, setApprovalRequests] = useState<ApprovalRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [verifications, setVerifications] = useState<VerificationRecord[]>([]);
  const [ephemeralProfileTokens, setEphemeralProfileTokens] = useState<Record<string, string>>({});
  const [alertPrefs, setAlertPrefs] = useState<SecurityAlertPrefs>(() => loadSecurityAlertPrefs());
  const [securityAlertsOpen, setSecurityAlertsOpen] = useState(false);
  const [acknowledgedAlertKeys, setAcknowledgedAlertKeys] = useState<Set<string>>(() => new Set());
  const alertBaselineInitializedRef = useRef(false);
  const knownAlertKeysRef = useRef<Set<string>>(new Set());

  const registerEphemeralToken = useCallback((accountId: string, plaintext: string) => {
    if (!accountId || !plaintext) return;
    setEphemeralProfileTokens((prev) => ({ ...prev, [accountId]: plaintext }));
  }, []);

  const handleUpdateAlertPrefs = useCallback((next: SecurityAlertPrefs) => {
    setAlertPrefs(next);
    saveSecurityAlertPrefs(next);
  }, []);

  const pushToast = useCallback(
    (title: string, description: string, type: ToastMessage['type'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cleanDescription = formatFriendlyAppError(
        description,
        isAuthorizedAdminRef.current,
        description
      );
      setToasts((prev) => [...prev.slice(-3), { id, title, description: cleanDescription, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  // Theme class sync
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('mm_theme', theme);
  }, [theme]);

  // Browser online/offline + backend heartbeat
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Listen to Google Maps Demo Quota Event
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Track real session visit & fetch live site traffic counter for WebsiteTrafficEye
  useEffect(() => {
    if (!isApiBackendConfigured()) return;
    let cancelled = false;
    let visitorId = '';
    try {
      visitorId = window.localStorage.getItem('mm_visitor_id') || '';
      if (!visitorId || !/^[a-zA-Z0-9_-]{4,80}$/.test(visitorId)) {
        visitorId = `mm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        window.localStorage.setItem('mm_visitor_id', visitorId);
      }
    } catch {
      visitorId = `mm_${Date.now()}`;
    }

    const trackedThisLoad =
      typeof window !== 'undefined' && window.sessionStorage.getItem('mm_visit_counted') === '1';
    const endpoint = trackedThisLoad ? '/api/metrics/traffic' : '/api/metrics/visit';
    const init: RequestInit = trackedThisLoad
      ? { method: 'GET' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitorId }),
        };

    fetch(endpoint, init)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { totalVisitors?: number; totalViews?: number } | null) => {
        if (cancelled || !data) return;
        if (!trackedThisLoad) {
          try {
            window.sessionStorage.setItem('mm_visit_counted', '1');
          } catch {
            // Ignore storage errors
          }
        }
        setSiteMetrics({
          totalVisitors: Number(data.totalVisitors) || 0,
          totalViews: Number(data.totalViews) || 0,
        });
      })
      .catch(() => {
        // Non-fatal pre-auth traffic fetch failure
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const refreshIpContext = useCallback(async () => {
    if (!isApiBackendConfigured() || !user) return;
    try {
      const res = await apiFetchRaw<{
        clientIp: string;
        ipVersion: 'IPv4' | 'IPv6' | 'UNKNOWN';
        enforcementMode: 'MONITOR' | 'ENFORCE';
        isAllowlisted: boolean;
        logs: IpAccessLogRecord[];
        vaultStatus: VaultStatusState;
      }>('/api/ip-auth/context');
      if (res.ok && res.data) {
        setIsOnline(true);
        setIpContext({
          clientIp: res.data.clientIp || '',
          ipVersion: res.data.ipVersion || 'UNKNOWN',
          enforcementMode: res.data.enforcementMode || 'MONITOR',
          isAllowlisted: Boolean(res.data.isAllowlisted),
          logs: Array.isArray(res.data.logs) ? res.data.logs : [],
          vaultStatus: res.data.vaultStatus || null,
        });
      }
    } catch {
      // Leave current IP context as-is on transient failure
    }
  }, [user]);

  // Auth subscription & server integration / IP verification status
  useEffect(() => {
    const unsub = subscribeAuthState(async (nextUser, token) => {
      setUser(nextUser);
      setGoogleAccessToken(token);
      setAuthReady(true);
      setIpBlockedState(null);

      if (nextUser && nextUser.email) {
        try {
          await testConnection();
          const profileRes = await ensureUserProfile(nextUser.uid, nextUser.email, nextUser.displayName || '');
          if (profileRes.rulesPublishRequired) {
            setRulesSyncRequired(true);
          }
          if (isApiBackendConfigured()) {
            const [statusRes, ipVerifyRes, ipCtxRes] = await Promise.all([
              apiFetchRaw<{
                geminiConfigured: boolean;
                mapsConfigured: boolean;
                mapsBrowserKey: string;
                gmailOAuthSupported: boolean;
              }>('/api/integrations/status'),
              apiFetchRaw<{
                allowed: boolean;
                code?: string;
                clientIp?: string;
                ipVersion?: string;
                reason?: string;
                logEntry?: IpAccessLogRecord | null;
              }>('/api/ip-auth/verify-session', { method: 'POST' }),
              apiFetchRaw<{
                clientIp: string;
                ipVersion: 'IPv4' | 'IPv6' | 'UNKNOWN';
                enforcementMode: 'MONITOR' | 'ENFORCE';
                isAllowlisted: boolean;
                logs: IpAccessLogRecord[];
                vaultStatus: VaultStatusState;
              }>('/api/ip-auth/context'),
            ]);

            if (statusRes.ok && statusRes.data) {
              setIntegrationsStatus({
                geminiConfigured: statusRes.data.geminiConfigured,
                mapsConfigured:
                  statusRes.data.mapsConfigured || Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
                mapsBrowserKey:
                  statusRes.data.mapsBrowserKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
                gmailOAuthSupported: statusRes.data.gmailOAuthSupported,
              });
            }

            if (ipCtxRes.ok && ipCtxRes.data) {
              setIpContext({
                clientIp: ipCtxRes.data.clientIp || '',
                ipVersion: ipCtxRes.data.ipVersion || 'UNKNOWN',
                enforcementMode: ipCtxRes.data.enforcementMode || 'MONITOR',
                isAllowlisted: Boolean(ipCtxRes.data.isAllowlisted),
                logs: Array.isArray(ipCtxRes.data.logs) ? ipCtxRes.data.logs : [],
                vaultStatus: ipCtxRes.data.vaultStatus || null,
              });
            }

            if (ipVerifyRes.httpStatus === 403 && ipVerifyRes.data?.code === 'IP_NOT_AUTHORIZED') {
              setIpBlockedState({
                clientIp: ipVerifyRes.data.clientIp || 'Unknown',
                ipVersion: ipVerifyRes.data.ipVersion || 'UNKNOWN',
                reason:
                  ipVerifyRes.data.reason ||
                  'Access denied because your IP address is not currently authorized.',
              });
            } else if (
              ipVerifyRes.ok &&
              ipVerifyRes.data?.logEntry &&
              nextUser.emailVerified &&
              isAuthorizedAdminEmail(nextUser.email)
            ) {
              const entry = ipVerifyRes.data.logEntry;
              void recordIpAccessLog(nextUser.uid, {
                ipAddress: entry.ipAddress,
                ipVersion: entry.ipVersion,
                actorEmail: entry.actorEmail,
                outcome: entry.outcome,
                reason: entry.reason,
                recordedAt: entry.recordedAt,
              });
            }
          }
        } catch (err) {
          console.error('Initialization error:', err);
          pushToast(
            'Workspace Initialization Warning',
            err instanceof Error ? err.message : 'Unable to initialize Firestore profile or status.',
            'warning'
          );
        }
      }
    });
    return () => unsub();
  }, [pushToast]);

  const userEmail = user?.email || '';
  const isAuthorizedAdmin = Boolean(user?.emailVerified && isAuthorizedAdminEmail(userEmail));
  isAuthorizedAdminRef.current = isAuthorizedAdmin;
  const isBootstrappedAdmin = isAuthorizedAdmin;

  // Firestore Real-time Subscriptions
  useEffect(() => {
    if (!user) {
      lastSubscribedUidRef.current = null;
      ipCollectionLoadedRef.current = false;
      setRulesSyncRequired(false);
      setRulesBannerDismissed(false);
      return;
    }
    const ownerId = user.uid;

    listenerErrorsRef.current.clear();
    if (lastSubscribedUidRef.current !== ownerId) {
      lastSubscribedUidRef.current = ownerId;
      ipCollectionLoadedRef.current = false;
      setRulesBannerDismissed(false);
    }

    const handleAdminRulesSyncNeeded = () => {
      setRulesSyncRequired(true);
    };

    const handleCollectionError = (colName: string) => (err: Error) => {
      if (listenerErrorsRef.current.has(colName)) return;
      listenerErrorsRef.current.add(colName);
      let friendly = err.message;
      try {
        const parsed = JSON.parse(err.message) as { error?: string };
        if (parsed.error) friendly = parsed.error;
      } catch {
        // Keep raw message if not serialized FirestoreErrorInfo JSON
      }
      pushToast(`Sync Issue (${colName})`, friendly, 'error');
    };

    const unsubs = [
      subscribeCollection<UserProfile>(
        'users',
        ownerId,
        isBootstrappedAdmin,
        setUsers,
        handleCollectionError('users'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<AdvertiserAccount>(
        'advertiser_accounts',
        ownerId,
        isBootstrappedAdmin,
        setAccounts,
        handleCollectionError('advertiser_accounts'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<GmailAccountRecord>(
        'gmail_accounts',
        ownerId,
        isBootstrappedAdmin,
        setGmailAccounts,
        handleCollectionError('gmail_accounts'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<UsMailAccountRecord>(
        'us_mail_accounts',
        ownerId,
        isBootstrappedAdmin,
        setUsMailAccounts,
        handleCollectionError('us_mail_accounts'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<AuthorizedIpRecord>(
        'authorized_ips',
        ownerId,
        isBootstrappedAdmin,
        (rows) => {
          ipCollectionLoadedRef.current = true;
          setAuthorizedIps(rows);
        },
        handleCollectionError('authorized_ips'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<IpAccessLogRecord>(
        'ip_access_logs',
        ownerId,
        isBootstrappedAdmin,
        setIpAccessLogs,
        handleCollectionError('ip_access_logs'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<EmailConnection>(
        'email_connections',
        ownerId,
        isBootstrappedAdmin,
        setEmailConnections,
        handleCollectionError('email_connections'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<Advertisement>(
        'advertisements',
        ownerId,
        isBootstrappedAdmin,
        setAdvertisements,
        handleCollectionError('advertisements'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<AdvertisementTemplate>(
        'advertisement_templates',
        ownerId,
        isBootstrappedAdmin,
        setTemplates,
        handleCollectionError('advertisement_templates'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<AdvertisementLocation>(
        'advertisement_locations',
        ownerId,
        isBootstrappedAdmin,
        setLocations,
        handleCollectionError('advertisement_locations'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<AutomationTask>(
        'automation_tasks',
        ownerId,
        isBootstrappedAdmin,
        setAutomationTasks,
        handleCollectionError('automation_tasks'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<AutomationLog>(
        'automation_logs',
        ownerId,
        isBootstrappedAdmin,
        setAutomationLogs,
        handleCollectionError('automation_logs'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<IntegrationCredential>(
        'integration_credentials',
        ownerId,
        isBootstrappedAdmin,
        setCredentials,
        handleCollectionError('integration_credentials'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<ApprovalRequest>(
        'approval_requests',
        ownerId,
        isBootstrappedAdmin,
        setApprovalRequests,
        handleCollectionError('approval_requests'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<AuditLog>(
        'audit_logs',
        ownerId,
        isBootstrappedAdmin,
        setAuditLogs,
        handleCollectionError('audit_logs'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<NotificationItem>(
        'notifications',
        ownerId,
        isBootstrappedAdmin,
        setNotifications,
        handleCollectionError('notifications'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<VerificationRecord>(
        'verification_records',
        ownerId,
        isBootstrappedAdmin,
        setVerifications,
        handleCollectionError('verification_records'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<AutomationWorkflow>(
        'automation_workflows',
        ownerId,
        isBootstrappedAdmin,
        setAutomationWorkflows,
        handleCollectionError('automation_workflows'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<AutomationExecution>(
        'automation_executions',
        ownerId,
        isBootstrappedAdmin,
        setAutomationExecutions,
        handleCollectionError('automation_executions'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<TokenRevocationRecord>(
        'token_revocations',
        ownerId,
        isBootstrappedAdmin,
        setTokenRevocations,
        handleCollectionError('token_revocations'),
        handleAdminRulesSyncNeeded
      ),
      subscribeCollection<TokenUsageLogRecord>(
        'token_usage_logs',
        ownerId,
        isBootstrappedAdmin,
        setTokenUsageLogs,
        handleCollectionError('token_usage_logs'),
        handleAdminRulesSyncNeeded
      ),
    ];

    return () => {
      for (const u of unsubs) u();
    };
  }, [user, isBootstrappedAdmin, pushToast]);

  // Keep server allowlist cache synced with Firestore authorized_ips once loaded
  useEffect(() => {
    if (!user || !isAuthorizedAdmin || !ipCollectionLoadedRef.current || !isApiBackendConfigured()) {
      return;
    }
    if (authorizedIps.length === 0 && rulesSyncRequired) {
      // Avoid overwriting server allowlist with empty list if Firestore rules are still un-published
      return;
    }
    void apiFetchRaw('/api/ip-auth/allowlist/sync', {
      method: 'POST',
      body: JSON.stringify({ entries: authorizedIps }),
    }).then(() => refreshIpContext());
  }, [user, isAuthorizedAdmin, authorizedIps, rulesSyncRequired, refreshIpContext]);

  const handleCopyFirestoreRules = useCallback(async () => {
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(firestoreRulesSource);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = firestoreRulesSource;
        ta.setAttribute('readonly', '');
        ta.className = 'fixed -top-[9999px] -left-[9999px] opacity-0 pointer-events-none';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setRulesCopied(true);
      pushToast(
        'Firestore Rules Copied',
        'Sign into Firebase Console with the project owner account, paste into Firestore > Rules, click Publish, then refresh.',
        'success'
      );
      setTimeout(() => setRulesCopied(false), 3000);
    } else {
      setRulesModalOpen(true);
      pushToast(
        'Select & Copy Rules',
        'Browser clipboard was blocked inside preview. Press Ctrl+C / Cmd+C inside the rules box.',
        'info'
      );
    }
  }, [pushToast]);

  const currentUserProfile = useMemo(
    () => users.find((u) => u.uid === user?.uid) || null,
    [users, user]
  );

  const effectiveRole = isAuthorizedAdmin ? 'super_admin' : 'subscriber';
  const roleDisplayLabel = formatUserRoleLabel(effectiveRole, userEmail);
  const canEdit = isAuthorizedAdmin;
  const canApprove = isAuthorizedAdmin;

  const ensureAdminOrWarn = useCallback((): boolean => {
    if (isAuthorizedAdmin) return true;
    pushToast('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
    return false;
  }, [isAuthorizedAdmin, pushToast]);

  const runAdminMutation = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      if (!ensureAdminOrWarn()) {
        throw new Error(ADMIN_ONLY_ERROR_MESSAGE);
      }
      try {
        return await fn();
      } catch (err) {
        if (isFirestorePermissionError(err)) {
          setRulesSyncRequired(true);
          setRulesBannerDismissed(false);
        }
        throw err;
      }
    },
    [ensureAdminOrWarn]
  );

  // Encrypted Credential Seal & Reveal Helpers
  const sealAndSaveCredential = useCallback(
    async (
      credentialType: 'GMAIL' | 'US_MAIL' | 'MEGA',
      accountLabel: string,
      plaintext: string
    ): Promise<string> => {
      if (!user) throw new Error('Sign in required.');
      const sealed = await apiFetch<{
        ciphertext: string;
        iv: string;
        authTag: string;
        algorithm: 'aes-256-gcm';
        keyVersion: string;
      }>('/api/credentials/seal', {
        method: 'POST',
        body: JSON.stringify({ plaintext }),
      });
      return saveEncryptedCredentialEnvelope(user.uid, {
        credentialType,
        accountLabel,
        ciphertext: sealed.ciphertext,
        iv: sealed.iv,
        authTag: sealed.authTag,
        algorithm: sealed.algorithm,
        keyVersion: sealed.keyVersion,
      });
    },
    [user]
  );

  const handleRevealCredential = useCallback(
    async (credentialId: string): Promise<string> => {
      if (!ensureAdminOrWarn()) {
        throw new Error(ADMIN_ONLY_ERROR_MESSAGE);
      }
      const envelope = await getEncryptedCredentialEnvelope(credentialId);
      if (!envelope) {
        throw new Error('Encrypted credential record was not found.');
      }
      const res = await apiFetch<{ plaintext: string }>('/api/credentials/reveal', {
        method: 'POST',
        body: JSON.stringify({
          ciphertext: envelope.ciphertext,
          iv: envelope.iv,
          authTag: envelope.authTag,
          algorithm: envelope.algorithm,
        }),
      });
      return res.plaintext;
    },
    [ensureAdminOrWarn]
  );

  // Linked Complete Account CRUD from Dashboard
  const handleCreateCompleteAccount = useCallback(
    async (input: CompleteAccountFormInput): Promise<CompleteAccountCreatedResult | void> => {
      if (!user) return;
      return runAdminMutation(async () => {
        const gmailEmail = input.gmailEmail.trim();
        const usMailEmail = input.usMailEmail.trim();
        const ipAddr = input.assignedIpAddress.trim().toLowerCase();

        let gmailCredId: string | undefined;
        if (input.gmailPassword?.trim()) {
          gmailCredId = await sealAndSaveCredential('GMAIL', gmailEmail, input.gmailPassword.trim());
        }

        let usMailCredId: string | undefined;
        if (input.usMailPassword?.trim()) {
          usMailCredId = await sealAndSaveCredential(
            'US_MAIL',
            usMailEmail || gmailEmail,
            input.usMailPassword.trim()
          );
        }

        let assignedIpId: string | undefined;
        let resolvedIpAddress: string | undefined;
        if (ipAddr) {
          const existingIp = authorizedIps.find((ip) => ip.ipAddress.toLowerCase() === ipAddr);
          if (existingIp) {
            assignedIpId = existingIp.id;
            resolvedIpAddress = existingIp.ipAddress;
          } else {
            const serverRes = await apiFetch<{
              entry: { id: string; ipAddress: string; ipVersion: 'IPv4' | 'IPv6' };
            }>('/api/ip-auth/allowlist', {
              method: 'POST',
              body: JSON.stringify({
                ipAddress: ipAddr,
                proxyLabel: input.ipProxyLabel?.trim() || `${input.advertiserName} IP`,
                proxyReference: input.proxyReference?.trim() || undefined,
                associatedAccountLabel: `${input.advertiserName} (${input.accountCode})`,
                associatedGmailEmail: gmailEmail,
                status: 'ACTIVE',
                enforceLoginRestriction: input.ipRestrictionEnabled,
              }),
            });
            resolvedIpAddress = serverRes.entry.ipAddress;
            assignedIpId = await createAuthorizedIp(user.uid, userEmail, {
              ipAddress: serverRes.entry.ipAddress,
              ipVersion: serverRes.entry.ipVersion,
              proxyLabel: input.ipProxyLabel?.trim() || `${input.advertiserName} IP`,
              proxyReference: input.proxyReference?.trim() || undefined,
              associatedAccountLabel: `${input.advertiserName} (${input.accountCode})`,
              associatedGmailEmail: gmailEmail,
              connectionStatus: 'ONLINE',
              status: 'ACTIVE',
              enforceLoginRestriction: input.ipRestrictionEnabled,
              lastConnectionStatus: 'NEVER',
            });
          }
        }

        let gmailAccountId: string | undefined;
        const existingGmail = gmailAccounts.find(
          (g) => g.email.toLowerCase() === gmailEmail.toLowerCase()
        );
        if (existingGmail) {
          gmailAccountId = existingGmail.id;
          if (gmailCredId) {
            await updateGmailAccount(existingGmail.id, user.uid, userEmail, {
              credentialId: gmailCredId,
            });
          }
        } else {
          gmailAccountId = await createGmailAccount(user.uid, userEmail, {
            email: gmailEmail,
            provider: input.gmailProvider || 'gmail.com',
            status:
              input.status === 'ACTIVE'
                ? 'ACTIVE'
                : input.status.includes('PENDING')
                ? 'PENDING'
                : 'INACTIVE',
            oauthConnected: false,
            connectionHealth: 'NEEDS_REAUTH',
            credentialId: gmailCredId,
          });
        }

        let usMailAccountId: string | undefined;
        if (usMailEmail) {
          const existingUsMail = usMailAccounts.find(
            (u) => u.email.toLowerCase() === usMailEmail.toLowerCase()
          );
          if (existingUsMail) {
            usMailAccountId = existingUsMail.id;
            if (usMailCredId) {
              await updateUsMailAccount(existingUsMail.id, user.uid, userEmail, {
                credentialId: usMailCredId,
                assignedIpId,
              });
            }
          } else {
            usMailAccountId = await createUsMailAccount(user.uid, userEmail, {
              email: usMailEmail,
              provider: 'usmail.com',
              status:
                input.status === 'ACTIVE'
                  ? 'ACTIVE'
                  : input.status.includes('PENDING')
                  ? 'PENDING'
                  : 'INACTIVE',
              credentialId: usMailCredId,
              linkedGmailId: gmailAccountId,
              assignedIpId,
            });
          }
        }

        // Generate unlimited NEVER_EXPIRES SHA-256 profile token for this account
        let generatedToken:
          | {
              tokenPrefix: string;
              tokenHash: string;
              plaintextTokenOnce: string;
              expiresAt: string;
              expirationType: 'NEVER_EXPIRES';
              neverExpires: boolean;
              validityDays: null;
              scopes: string[];
              rateLimitPerMin: number;
            }
          | null = null;
        if (isApiBackendConfigured()) {
          try {
            generatedToken = await apiFetch('/api/tokens/generate', {
              method: 'POST',
              body: JSON.stringify({
                expirationType: 'NEVER_EXPIRES',
                neverExpires: true,
                scopes: ['profile:tokens', 'ad:women_seek_men', 'gmail:oauth'],
                rateLimitPerMin: 60,
              }),
            });
          } catch (tokenErr) {
            console.warn('Optional profile token generation failed:', tokenErr);
          }
        }

        const megaAccountId = await createAdvertiserAccount(user.uid, userEmail, {
          accountCode: input.accountCode,
          advertiserName: input.advertiserName,
          businessIdentifier: input.businessIdentifier,
          email: gmailEmail,
          status: input.status,
          verificationStatus: input.status === 'ACTIVE' ? 'VERIFIED_MANUAL' : 'PENDING_CONFIRMATION',
          availabilityStatus: input.status === 'ACTIVE' ? 'AVAILABLE' : 'PAUSED',
          primaryState: input.primaryState,
          primaryCity: input.primaryCity,
          targetZip: input.targetZip,
          mobileNumber: input.mobileNumber || undefined,
          environment: input.environment,
          notes: input.notes,
          profileTokenPrefix: generatedToken?.tokenPrefix,
          gmailAccountId,
          gmailProvider: input.gmailProvider || 'gmail.com',
          gmailEmail,
          gmailCredentialId: gmailCredId,
          usMailAccountId,
          usMailEmail: usMailEmail || undefined,
          usMailCredentialId: usMailCredId,
          assignedIpId,
          assignedIpAddress: resolvedIpAddress,
          proxyReference: input.proxyReference?.trim() || undefined,
          ipRestrictionEnabled: input.ipRestrictionEnabled,
        });

        if (generatedToken) {
          registerEphemeralToken(megaAccountId, generatedToken.plaintextTokenOnce);
          await saveIntegrationCredential(user.uid, userEmail, {
            label: `Profile Token · ${input.accountCode}`,
            tokenKind: 'INTERNAL_APP_TOKEN',
            provider: 'MEGAMANAGER_INTERNAL',
            tokenPrefix: generatedToken.tokenPrefix,
            tokenHash: generatedToken.tokenHash,
            status: 'ACTIVE',
            health: 'HEALTHY',
            scopes: generatedToken.scopes,
            expiresAt: generatedToken.expiresAt,
            expirationType: 'NEVER_EXPIRES',
            neverExpires: true,
            validityDays: null,
            rateLimitPerMin: generatedToken.rateLimitPerMin,
          });
        }

        // Automatically post starter WOMEN SEEK MEN advertisement & obtain Ad ID
        const starterAdId = await createAdvertisement(
          user.uid,
          userEmail,
          buildStarterWomenSeekMenAd({
            accountId: megaAccountId,
            accountCode: input.accountCode,
            advertiserName: input.advertiserName,
            primaryCity: input.primaryCity,
            primaryState: input.primaryState,
            targetZip: input.targetZip,
            environment: input.environment,
          })
        );

        // Cross-link new Mega ID back to Gmail/US Mail/IP records
        if (gmailAccountId) {
          await updateGmailAccount(gmailAccountId, user.uid, userEmail, {
            linkedMegaAccountId: megaAccountId,
            linkedUsMailId: usMailAccountId,
          });
        }
        if (usMailAccountId) {
          await updateUsMailAccount(usMailAccountId, user.uid, userEmail, {
            linkedMegaAccountId: megaAccountId,
          });
        }
        await refreshIpContext();

        return {
          accountId: megaAccountId,
          accountCode: input.accountCode,
          advertiserName: input.advertiserName,
          tokenPrefix: generatedToken?.tokenPrefix,
          plaintextTokenOnce: generatedToken?.plaintextTokenOnce,
          starterAdId,
        };
      });
    },
    [
      user,
      userEmail,
      authorizedIps,
      gmailAccounts,
      usMailAccounts,
      runAdminMutation,
      sealAndSaveCredential,
      registerEphemeralToken,
      refreshIpContext,
    ]
  );

  const handleUpdateCompleteAccount = useCallback(
    async (account: AdvertiserAccount, input: CompleteAccountFormInput) => {
      if (!user) return;
      await runAdminMutation(async () => {
        const gmailEmail = input.gmailEmail.trim();
        const usMailEmail = input.usMailEmail.trim();
        const ipAddr = input.assignedIpAddress.trim().toLowerCase();

        let gmailCredId = account.gmailCredentialId;
        if (input.gmailPassword?.trim()) {
          gmailCredId = await sealAndSaveCredential('GMAIL', gmailEmail, input.gmailPassword.trim());
        }

        let usMailCredId = account.usMailCredentialId;
        if (input.usMailPassword?.trim()) {
          usMailCredId = await sealAndSaveCredential(
            'US_MAIL',
            usMailEmail || gmailEmail,
            input.usMailPassword.trim()
          );
        }

        let assignedIpId = account.assignedIpId;
        let resolvedIpAddress: string | undefined = ipAddr || undefined;
        if (ipAddr) {
          const existingIp = authorizedIps.find((ip) => ip.ipAddress.toLowerCase() === ipAddr);
          if (existingIp) {
            assignedIpId = existingIp.id;
            resolvedIpAddress = existingIp.ipAddress;
          } else {
            const serverRes = await apiFetch<{
              entry: { id: string; ipAddress: string; ipVersion: 'IPv4' | 'IPv6' };
            }>('/api/ip-auth/allowlist', {
              method: 'POST',
              body: JSON.stringify({
                ipAddress: ipAddr,
                proxyLabel: input.ipProxyLabel?.trim() || `${input.advertiserName} IP`,
                proxyReference: input.proxyReference?.trim() || undefined,
                associatedAccountId: account.id,
                associatedAccountLabel: `${input.advertiserName} (${account.accountCode})`,
                associatedGmailEmail: gmailEmail,
                status: 'ACTIVE',
                enforceLoginRestriction: input.ipRestrictionEnabled,
              }),
            });
            resolvedIpAddress = serverRes.entry.ipAddress;
            assignedIpId = await createAuthorizedIp(user.uid, userEmail, {
              ipAddress: serverRes.entry.ipAddress,
              ipVersion: serverRes.entry.ipVersion,
              proxyLabel: input.ipProxyLabel?.trim() || `${input.advertiserName} IP`,
              proxyReference: input.proxyReference?.trim() || undefined,
              associatedAccountId: account.id,
              associatedAccountLabel: `${input.advertiserName} (${account.accountCode})`,
              associatedGmailEmail: gmailEmail,
              connectionStatus: 'ONLINE',
              status: 'ACTIVE',
              enforceLoginRestriction: input.ipRestrictionEnabled,
              lastConnectionStatus: 'NEVER',
            });
          }
        } else {
          assignedIpId = '';
          resolvedIpAddress = '';
        }

        let gmailAccountId = account.gmailAccountId;
        if (gmailAccountId) {
          await updateGmailAccount(gmailAccountId, user.uid, userEmail, {
            email: gmailEmail,
            provider: input.gmailProvider || 'gmail.com',
            ...(gmailCredId ? { credentialId: gmailCredId } : {}),
            linkedMegaAccountId: account.id,
          });
        } else {
          const existingGmail = gmailAccounts.find(
            (g) => g.email.toLowerCase() === gmailEmail.toLowerCase()
          );
          if (existingGmail) {
            gmailAccountId = existingGmail.id;
            await updateGmailAccount(existingGmail.id, user.uid, userEmail, {
              ...(gmailCredId ? { credentialId: gmailCredId } : {}),
              linkedMegaAccountId: account.id,
            });
          } else {
            gmailAccountId = await createGmailAccount(user.uid, userEmail, {
              email: gmailEmail,
              provider: input.gmailProvider || 'gmail.com',
              status:
                input.status === 'ACTIVE'
                  ? 'ACTIVE'
                  : input.status.includes('PENDING')
                  ? 'PENDING'
                  : 'INACTIVE',
              oauthConnected: false,
              connectionHealth: 'NEEDS_REAUTH',
              credentialId: gmailCredId,
              linkedMegaAccountId: account.id,
            });
          }
        }

        let usMailAccountId = account.usMailAccountId;
        if (usMailEmail) {
          if (usMailAccountId) {
            await updateUsMailAccount(usMailAccountId, user.uid, userEmail, {
              email: usMailEmail,
              ...(usMailCredId ? { credentialId: usMailCredId } : {}),
              linkedGmailId: gmailAccountId || '',
              linkedMegaAccountId: account.id,
              assignedIpId: assignedIpId || '',
            });
          } else {
            const existingUsMail = usMailAccounts.find(
              (u) => u.email.toLowerCase() === usMailEmail.toLowerCase()
            );
            if (existingUsMail) {
              usMailAccountId = existingUsMail.id;
              await updateUsMailAccount(existingUsMail.id, user.uid, userEmail, {
                ...(usMailCredId ? { credentialId: usMailCredId } : {}),
                linkedGmailId: gmailAccountId || '',
                linkedMegaAccountId: account.id,
                assignedIpId: assignedIpId || '',
              });
            } else {
              usMailAccountId = await createUsMailAccount(user.uid, userEmail, {
                email: usMailEmail,
                provider: 'usmail.com',
                status:
                  input.status === 'ACTIVE'
                    ? 'ACTIVE'
                    : input.status.includes('PENDING')
                    ? 'PENDING'
                    : 'INACTIVE',
                credentialId: usMailCredId,
                linkedGmailId: gmailAccountId,
                linkedMegaAccountId: account.id,
                assignedIpId: assignedIpId || undefined,
              });
            }
          }
          if (gmailAccountId && usMailAccountId) {
            await updateGmailAccount(gmailAccountId, user.uid, userEmail, {
              linkedUsMailId: usMailAccountId,
            });
          }
        } else {
          usMailAccountId = '';
        }

        await updateAdvertiserAccount(account.id, user.uid, userEmail, {
          accountCode: account.accountCode,
          advertiserName: input.advertiserName,
          businessIdentifier: input.businessIdentifier,
          email: gmailEmail,
          status: input.status,
          primaryState: input.primaryState,
          primaryCity: input.primaryCity,
          targetZip: input.targetZip,
          mobileNumber: input.mobileNumber,
          environment: input.environment,
          notes: input.notes,
          gmailAccountId: gmailAccountId || '',
          gmailProvider: input.gmailProvider || 'gmail.com',
          gmailEmail,
          gmailCredentialId: gmailCredId || '',
          usMailAccountId: usMailAccountId || '',
          usMailEmail: usMailEmail || '',
          usMailCredentialId: usMailCredId || '',
          assignedIpId: assignedIpId || '',
          assignedIpAddress: resolvedIpAddress || '',
          proxyReference: input.proxyReference?.trim() || '',
          ipRestrictionEnabled: input.ipRestrictionEnabled,
        });
        await refreshIpContext();
      });
    },
    [
      user,
      userEmail,
      authorizedIps,
      gmailAccounts,
      usMailAccounts,
      runAdminMutation,
      sealAndSaveCredential,
      refreshIpContext,
    ]
  );

  // Environment-scoped collections for legacy views
  const scopedAccounts = useMemo(() => filterByEnvironment(accounts, envFilter), [accounts, envFilter]);
  const scopedEmails = useMemo(
    () => filterByEnvironment(emailConnections, envFilter),
    [emailConnections, envFilter]
  );
  const scopedAds = useMemo(() => filterByEnvironment(advertisements, envFilter), [advertisements, envFilter]);
  const scopedLocations = useMemo(() => filterByEnvironment(locations, envFilter), [locations, envFilter]);
  const scopedTasks = useMemo(
    () => filterByEnvironment(automationTasks, envFilter),
    [automationTasks, envFilter]
  );
  const scopedLogs = useMemo(
    () => filterByEnvironment(automationLogs, envFilter),
    [automationLogs, envFilter]
  );
  const scopedApprovals = useMemo(
    () => filterByEnvironment(approvalRequests, envFilter),
    [approvalRequests, envFilter]
  );
  const scopedVerifications = useMemo(
    () => filterByEnvironment(verifications, envFilter),
    [verifications, envFilter]
  );

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  const securityAlerts = useMemo(
    () =>
      collectSecurityAlerts({
        ipLogs: ipContext.logs.length > 0 ? ipContext.logs : ipAccessLogs,
        tokenUsageLogs,
        notifications,
        urgentOnly: alertPrefs.urgentOnly,
      }),
    [ipContext.logs, ipAccessLogs, tokenUsageLogs, notifications, alertPrefs.urgentOnly]
  );

  const unacknowledgedAlertCount = useMemo(
    () => securityAlerts.filter((a) => !acknowledgedAlertKeys.has(a.key)).length,
    [securityAlerts, acknowledgedAlertKeys]
  );

  // Play customizable alert sound & auto-show popup when NEW urgent security/IP events arrive
  useEffect(() => {
    if (!user) {
      alertBaselineInitializedRef.current = false;
      knownAlertKeysRef.current = new Set();
      return;
    }
    if (!alertBaselineInitializedRef.current) {
      if (securityAlerts.length > 0) {
        knownAlertKeysRef.current = new Set(securityAlerts.map((a) => a.key));
        alertBaselineInitializedRef.current = true;
      } else {
        // Arm listener after initial empty cycle settles
        const t = window.setTimeout(() => {
          alertBaselineInitializedRef.current = true;
        }, 1200);
        return () => window.clearTimeout(t);
      }
      return;
    }

    const newlyArrived = securityAlerts.filter((a) => !knownAlertKeysRef.current.has(a.key));
    if (newlyArrived.length > 0) {
      for (const item of newlyArrived) {
        knownAlertKeysRef.current.add(item.key);
      }
      const hasUrgent = newlyArrived.some((a) => a.severity === 'URGENT' || !alertPrefs.urgentOnly);
      if (hasUrgent) {
        playSecurityAlertTone(alertPrefs);
        if (alertPrefs.popupAutoShow) {
          setSecurityAlertsOpen(true);
        }
      }
    }
  }, [user, securityAlerts, alertPrefs]);

  const handleAutoPostStarterAd = useCallback(
    async (account: AdvertiserAccount): Promise<string> => {
      if (!user) throw new Error('Sign in required.');
      return runAdminMutation(() =>
        createAdvertisement(
          user.uid,
          userEmail,
          buildStarterWomenSeekMenAd({
            accountId: account.id,
            accountCode: account.accountCode,
            advertiserName: account.advertiserName,
            primaryCity: account.primaryCity,
            primaryState: account.primaryState,
            targetZip: account.targetZip,
            environment: account.environment,
          })
        )
      );
    },
    [user, userEmail, runAdminMutation]
  );

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await signInWithGoogle();
      setGoogleAccessToken(getCachedGoogleAccessToken());
      pushToast('Signed In', `Welcome back, ${res.user.email}`, 'success');
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleReconnectGmail = async (): Promise<string | null> => {
    if (!ensureAdminOrWarn()) {
      throw new Error(ADMIN_ONLY_ERROR_MESSAGE);
    }
    try {
      const { accessToken, email } = await reconnectGmailOAuth();
      setGoogleAccessToken(accessToken);
      pushToast(
        'Gmail Authorized',
        email
          ? `Live Google Workspace Gmail scopes connected for ${email}.`
          : 'Live Google Workspace Gmail scopes connected for this session.',
        'success'
      );
      return email;
    } catch (err) {
      const message = formatFirebaseAuthError(err);
      pushToast('Gmail OAuth Error', message, 'error');
      throw err;
    }
  };

  const handleClearGoogleToken = useCallback(() => {
    clearCachedGoogleAccessToken();
    setGoogleAccessToken(null);
  }, []);

  const handleChangeEnforcementMode = useCallback(
    async (mode: 'MONITOR' | 'ENFORCE') => {
      if (!user) return;
      await runAdminMutation(async () => {
        await apiFetch('/api/ip-auth/settings', {
          method: 'POST',
          body: JSON.stringify({ enforcementMode: mode }),
        });
        await refreshIpContext();
        await recordIpAccessLog(user.uid, {
          ipAddress: ipContext.clientIp || 'unknown',
          ipVersion: ipContext.ipVersion,
          actorEmail: userEmail,
          outcome: 'IP_UPDATED',
          reason: `Server IP policy set to ${mode === 'ENFORCE' ? 'Strict IP Allowlist Lock' : 'Monitor & Audit Mode'}.`,
        });
        pushToast(
          'IP Policy Updated',
          mode === 'ENFORCE'
            ? 'Strict IP Allowlist Enforcement is now active.'
            : 'Switched to Monitor & Audit Only mode.',
          'success'
        );
      });
    },
    [user, userEmail, ipContext.clientIp, ipContext.ipVersion, runAdminMutation, refreshIpContext, pushToast]
  );

  const handleRegisterCurrentIp = useCallback(async () => {
    if (!user || !ipContext.clientIp) return;
    await runAdminMutation(async () => {
      const serverRes = await apiFetch<{
        entry: { id: string; ipAddress: string; ipVersion: 'IPv4' | 'IPv6' };
      }>('/api/ip-auth/allowlist', {
        method: 'POST',
        body: JSON.stringify({
          ipAddress: ipContext.clientIp,
          proxyLabel: 'Current Admin Session IP',
          status: 'ACTIVE',
          enforceLoginRestriction: true,
        }),
      });
      const existing = authorizedIps.find(
        (ip) => ip.ipAddress.toLowerCase() === serverRes.entry.ipAddress.toLowerCase()
      );
      if (existing) {
        await updateAuthorizedIp(existing.id, user.uid, userEmail, {
          ipAddress: serverRes.entry.ipAddress,
          status: 'ACTIVE',
          enforceLoginRestriction: true,
        });
      } else {
        await createAuthorizedIp(user.uid, userEmail, {
          ipAddress: serverRes.entry.ipAddress,
          ipVersion: serverRes.entry.ipVersion,
          proxyLabel: 'Current Admin Session IP',
          status: 'ACTIVE',
          enforceLoginRestriction: true,
          lastConnectionStatus: 'ALLOWED',
          lastConnectionAt: new Date().toISOString(),
        });
      }
      await refreshIpContext();
      pushToast('Current IP Registered', `${serverRes.entry.ipAddress} added to active allowlist.`, 'success');
    });
  }, [user, userEmail, ipContext.clientIp, authorizedIps, runAdminMutation, refreshIpContext, pushToast]);

  const effectiveMapsKey =
    integrationsStatus.mapsBrowserKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  if (!authReady) {
    return (
      <div className="min-h-screen bg-workspace-canvas flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center gap-3 text-center"
        >
          <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-950 border border-emerald-400/50 shadow-md flex items-center justify-center">
            <img
              src="/assets/aistudio/megaman_24e967b9.png"
              alt="MegaManager"
              className="w-full h-full object-cover"
            />
          </div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            Loading MegaManager workspace...
          </p>
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGateScreen
        onSignIn={handleSignIn}
        loading={authLoading}
        error={authError}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        siteMetrics={siteMetrics}
      />
    );
  }

  if (ipBlockedState) {
    return (
      <div className="min-h-screen bg-workspace-canvas flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-6 shadow-xl text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              IP Authorization Required
            </h1>
            <p className="text-xs font-mono text-rose-600 dark:text-rose-400">
              {ipBlockedState.clientIp} ({ipBlockedState.ipVersion})
            </p>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {ipBlockedState.reason}
          </p>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-workspace-canvas text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 dark:bg-amber-950/70 border-b border-amber-300 dark:border-amber-800 px-4 py-2.5 flex items-center justify-between gap-4 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              The demo Google Maps API key has reached its shared usage limit. To keep using Maps features with your own
              Google Cloud project, switch the Maps key in Settings or view the{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium"
              >
                Google Maps Quota Guide
              </a>
              .
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            className="text-amber-700 dark:text-amber-300 hover:opacity-75 p-1"
            aria-label="Dismiss quota notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        <Sidebar
          activeSection={activeSection}
          onSelect={setActiveSection}
          onLogout={() => setLogoutConfirmOpen(true)}
          unreadNotifications={unreadNotifications}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
          collapsed={desktopSidebarCollapsed}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <TopBar
            activeSection={activeSection}
            userEmail={userEmail}
            userRole={roleDisplayLabel}
            isOnline={isOnline}
            clientIp={ipContext.clientIp || undefined}
            theme={theme}
            urgentAlertCount={unacknowledgedAlertCount}
            alertSoundEnabled={alertPrefs.enabled && alertPrefs.tone !== 'silent'}
            onToggleSecurityAlerts={() => setSecurityAlertsOpen((prev) => !prev)}
            onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            onToggleDesktopSidebar={() => setDesktopSidebarCollapsed((prev) => !prev)}
            onSelectSection={setActiveSection}
            onSignOut={() => setLogoutConfirmOpen(true)}
          />

          <AnimatePresence initial={false}>
            {!canEdit && (
              <motion.div
                key="subscriber-banner"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="bg-gradient-to-r from-slate-100/95 via-slate-100/80 to-blue-50/50 dark:from-slate-900/95 dark:via-slate-900/85 dark:to-blue-950/30 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 py-2 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300"
              >
                <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>
                  <strong className="font-semibold text-slate-900 dark:text-slate-100">Subscriber (View Only)</strong>
                  {' — '}Only <span className="font-mono">{AUTHORIZED_ADMIN_EMAIL}</span> can upload, edit, delete, or
                  make changes.
                </span>
              </motion.div>
            )}

            {canEdit && rulesSyncRequired && !rulesBannerDismissed && (
              <motion.div
                key="rules-sync-banner"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="bg-gradient-to-r from-amber-50 via-amber-50/90 to-orange-50/60 dark:from-amber-950/50 dark:via-amber-950/35 dark:to-slate-900/70 border-b border-amber-200 dark:border-amber-800/60 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-100"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    <strong className="font-semibold">Publish updated Firestore rules:</strong> Firebase project{' '}
                    <span className="font-mono">{firebaseConfig.projectId}</span> still runs older security rules.
                    Copy and publish <span className="font-mono">firestore.rules</span> once to enable Gmail, US Mail,
                    Encrypted Vault, IP Allowlist, and profile edits for{' '}
                    <span className="font-mono">{AUTHORIZED_ADMIN_EMAIL}</span>.
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyFirestoreRules()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white font-medium transition-all duration-150 cursor-pointer shadow-2xs"
                  >
                    {rulesCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {rulesCopied ? 'Copied' : 'Copy Rules'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRulesModalOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-400/70 dark:border-amber-700 bg-white/85 dark:bg-amber-900/40 hover:bg-white dark:hover:bg-amber-900/70 font-medium transition-colors cursor-pointer"
                  >
                    View Rules
                  </button>
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/rules`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-400/70 dark:border-amber-700 bg-white/85 dark:bg-amber-900/40 hover:bg-white dark:hover:bg-amber-900/70 font-medium transition-colors"
                  >
                    Open Firebase Rules
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setRulesBannerDismissed(true)}
                    aria-label="Dismiss rules notice"
                    className="p-1 rounded hover:bg-amber-200/60 dark:hover:bg-amber-800/60 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <main className="flex-1 p-4 lg:p-6 overflow-y-auto max-w-[1440px] w-full mx-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeSection}
                initial={{ opacity: 0, y: 10, scale: 0.996 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.998 }}
                transition={{ duration: 0.21, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeSection === 'dashboard' && (
                  <DashboardView
                    accounts={accounts}
                    gmailAccounts={gmailAccounts}
                    usMailAccounts={usMailAccounts}
                    authorizedIps={authorizedIps}
                    emailConnections={emailConnections}
                    advertisements={scopedAds}
                    ephemeralProfileTokens={ephemeralProfileTokens}
                    auditLogs={auditLogs}
                    ipAccessLogs={ipContext.logs.length > 0 ? ipContext.logs : ipAccessLogs}
                    canEdit={canEdit}
                    clientIp={ipContext.clientIp || undefined}
                    onNavigate={setActiveSection}
                    onRefreshWorkspace={async () => {
                      await refreshIpContext();
                    }}
                    onCreateCompleteAccount={handleCreateCompleteAccount}
                    onUpdateCompleteAccount={handleUpdateCompleteAccount}
                    onDeleteAccount={(account) =>
                      runAdminMutation(() =>
                        deleteAdvertiserAccount(account.id, user.uid, userEmail, account.accountCode)
                      )
                    }
                    onAutoPostStarterAd={handleAutoPostStarterAd}
                    onRevealCredential={handleRevealCredential}
                    onInspectInMegaAccounts={(accountId) => {
                      setInspectMegaAccountId(accountId);
                      setActiveSection('mega');
                    }}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'gmail' && (
                  <GmailAccountsView
                    gmailAccounts={gmailAccounts}
                    megaAccounts={accounts}
                    usMailAccounts={usMailAccounts}
                    emailConnections={scopedEmails}
                    googleAccessToken={googleAccessToken}
                    userEmail={userEmail}
                    canEdit={canEdit}
                    onReconnectGoogle={handleReconnectGmail}
                    onClearGoogleToken={handleClearGoogleToken}
                    onCreateOAuthConnection={(email) =>
                      runAdminMutation(async () => {
                        const liveToken = getCachedGoogleAccessToken();
                        await createEmailConnection(user.uid, userEmail, {
                          email,
                          provider: 'google_gmail_oauth',
                          connectionHealth: liveToken ? 'HEALTHY' : 'NEEDS_REAUTH',
                          verificationStatus: liveToken ? 'CONFIRMED' : 'PENDING',
                          confirmationMessageCount: 0,
                          environment: 'production',
                        });
                      })
                    }
                    onUpdateOAuthConnection={(id, updates) =>
                      runAdminMutation(() => updateEmailConnection(id, updates))
                    }
                    onCreateGmailAccount={(payload) =>
                      runAdminMutation(async () => {
                        const { password, ...rest } = payload;
                        let credentialId: string | undefined;
                        if (password?.trim()) {
                          credentialId = await sealAndSaveCredential('GMAIL', rest.email, password.trim());
                        }
                        return createGmailAccount(user.uid, userEmail, { ...rest, credentialId });
                      })
                    }
                    onUpdateGmailAccount={(id, updates) =>
                      runAdminMutation(async () => {
                        const { password, ...rest } = updates;
                        let credentialId = rest.credentialId;
                        if (password?.trim()) {
                          credentialId = await sealAndSaveCredential(
                            'GMAIL',
                            rest.email || id,
                            password.trim()
                          );
                        }
                        await updateGmailAccount(id, user.uid, userEmail, {
                          ...rest,
                          ...(credentialId ? { credentialId } : {}),
                        });
                      })
                    }
                    onDeleteGmailAccount={(id, emailLabel) =>
                      runAdminMutation(() => deleteGmailAccount(id, user.uid, userEmail, emailLabel))
                    }
                    onRevealCredential={handleRevealCredential}
                    onNotify={pushToast}
                  />
                )}

                {(activeSection === 'mega' || activeSection === 'accounts') && (
                  <MegaAccountsHubView
                    accounts={scopedAccounts}
                    gmailAccounts={gmailAccounts}
                    usMailAccounts={usMailAccounts}
                    authorizedIps={authorizedIps}
                    advertisements={scopedAds}
                    locations={scopedLocations}
                    auditLogs={auditLogs}
                    verifications={scopedVerifications}
                    canEdit={canEdit}
                    initialInspectAccountId={inspectMegaAccountId}
                    onConsumeInitialInspectAccount={() => setInspectMegaAccountId(null)}
                    onNavigate={setActiveSection}
                    onCreateAccount={(payload) =>
                      runAdminMutation(() => createAdvertiserAccount(user.uid, userEmail, payload))
                    }
                    onUpdateAccount={(id, updates) =>
                      runAdminMutation(() => updateAdvertiserAccount(id, user.uid, userEmail, updates))
                    }
                    onDeleteAccount={(id, accountCode) =>
                      runAdminMutation(() => deleteAdvertiserAccount(id, user.uid, userEmail, accountCode))
                    }
                    onReplaceDemoWithProduction={(onProgress) =>
                      runAdminMutation(() =>
                        replaceDemoSandboxWithProductionAccounts(user.uid, userEmail, accounts, onProgress)
                      )
                    }
                    onAutoPostAd={(payload) =>
                      runAdminMutation(() => createAdvertisement(user.uid, userEmail, payload))
                    }
                    onSaveProfileTokenCredential={(payload) =>
                      runAdminMutation(async () => {
                        await saveIntegrationCredential(user.uid, userEmail, payload);
                      })
                    }
                    onEditAd={
                      canEdit
                        ? (ad) => {
                            setPendingEditAdId(ad.id);
                            setActiveSection('advertisements');
                          }
                        : undefined
                    }
                    onCreateUsMail={(payload) =>
                      runAdminMutation(async () => {
                        const { password, ...rest } = payload;
                        let credentialId: string | undefined;
                        if (password?.trim()) {
                          credentialId = await sealAndSaveCredential('US_MAIL', rest.email, password.trim());
                        }
                        return createUsMailAccount(user.uid, userEmail, { ...rest, credentialId });
                      })
                    }
                    onUpdateUsMail={(id, updates) =>
                      runAdminMutation(async () => {
                        const { password, ...rest } = updates;
                        let credentialId = rest.credentialId;
                        if (password?.trim()) {
                          credentialId = await sealAndSaveCredential(
                            'US_MAIL',
                            rest.email || id,
                            password.trim()
                          );
                        }
                        await updateUsMailAccount(id, user.uid, userEmail, {
                          ...rest,
                          ...(credentialId ? { credentialId } : {}),
                        });
                      })
                    }
                    onDeleteUsMail={(id, emailLabel) =>
                      runAdminMutation(() => deleteUsMailAccount(id, user.uid, userEmail, emailLabel))
                    }
                    onRevealCredential={handleRevealCredential}
                    ephemeralProfileTokens={ephemeralProfileTokens}
                    onRegisterEphemeralToken={registerEphemeralToken}
                    onCopyFirestoreRules={handleCopyFirestoreRules}
                    firebaseRulesUrl={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/rules`}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'proxy_ip' && (
                  <ProxyIpView
                    authorizedIps={authorizedIps}
                    accounts={accounts}
                    gmailAccounts={gmailAccounts}
                    ipAccessLogs={ipAccessLogs}
                    serverIpLogs={ipContext.logs}
                    clientIp={ipContext.clientIp}
                    clientIpVersion={ipContext.ipVersion}
                    isCurrentIpAllowlisted={
                      ipContext.isAllowlisted ||
                      authorizedIps.some(
                        (ip) =>
                          ip.status === 'ACTIVE' &&
                          ip.ipAddress.toLowerCase() === ipContext.clientIp.toLowerCase()
                      )
                    }
                    enforcementMode={ipContext.enforcementMode}
                    canEdit={canEdit}
                    onRefreshContext={refreshIpContext}
                    onRegisterCurrentIp={handleRegisterCurrentIp}
                    onChangeEnforcementMode={handleChangeEnforcementMode}
                    onCreateIp={(payload) =>
                      runAdminMutation(async () => {
                        const { confirmSuspectIpOverride, ...restPayload } = payload;
                        const serverRes = await apiFetch<{
                          entry: { id: string; ipAddress: string; ipVersion: 'IPv4' | 'IPv6' };
                        }>('/api/ip-auth/allowlist', {
                          method: 'POST',
                          body: JSON.stringify({ ...restPayload, confirmSuspectIpOverride }),
                        });
                        const docId = await createAuthorizedIp(user.uid, userEmail, {
                          ...restPayload,
                          ipAddress: serverRes.entry.ipAddress,
                          ipVersion: serverRes.entry.ipVersion,
                        });
                        await refreshIpContext();
                        return docId;
                      })
                    }
                    onUpdateIp={(id, updates) =>
                      runAdminMutation(async () => {
                        const { confirmSuspectIpOverride, ...restUpdates } = updates;
                        const existing = authorizedIps.find((ip) => ip.id === id);
                        const targetIp = restUpdates.ipAddress ?? existing?.ipAddress ?? '';
                        const targetProxyLabel = restUpdates.proxyLabel ?? existing?.proxyLabel ?? 'Authorized IP';
                        let normalizedIp = restUpdates.ipAddress;
                        let normalizedVersion = restUpdates.ipVersion;
                        if (targetIp) {
                          const serverRes = await apiFetch<{
                            entry: { id: string; ipAddress: string; ipVersion: 'IPv4' | 'IPv6' };
                          }>('/api/ip-auth/allowlist', {
                            method: 'POST',
                            body: JSON.stringify({
                              id,
                              ...restUpdates,
                              ipAddress: targetIp,
                              proxyLabel: targetProxyLabel,
                              confirmSuspectIpOverride,
                            }),
                          });
                          normalizedIp = serverRes.entry.ipAddress;
                          normalizedVersion = serverRes.entry.ipVersion;
                        }
                        await updateAuthorizedIp(id, user.uid, userEmail, {
                          ...restUpdates,
                          ...(normalizedIp ? { ipAddress: normalizedIp } : {}),
                          ...(normalizedVersion ? { ipVersion: normalizedVersion } : {}),
                        });
                        await refreshIpContext();
                      })
                    }
                    onRevokeIp={(item) =>
                      runAdminMutation(async () => {
                        await apiFetch('/api/ip-auth/revoke', {
                          method: 'POST',
                          body: JSON.stringify({ id: item.id, ipAddress: item.ipAddress }),
                        });
                        await updateAuthorizedIp(item.id, user.uid, userEmail, {
                          ipAddress: item.ipAddress,
                          status: 'REVOKED',
                        });
                        await recordIpAccessLog(user.uid, {
                          ipAddress: item.ipAddress,
                          ipVersion: item.ipVersion,
                          actorEmail: userEmail,
                          outcome: 'IP_REVOKED',
                          reason: `Revoked authorization for ${item.ipAddress} (${item.proxyLabel}).`,
                          accountCode: item.associatedAccountLabel,
                        });
                        await refreshIpContext();
                        pushToast('IP Revoked', `${item.ipAddress} authorization revoked.`, 'warning');
                      })
                    }
                    onDeleteIp={(item) =>
                      runAdminMutation(async () => {
                        await apiFetchRaw(
                          `/api/ip-auth/allowlist/${encodeURIComponent(item.id)}?ip=${encodeURIComponent(item.ipAddress)}`,
                          {
                            method: 'DELETE',
                          }
                        );
                        await deleteAuthorizedIp(item.id, user.uid, userEmail, item.ipAddress);
                        await refreshIpContext();
                      })
                    }
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'verifications' && (
                  <VerificationManagementView
                    verifications={scopedVerifications}
                    accounts={scopedAccounts}
                    userEmail={userEmail}
                    canApprove={canApprove}
                    onCreateVerification={(payload) =>
                      runAdminMutation(() => createVerificationRecord(user.uid, userEmail, payload))
                    }
                    onUpdateVerification={(id, updates, actionLabel) =>
                      runAdminMutation(() =>
                        updateVerificationRecord(id, user.uid, userEmail, updates, actionLabel)
                      )
                    }
                    onNotifyAdmins={(title, message, severity) =>
                      runAdminMutation(() => addNotification(user.uid, title, message, severity))
                    }
                    onScheduleReminderTask={(payload) =>
                      runAdminMutation(async () => {
                        await createAutomationTask(user.uid, payload);
                      })
                    }
                    onNavigate={setActiveSection}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'integrations' && (
                  <IntegrationsView
                    canManage={canApprove}
                    onNavigate={setActiveSection}
                    onLogAdminAudit={(action, summary) =>
                      runAdminMutation(() =>
                        recordAuditLog(
                          user.uid,
                          user.uid,
                          userEmail,
                          action,
                          'integrations',
                          'external_providers',
                          summary
                        )
                      )
                    }
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'emails' && (
                  <EmailConnectionsView
                    connections={scopedEmails}
                    googleAccessToken={googleAccessToken}
                    userEmail={userEmail}
                    onReconnectGoogle={handleReconnectGmail}
                    onClearGoogleToken={handleClearGoogleToken}
                    onCreateConnection={(email) =>
                      runAdminMutation(async () => {
                        const liveToken = getCachedGoogleAccessToken();
                        await createEmailConnection(user.uid, userEmail, {
                          email,
                          provider: 'google_gmail_oauth',
                          connectionHealth: liveToken ? 'HEALTHY' : 'NEEDS_REAUTH',
                          verificationStatus: liveToken ? 'CONFIRMED' : 'PENDING',
                          confirmationMessageCount: 0,
                          environment: envFilter === 'demo_sandbox' ? 'demo_sandbox' : 'production',
                        });
                      })
                    }
                    onUpdateConnection={(id, updates) =>
                      runAdminMutation(() => updateEmailConnection(id, updates))
                    }
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'advertisements' && (
                  <AdvertisementsView
                    advertisements={scopedAds}
                    templates={templates}
                    accounts={scopedAccounts}
                    approvalRequests={scopedApprovals}
                    verifications={scopedVerifications}
                    userEmail={userEmail}
                    canApprove={canApprove}
                    initialEditAdId={pendingEditAdId}
                    onConsumeInitialEditAd={() => setPendingEditAdId(null)}
                    onCreateAd={(payload) =>
                      runAdminMutation(() => createAdvertisement(user.uid, userEmail, payload))
                    }
                    onUpdateAd={(id, updates) =>
                      runAdminMutation(() => updateAdvertisement(id, user.uid, userEmail, updates))
                    }
                    onDeleteAd={(id) =>
                      runAdminMutation(() => deleteAdvertisement(id, user.uid, userEmail))
                    }
                    onCreateTemplate={(payload) =>
                      runAdminMutation(async () => {
                        await createTemplate(user.uid, payload);
                      })
                    }
                    onSubmitApproval={(payload) =>
                      runAdminMutation(async () => {
                        await submitApprovalRequest(user.uid, userEmail, payload);
                        await addNotification(
                          user.uid,
                          'Approval Checkpoint Created',
                          `${payload.targetTitle} (${payload.accountCode}) awaits administrator approval.`,
                          'info'
                        );
                      })
                    }
                    onNavigateToVerifications={() => setActiveSection('verifications')}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'campaigns' && (
                  <CampaignsView
                    advertisements={scopedAds}
                    locations={scopedLocations}
                    accounts={scopedAccounts}
                    approvalRequests={scopedApprovals}
                    verifications={scopedVerifications}
                    userEmail={userEmail}
                    canApprove={canApprove}
                    onResolveApproval={(request, decision, notes, evidence) =>
                      runAdminMutation(async () => {
                        await resolveApprovalRequest(request.id, user.uid, userEmail, decision, notes, evidence);
                        if (request.requestType === 'PUBLISH_AD' && request.targetId) {
                          await updateAdvertisement(request.targetId, user.uid, userEmail, {
                            status: decision === 'APPROVED' ? 'MANUAL_PUBLISH_REQUIRED' : 'REJECTED',
                          });
                        }
                      })
                    }
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'locations' && (
                  <USLocationsView
                    mapsApiKey={effectiveMapsKey}
                    locations={scopedLocations}
                    advertisements={scopedAds}
                    onAssignLocation={(payload) =>
                      runAdminMutation(async () => {
                        await createAdLocation(user.uid, userEmail, payload);
                      })
                    }
                    onDeleteLocation={(id) => runAdminMutation(() => deleteAdLocation(id))}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'automation_dashboard' && (
                  <AutomationDashboardView
                    workflows={automationWorkflows}
                    executions={automationExecutions}
                    accounts={accounts}
                    gmailAccounts={gmailAccounts}
                    advertisements={scopedAds}
                    ephemeralProfileTokens={ephemeralProfileTokens}
                    googleAccessToken={googleAccessToken}
                    userEmail={userEmail}
                    canEdit={canEdit}
                    onReconnectGoogle={handleReconnectGmail}
                    onCreateWorkflow={(payload) =>
                      runAdminMutation(() => createAutomationWorkflow(user.uid, userEmail, payload))
                    }
                    onUpdateWorkflow={(id, updates) =>
                      runAdminMutation(() => updateAutomationWorkflow(id, user.uid, userEmail, updates))
                    }
                    onDeleteWorkflow={(id) =>
                      runAdminMutation(() => deleteAutomationWorkflow(id))
                    }
                    onRecordExecution={(payload) =>
                      runAdminMutation(() => recordAutomationExecution(user.uid, payload))
                    }
                    onCreateAccount={(payload) =>
                      runAdminMutation(() => createAdvertiserAccount(user.uid, userEmail, payload))
                    }
                    onCreateGmailAccount={(payload) =>
                      runAdminMutation(() => createGmailAccount(user.uid, userEmail, payload))
                    }
                    onCreateAuthorizedIp={(payload) =>
                      runAdminMutation(() => createAuthorizedIp(user.uid, userEmail, payload))
                    }
                    onSaveProfileTokenCredential={(payload) =>
                      runAdminMutation(async () => {
                        await saveIntegrationCredential(user.uid, userEmail, payload);
                      })
                    }
                    onRegisterEphemeralToken={registerEphemeralToken}
                    onAutoPostAd={(payload) =>
                      runAdminMutation(() => createAdvertisement(user.uid, userEmail, payload))
                    }
                    onSubmitApproval={(payload) =>
                      runAdminMutation(async () => {
                        await submitApprovalRequest(user.uid, userEmail, payload);
                        await addNotification(
                          user.uid,
                          'Approval Checkpoint Created',
                          `${payload.targetTitle} (${payload.accountCode}) awaits administrator approval.`,
                          'info'
                        );
                      })
                    }
                    onNavigate={setActiveSection}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'automation' && (
                  <AutomationView
                    tasks={scopedTasks}
                    logs={scopedLogs}
                    onCreateTask={(payload) =>
                      runAdminMutation(async () => {
                        await createAutomationTask(user.uid, payload);
                      })
                    }
                    onUpdateTask={(id, updates) => runAdminMutation(() => updateAutomationTask(id, updates))}
                    onAppendLog={(payload) => runAdminMutation(() => appendAutomationLog(user.uid, payload))}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'tokens' && (
                  <TokenManagementView
                    credentials={credentials}
                    tokenRevocations={tokenRevocations}
                    tokenUsageLogs={tokenUsageLogs}
                    canEdit={canEdit}
                    integrationsStatus={integrationsStatus}
                    onCreateTokenRecord={(payload) =>
                      runAdminMutation(async () => {
                        await saveIntegrationCredential(user.uid, userEmail, payload);
                      })
                    }
                    onUpdateTokenRecord={(id, updates, actionLabel) =>
                      runAdminMutation(() =>
                        updateIntegrationCredential(id, user.uid, userEmail, updates, actionLabel)
                      )
                    }
                    onRevokeTokenWithRecord={(cred, reason) =>
                      runAdminMutation(async () => {
                        const revokedAt = new Date().toISOString();
                        await updateIntegrationCredential(
                          cred.id,
                          user.uid,
                          userEmail,
                          {
                            status: 'REVOKED',
                            health: 'REVOKED',
                            revokedAt,
                            revocationReason: reason,
                          },
                          'REVOKE_TOKEN'
                        );
                        await recordTokenRevocation(user.uid, {
                          tokenId: cred.id,
                          tokenLabel: cred.label,
                          tokenPrefix: cred.tokenPrefix,
                          revokedByEmail: userEmail,
                          reason,
                          revokedAt,
                        });
                      })
                    }
                    onLogTokenVerification={(cred, res, scopeChecked) =>
                      runAdminMutation(async () => {
                        const now = new Date().toISOString();
                        await recordTokenUsageLog(user.uid, {
                          tokenId: cred.id,
                          tokenLabel: cred.label,
                          action: 'VERIFY_TOKEN',
                          outcome: res.outcome,
                          actorEmail: userEmail,
                          scopeChecked,
                          clientIp: ipContext.clientIp || undefined,
                          details: res.reason,
                          recordedAt: now,
                        });
                        if (res.valid) {
                          await updateIntegrationCredential(
                            cred.id,
                            user.uid,
                            userEmail,
                            {
                              lastUsedAt: now,
                              usageCount: (cred.usageCount || 0) + 1,
                            },
                            'USE_TOKEN'
                          );
                        }
                      })
                    }
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'logs' && (
                  <ActivityLogsView
                    auditLogs={auditLogs}
                    ipAccessLogs={ipAccessLogs}
                    serverIpLogs={ipContext.logs}
                    notifications={notifications}
                    onMarkNotificationRead={(id) => runAdminMutation(() => markNotificationRead(id))}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'reports' && (
                  <ReportsView
                    accounts={scopedAccounts}
                    advertisements={scopedAds}
                    locations={scopedLocations}
                    approvals={scopedApprovals}
                    auditLogs={auditLogs}
                    verifications={scopedVerifications}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'settings' && (
                  <SettingsView
                    currentUserProfile={currentUserProfile}
                    userEmail={userEmail}
                    users={users}
                    isSuperAdmin={isAuthorizedAdmin}
                    theme={theme}
                    clientIp={ipContext.clientIp || undefined}
                    enforcementMode={ipContext.enforcementMode}
                    vaultStatus={ipContext.vaultStatus}
                    gmailOAuthConnected={Boolean(googleAccessToken)}
                    lastSignInTime={user?.metadata?.lastSignInTime || null}
                    alertPrefs={alertPrefs}
                    onUpdateAlertPrefs={handleUpdateAlertPrefs}
                    onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                    onUpdateUserRole={(targetUid, role, status) =>
                      runAdminMutation(() => updateUserRole(targetUid, user.uid, userEmail, role, status))
                    }
                    onChangeEnforcementMode={handleChangeEnforcementMode}
                    onClearGoogleToken={handleClearGoogleToken}
                    onSignOut={() => setLogoutConfirmOpen(true)}
                    onNavigate={setActiveSection}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'help' && (
                  <HelpSupportView
                    projectId={firebaseConfig.projectId}
                    vaultConfigured={Boolean(ipContext.vaultStatus?.configured)}
                    onCopyFirestoreRules={handleCopyFirestoreRules}
                    onOpenRulesModal={() => setRulesModalOpen(true)}
                    onNavigate={setActiveSection}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {rulesModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRulesModalOpen(false);
          }}
        >
          <div className="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Firestore Security Rules ({firebaseConfig.projectId})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Copy everything below, sign into Firebase Console as the project owner, paste into Firestore &rarr; Rules, and click Publish.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRulesModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close rules viewer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex-1 min-h-0 flex flex-col">
              <textarea
                readOnly
                value={firestoreRulesSource}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full flex-1 min-h-[320px] p-3 font-mono text-[11px] leading-relaxed rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 resize-none"
                aria-label="Firestore security rules text"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <a
                href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/rules`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Open Firebase Console Rules
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyFirestoreRules()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white cursor-pointer"
                >
                  {rulesCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {rulesCopied ? 'Copied' : 'Copy Rules'}
                </button>
                <button
                  type="button"
                  onClick={() => setRulesModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Sign Out of MegaManager?"
        description="You will be signed out of the current session. Unsaved drafts will not be kept."
        confirmLabel="Logout"
        destructive
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          void signOutUser();
        }}
      />

      <SecurityAlertCenter
        open={securityAlertsOpen}
        alerts={securityAlerts}
        unacknowledgedCount={unacknowledgedAlertCount}
        prefs={alertPrefs}
        onUpdatePrefs={handleUpdateAlertPrefs}
        onClose={() => setSecurityAlertsOpen(false)}
        onAcknowledgeAll={() => {
          setAcknowledgedAlertKeys(new Set(securityAlerts.map((a) => a.key)));
        }}
        onNavigate={(section) => {
          setSecurityAlertsOpen(false);
          setActiveSection(section);
        }}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <MegaManagerShell />
      </MotionConfig>
    </ErrorBoundary>
  );
}
