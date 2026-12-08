import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { MotionConfig, AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';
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
          await ensureUserProfile(nextUser.uid, nextUser.email, nextUser.displayName || '');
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
  const isBootstrappedAdmin = userEmail.toLowerCase() === 'clintonweisei02@gmail.com';

  // Firestore Real-time Subscriptions
  useEffect(() => {
    if (!user) return;
    const ownerId = user.uid;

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
      subscribeCollection<UserProfile>('users', ownerId, isBootstrappedAdmin, setUsers, handleCollectionError('users')),
      subscribeCollection<AdvertiserAccount>(
        'advertiser_accounts',
        ownerId,
        isBootstrappedAdmin,
        setAccounts,
        handleCollectionError('advertiser_accounts')
      ),
      subscribeCollection<EmailConnection>(
        'email_connections',
        ownerId,
        isBootstrappedAdmin,
        setEmailConnections,
        handleCollectionError('email_connections')
      ),
      subscribeCollection<Advertisement>(
        'advertisements',
        ownerId,
        isBootstrappedAdmin,
        setAdvertisements,
        handleCollectionError('advertisements')
      ),
      subscribeCollection<AdvertisementTemplate>(
        'advertisement_templates',
        ownerId,
        isBootstrappedAdmin,
        setTemplates,
        handleCollectionError('advertisement_templates')
      ),
      subscribeCollection<AdvertisementLocation>(
        'advertisement_locations',
        ownerId,
        isBootstrappedAdmin,
        setLocations,
        handleCollectionError('advertisement_locations')
      ),
      subscribeCollection<AutomationTask>(
        'automation_tasks',
        ownerId,
        isBootstrappedAdmin,
        setAutomationTasks,
        handleCollectionError('automation_tasks')
      ),
      subscribeCollection<AutomationLog>(
        'automation_logs',
        ownerId,
        isBootstrappedAdmin,
        setAutomationLogs,
        handleCollectionError('automation_logs')
      ),
      subscribeCollection<IntegrationCredential>(
        'integration_credentials',
        ownerId,
        isBootstrappedAdmin,
        setCredentials,
        handleCollectionError('integration_credentials')
      ),
      subscribeCollection<ApprovalRequest>(
        'approval_requests',
        ownerId,
        isBootstrappedAdmin,
        setApprovalRequests,
        handleCollectionError('approval_requests')
      ),
      subscribeCollection<AuditLog>(
        'audit_logs',
        ownerId,
        isBootstrappedAdmin,
        setAuditLogs,
        handleCollectionError('audit_logs')
      ),
      subscribeCollection<NotificationItem>(
        'notifications',
        ownerId,
        isBootstrappedAdmin,
        setNotifications,
        handleCollectionError('notifications')
      ),
      subscribeCollection<VerificationRecord>(
        'verification_records',
        ownerId,
        isBootstrappedAdmin,
        setVerifications,
        handleCollectionError('verification_records')
      ),
    ];

    return () => {
      for (const u of unsubs) u();
    };
  }, [user, isBootstrappedAdmin, pushToast]);

  const currentUserProfile = useMemo(
    () => users.find((u) => u.uid === user?.uid) || null,
    [users, user]
  );

  const effectiveRole = isBootstrappedAdmin
    ? 'super_admin'
    : currentUserProfile?.role || 'reviewer';

  const canApprove = effectiveRole === 'super_admin' || effectiveRole === 'admin';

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
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">Initializing MegaManager workspace...</p>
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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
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
            userRole={effectiveRole}
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            siteMetrics={{ totalVisitors: 0, totalViews: 0 }}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            onSignOut={() => void signOutUser()}
          />

          <main className="flex-1 p-4 lg:p-6 overflow-y-auto max-w-[1440px] w-full mx-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeSection}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeSection === 'accounts' && (
                  <AccountsView
                    accounts={scopedAccounts}
                    advertisements={scopedAds}
                    locations={scopedLocations}
                    auditLogs={auditLogs}
                    verifications={scopedVerifications}
                    onCreateAccount={(payload) => createAdvertiserAccount(user.uid, userEmail, payload)}
                    onUpdateAccount={async (id, updates) => {
                      await updateAdvertiserAccount(id, user.uid, userEmail, updates);
                    }}
                    onDeleteAccount={async (id, accountCode) => {
                      await deleteAdvertiserAccount(id, user.uid, userEmail, accountCode);
                    }}
                    onAutoPostAd={(payload) => createAdvertisement(user.uid, userEmail, payload)}
                    onSaveProfileTokenCredential={async (payload) => {
                      await saveIntegrationCredential(user.uid, userEmail, payload);
                    }}
                    onEditAd={(ad) => {
                      setPendingEditAdId(ad.id);
                      setActiveSection('advertisements');
                    }}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'verifications' && (
                  <VerificationManagementView
                    verifications={scopedVerifications}
                    accounts={scopedAccounts}
                    userEmail={userEmail}
                    canApprove={canApprove}
                    onCreateVerification={(payload) => createVerificationRecord(user.uid, userEmail, payload)}
                    onUpdateVerification={(id, updates, actionLabel) =>
                      updateVerificationRecord(id, user.uid, userEmail, updates, actionLabel)
                    }
                    onNotifyAdmins={async (title, message, severity) => {
                      await addNotification(user.uid, title, message, severity);
                    }}
                    onScheduleReminderTask={async (payload) => {
                      await createAutomationTask(user.uid, payload);
                    }}
                    onNavigate={setActiveSection}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'integrations' && (
                  <IntegrationsView
                    canManage={canApprove}
                    onNavigate={setActiveSection}
                    onLogAdminAudit={async (action, summary) => {
                      await recordAuditLog(
                        user.uid,
                        user.uid,
                        userEmail,
                        action,
                        'integrations',
                        'external_providers',
                        summary
                      );
                    }}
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
                    onCreateConnection={async (email) => {
                      const liveToken = getCachedGoogleAccessToken();
                      await createEmailConnection(user.uid, userEmail, {
                        email,
                        provider: 'google_gmail_oauth',
                        connectionHealth: liveToken ? 'HEALTHY' : 'NEEDS_REAUTH',
                        verificationStatus: liveToken ? 'CONFIRMED' : 'PENDING',
                        confirmationMessageCount: 0,
                        environment: envFilter === 'demo_sandbox' ? 'demo_sandbox' : 'production',
                      });
                    }}
                    onUpdateConnection={updateEmailConnection}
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
                    onCreateAd={(payload) => createAdvertisement(user.uid, userEmail, payload)}
                    onUpdateAd={(id, updates) => updateAdvertisement(id, user.uid, userEmail, updates)}
                    onDeleteAd={(id) => deleteAdvertisement(id, user.uid, userEmail)}
                    onCreateTemplate={async (payload) => {
                      await createTemplate(user.uid, payload);
                    }}
                    onSubmitApproval={async (payload) => {
                      await submitApprovalRequest(user.uid, userEmail, payload);
                      await addNotification(
                        user.uid,
                        'Approval Checkpoint Created',
                        `${payload.targetTitle} (${payload.accountCode}) awaits administrator approval.`,
                        'info'
                      );
                    }}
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
                    onResolveApproval={async (request, decision, notes, evidence) => {
                      await resolveApprovalRequest(request.id, user.uid, userEmail, decision, notes, evidence);
                      if (request.requestType === 'PUBLISH_AD' && request.targetId) {
                        await updateAdvertisement(request.targetId, user.uid, userEmail, {
                          status: decision === 'APPROVED' ? 'MANUAL_PUBLISH_REQUIRED' : 'REJECTED',
                        });
                      }
                    }}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'locations' && (
                  <USLocationsView
                    mapsApiKey={effectiveMapsKey}
                    locations={scopedLocations}
                    advertisements={scopedAds}
                    onAssignLocation={async (payload) => {
                      await createAdLocation(user.uid, userEmail, payload);
                    }}
                    onDeleteLocation={deleteAdLocation}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'automation' && (
                  <AutomationView
                    tasks={scopedTasks}
                    logs={scopedLogs}
                    onCreateTask={async (payload) => {
                      await createAutomationTask(user.uid, payload);
                    }}
                    onUpdateTask={updateAutomationTask}
                    onAppendLog={async (payload) => {
                      await appendAutomationLog(user.uid, payload);
                    }}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'tokens' && (
                  <TokenManagementView
                    credentials={credentials}
                    integrationsStatus={integrationsStatus}
                    onCreateTokenRecord={async (payload) => {
                      await saveIntegrationCredential(user.uid, userEmail, payload);
                    }}
                    onUpdateTokenRecord={async (id, updates, actionLabel) => {
                      await updateIntegrationCredential(id, user.uid, userEmail, updates, actionLabel);
                    }}
                    onNotify={pushToast}
                  />
                )}

                {activeSection === 'logs' && (
                  <ActivityLogsView
                    auditLogs={auditLogs}
                    notifications={notifications}
                    onMarkNotificationRead={markNotificationRead}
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
                    users={users}
                    isSuperAdmin={effectiveRole === 'super_admin'}
                    theme={theme}
                    onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                    onUpdateUserRole={(targetUid, role, status) =>
                      updateUserRole(targetUid, user.uid, userEmail, role, status)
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
