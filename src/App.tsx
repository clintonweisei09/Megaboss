import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, Copy, ExternalLink, Lock, X } from 'lucide-react';
import firebaseConfig from '../firebase-applet-config.json';
import firestoreRulesSource from '../firestore.rules?raw';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGateScreen } from './components/GoogleSignInButton.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { ToastContainer, type ToastMessage } from './components/ToastContainer.tsx';
import { AccountsView } from './components/AccountsView.tsx';
import { EmailConnectionsView } from './components/EmailConnectionsView.tsx';
import { AdvertisementsView } from './components/AdvertisementsView.tsx';
import { CampaignsView } from './components/CampaignsView.tsx';
import { USLocationsView } from './components/USLocationsView.tsx';
import { AutomationView } from './components/AutomationView.tsx';
import { TokenManagementView } from './components/TokenManagementView.tsx';
import { ActivityLogsView } from './components/ActivityLogsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { VerificationManagementView } from './components/VerificationManagementView.tsx';
import { IntegrationsView } from './components/IntegrationsView.tsx';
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
  createAutomationTask,
  createEmailConnection,
  createTemplate,
  deleteAdLocation,
  deleteAdvertisement,
  deleteAdvertiserAccount,
  ensureUserProfile,
  markNotificationRead,
  replaceDemoSandboxWithProductionAccounts,
  resolveApprovalRequest,
  saveIntegrationCredential,
  submitApprovalRequest,
  subscribeCollection,
  updateAdvertisement,
  updateAdvertiserAccount,
  updateAutomationTask,
  updateEmailConnection,
  updateIntegrationCredential,
  updateUserRole,
  createVerificationRecord,
  updateVerificationRecord,
  recordAuditLog,
} from './lib/firestoreService.ts';
import { filterByEnvironment } from './lib/csvUtils.ts';
import { apiFetch, isApiBackendConfigured } from './lib/apiClient.ts';
import {
  ADMIN_ONLY_ERROR_MESSAGE,
  AUTHORIZED_ADMIN_EMAIL,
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
  AutomationLog,
  AutomationTask,
  EmailConnection,
  EnvironmentMode,
  IntegrationCredential,
  NavSection,
  NotificationItem,
  UserProfile,
  VerificationRecord,
} from './types/megamanager.ts';

function MegaManagerShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('accounts');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [envFilter] = useState<'all' | EnvironmentMode>('all');
  const [pendingEditAdId, setPendingEditAdId] = useState<string | null>(null);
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
  const listenerErrorsRef = useRef<Set<string>>(new Set());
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

  // Firestore Collections State
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [accounts, setAccounts] = useState<AdvertiserAccount[]>([]);
  const [emailConnections, setEmailConnections] = useState<EmailConnection[]>([]);
  const [advertisements, setAdvertisements] = useState<Advertisement[]>([]);
  const [templates, setTemplates] = useState<AdvertisementTemplate[]>([]);
  const [locations, setLocations] = useState<AdvertisementLocation[]>([]);
  const [automationTasks, setAutomationTasks] = useState<AutomationTask[]>([]);
  const [automationLogs, setAutomationLogs] = useState<AutomationLog[]>([]);
  const [credentials, setCredentials] = useState<IntegrationCredential[]>([]);
  const [approvalRequests, setApprovalRequests] = useState<ApprovalRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [verifications, setVerifications] = useState<VerificationRecord[]>([]);

  const pushToast = useCallback(
    (title: string, description: string, type: ToastMessage['type'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, type }]);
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

  // Listen to Google Maps Demo Quota Event (Tier 1 & Tier 2)
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Auth subscription & server integration status
  useEffect(() => {
    const unsub = subscribeAuthState(async (nextUser, token) => {
      setUser(nextUser);
      setGoogleAccessToken(token);
      setAuthReady(true);

      if (nextUser && nextUser.email) {
        try {
          await testConnection();
          const profileRes = await ensureUserProfile(nextUser.uid, nextUser.email, nextUser.displayName || '');
          if (profileRes.rulesPublishRequired) {
            setRulesSyncRequired(true);
          }
          if (isApiBackendConfigured()) {
            const status = await apiFetch<{
              geminiConfigured: boolean;
              mapsConfigured: boolean;
              mapsBrowserKey: string;
              gmailOAuthSupported: boolean;
            }>('/api/integrations/status');
            setIntegrationsStatus({
              geminiConfigured: status.geminiConfigured,
              mapsConfigured: status.mapsConfigured || Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
              mapsBrowserKey: status.mapsBrowserKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '',
              gmailOAuthSupported: status.gmailOAuthSupported,
            });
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
  const isBootstrappedAdmin = isAuthorizedAdmin;

  // Firestore Real-time Subscriptions
  useEffect(() => {
    if (!user) return;
    const ownerId = user.uid;

    listenerErrorsRef.current.clear();
    setRulesSyncRequired(false);
    setRulesBannerDismissed(false);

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
    ];

    return () => {
      for (const u of unsubs) u();
    };
  }, [user, isBootstrappedAdmin, pushToast]);

  const handleCopyFirestoreRules = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(firestoreRulesSource);
      setRulesCopied(true);
      pushToast(
        'Firestore Rules Copied',
        'Paste them into Firebase Console > Firestore > Rules and click Publish, then refresh.',
        'success'
      );
      setTimeout(() => setRulesCopied(false), 3000);
    } catch {
      pushToast(
        'Copy Unavailable',
        'Open firestore.rules in the project files to copy and publish in Firebase Console.',
        'warning'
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

  // Environment-scoped collections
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

  const pendingApprovalCount = scopedApprovals.filter((r) => r.status === 'PENDING').length;
  const pendingVerificationCount = scopedVerifications.filter(
    (v) => v.status === 'PENDING' || v.status === 'CONFIGURATION_REQUIRED' || v.status === 'EXPIRED'
  ).length;
  const unreadNotifications = notifications.filter((n) => !n.read).length;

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
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 shadow-sm flex items-center justify-center">
            <span className="w-4 h-4 rounded-full border-2 border-white/35 border-t-white animate-spin" />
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
      />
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
          pendingApprovalCount={pendingApprovalCount}
          pendingVerificationCount={pendingVerificationCount}
          unreadNotifications={unreadNotifications}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <TopBar
            activeSection={activeSection}
            userEmail={userEmail}
            userRole={roleDisplayLabel}
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            siteMetrics={{ totalVisitors: 0, totalViews: 0 }}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            onSignOut={() => void signOutUser()}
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
                    Copy and publish <span className="font-mono">firestore.rules</span> once to enable workspace-wide
                    admin reads and profile edits (including phone numbers &amp; profile photos) for{' '}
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
                {activeSection === 'accounts' && (
                  <AccountsView
                    accounts={scopedAccounts}
                    advertisements={scopedAds}
                    locations={scopedLocations}
                    auditLogs={auditLogs}
                    verifications={scopedVerifications}
                    canEdit={canEdit}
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
                    onCopyFirestoreRules={handleCopyFirestoreRules}
                    firebaseRulesUrl={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/rules`}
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
                      runAdminMutation(() => updateVerificationRecord(id, user.uid, userEmail, updates, actionLabel))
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
                    integrationsStatus={integrationsStatus}
                    onCreateTokenRecord={(payload) =>
                      runAdminMutation(async () => {
                        await saveIntegrationCredential(user.uid, userEmail, payload);
                      })
                    }
                    onUpdateTokenRecord={(id, updates, actionLabel) =>
                      runAdminMutation(() => updateIntegrationCredential(id, user.uid, userEmail, updates, actionLabel))
                    }
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'logs' && (
                  <ActivityLogsView
                    auditLogs={auditLogs}
                    notifications={notifications}
                    onMarkNotificationRead={(id) => runAdminMutation(() => markNotificationRead(id))}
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
                    onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                    onUpdateUserRole={(targetUid, role, status) =>
                      runAdminMutation(() => updateUserRole(targetUid, user.uid, userEmail, role, status))
                    }
                    onNotify={pushToast}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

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
