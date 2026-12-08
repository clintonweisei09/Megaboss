import { useEffect, useState } from 'react';
import {
  Plug,
  RefreshCw,
  Phone,
  ShieldCheck,
  UserCheck,
  FileCheck2,
  ExternalLink,
  Power,
  Activity,
  ChevronDown,
  ChevronUp,
  Lock,
} from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { apiFetch } from '../lib/apiClient.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type {
  IntegrationCategory,
  IntegrationOverviewItem,
  IntegrationsOverviewResponse,
  NavSection,
} from '../types/megamanager.ts';

interface IntegrationsViewProps {
  canManage: boolean;
  onNavigate: (section: NavSection) => void;
  onLogAdminAudit: (action: string, summary: string) => Promise<void>;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const CATEGORY_ICONS: Record<IntegrationCategory, typeof Phone> = {
  SMS_OTP: Phone,
  AGE_VERIFICATION: ShieldCheck,
  IDENTITY: UserCheck,
  KYC: FileCheck2,
};

const CONFIG_STATUS_TEXT: Record<IntegrationOverviewItem['configurationStatus'], string> = {
  NOT_CONFIGURED: 'Not Configured (Optional)',
  PARTIAL: 'Partial Configuration',
  CONFIGURED: 'Configured on Server',
};

export function IntegrationsView({
  canManage,
  onNavigate,
  onLogAdminAudit,
  onNotify,
}: IntegrationsViewProps) {
  const [integrations, setIntegrations] = useState<IntegrationOverviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyCategory, setBusyCategory] = useState<IntegrationCategory | null>(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [expandedInstructions, setExpandedInstructions] = useState<Record<IntegrationCategory, boolean>>({
    SMS_OTP: true,
    AGE_VERIFICATION: true,
    IDENTITY: false,
    KYC: false,
  });

  const loadIntegrations = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<IntegrationsOverviewResponse>('/api/integrations');
      setIntegrations(res.integrations || []);
    } catch (err) {
      onNotify(
        'Integration Refresh Failed',
        err instanceof Error ? err.message : 'Unable to fetch optional integration status.',
        'warning'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadIntegrations();
  }, []);

  const handleToggleIntegration = async (item: IntegrationOverviewItem) => {
    if (!canManage) {
      onNotify('Administrator Required', 'Only admin or super_admin operators can toggle integrations.', 'warning');
      return;
    }
    setBusyCategory(item.category);
    const nextEnabled = !item.enabled;
    try {
      const res = await apiFetch<{ integration: IntegrationOverviewItem }>(
        `/api/integrations/${encodeURIComponent(item.category)}/toggle`,
        {
          method: 'POST',
          body: JSON.stringify({ enabled: nextEnabled }),
        }
      );
      setIntegrations((prev) =>
        prev.map((curr) => (curr.category === item.category ? res.integration : curr))
      );
      await onLogAdminAudit(
        nextEnabled ? 'ENABLE_INTEGRATION' : 'DISABLE_INTEGRATION',
        `${nextEnabled ? 'Enabled' : 'Disabled'} ${item.title} (${res.integration.connectionStatus}).`
      );
      onNotify(
        nextEnabled ? 'Integration Enabled' : 'Integration Disabled',
        `${item.providerName} is now ${res.integration.connectionStatus.replace(/_/g, ' ')}.`,
        'info'
      );
    } catch (err) {
      onNotify(
        'Toggle Failed',
        err instanceof Error ? err.message : 'Unable to update integration state.',
        'error'
      );
    } finally {
      setBusyCategory(null);
    }
  };

  const handleCheckConnection = async (category: IntegrationCategory) => {
    if (!canManage) {
      onNotify('Administrator Required', 'Only admin or super_admin operators can run connection checks.', 'warning');
      return;
    }
    setBusyCategory(category);
    try {
      const res = await apiFetch<{ integration: IntegrationOverviewItem }>(
        `/api/integrations/${encodeURIComponent(category)}/check`,
        { method: 'POST' }
      );
      setIntegrations((prev) =>
        prev.map((curr) => (curr.category === category ? res.integration : curr))
      );
      await onLogAdminAudit(
        'CHECK_INTEGRATION',
        `Checked ${res.integration.title}: ${res.integration.connectionStatus}.`
      );
      onNotify(
        `${res.integration.providerName}: ${res.integration.connectionStatus.replace(/_/g, ' ')}`,
        res.integration.lastCheckMessage,
        res.integration.connectionStatus === 'CONNECTED'
          ? 'success'
          : res.integration.connectionStatus === 'CONNECTION_FAILED'
          ? 'error'
          : 'info'
      );
    } catch (err) {
      onNotify(
        'Connection Check Error',
        err instanceof Error ? err.message : 'Unable to test integration connection.',
        'error'
      );
    } finally {
      setBusyCategory(null);
    }
  };

  const handleCheckAll = async () => {
    if (!canManage) {
      onNotify('Administrator Required', 'Only admin or super_admin operators can test connections.', 'warning');
      return;
    }
    setCheckingAll(true);
    try {
      const updated: IntegrationOverviewItem[] = [];
      for (const item of integrations) {
        const res = await apiFetch<{ integration: IntegrationOverviewItem }>(
          `/api/integrations/${encodeURIComponent(item.category)}/check`,
          { method: 'POST' }
        );
        updated.push(res.integration);
      }
      if (updated.length > 0) setIntegrations(updated);
      onNotify('All Integrations Checked', 'Updated live connection check timestamps across all 4 providers.', 'info');
    } catch (err) {
      onNotify('Batch Check Failed', err instanceof Error ? err.message : 'Could not complete connection checks.', 'warning');
    } finally {
      setCheckingAll(false);
    }
  };

  const connectedCount = integrations.filter((i) => i.connectionStatus === 'CONNECTED').length;
  const notConfiguredCount = integrations.filter(
    (i) => i.connectionStatus === 'NOT_CONFIGURED' || i.connectionStatus === 'CONFIGURATION_REQUIRED'
  ).length;
  const disabledCount = integrations.filter((i) => i.connectionStatus === 'DISABLED').length;
  const failedCount = integrations.filter((i) => i.connectionStatus === 'CONNECTION_FAILED').length;

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Administration · Integrations"
        title="External Verification Integrations"
        description="Optional server-side provider management for SMS OTP, AgeSmart.eu, Identity, and KYC verification. MegaManager operates normally when third-party credentials are omitted."
        icon={Plug}
        stats={[
          {
            label: 'Connected Providers',
            value: connectedCount,
            hint: 'Live server keys active',
            tone: connectedCount > 0 ? 'emerald' : 'default',
          },
          {
            label: 'Not Configured',
            value: notConfiguredCount,
            hint: 'Optional during development',
            tone: 'blue',
          },
          {
            label: 'Disabled',
            value: disabledCount,
            hint: 'Turned off by admin',
          },
          {
            label: 'Connection Failed',
            value: failedCount,
            hint: 'Needs endpoint/key review',
            tone: failedCount > 0 ? 'red' : 'default',
          },
        ]}
        actions={[
          {
            label: checkingAll ? 'Checking All...' : 'Test All Connections',
            icon: RefreshCw,
            onClick: () => void handleCheckAll(),
            disabled: checkingAll || loading || !canManage,
            variant: 'primary',
          },
          {
            label: 'Verification Workflows',
            icon: ShieldCheck,
            onClick: () => onNavigate('verifications'),
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'Optional Initialization',
            description: 'Missing third-party API variables never block startup, database operations, or core ad workflows.',
          },
          {
            step: '02',
            title: 'Server-Only Credentials',
            description: 'Add provider secrets in server environment settings when ready; secrets never enter browser code.',
          },
          {
            step: '03',
            title: 'Admin Governance',
            description: 'Enable or disable providers anytime and audit connection checks in real time.',
          },
        ]}
      />

      {/* Four Integration Category Cards */}
      {loading && integrations.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((slot) => (
            <div
              key={slot}
              className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {integrations.map((item) => {
            const Icon = CATEGORY_ICONS[item.category] || Plug;
            const isBusy = busyCategory === item.category;
            const isExpanded = expandedInstructions[item.category];

            return (
              <section
                key={item.category}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span className={DISPLAY_COLORS.action}>{item.category}</span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Provider: <span className={DISPLAY_COLORS.category}>{item.providerName}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy || !canManage}
                      onClick={() => void handleToggleIntegration(item)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                        item.enabled
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                          : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{item.enabled ? 'Enabled' : 'Disabled'}</span>
                    </button>
                  </div>

                  {/* Required Status Metadata Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="space-y-1">
                      <span className="text-slate-500 dark:text-slate-400 block">Connection Status</span>
                      <StatusLabel status={item.connectionStatus} />
                    </div>
                    <div className="space-y-1">
                      <span className="text-slate-500 dark:text-slate-400 block">Configuration Status</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200 block">
                        {CONFIG_STATUS_TEXT[item.configurationStatus]}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <span className="text-slate-500 dark:text-slate-400 block">Last Connection Check</span>
                      <span className={`block ${DISPLAY_COLORS.timestamp}`}>
                        {item.lastConnectionCheck
                          ? new Date(item.lastConnectionCheck).toLocaleString()
                          : 'Never checked'}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.lastCheckMessage}
                  </p>

                  {/* Configuration Instructions Toggle */}
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedInstructions((prev) => ({
                          ...prev,
                          [item.category]: !prev[item.category],
                        }))
                      }
                      className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-slate-400" />
                        <span>Configuration Instructions (Server Environment Variables)</span>
                      </span>
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    {isExpanded && (
                      <div className="space-y-2 pt-1 text-xs text-slate-600 dark:text-slate-400">
                        <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                          {item.instructions.map((line, idx) => (
                            <li key={idx}>{line}</li>
                          ))}
                        </ul>
                        <div className="pt-1 font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
                          Optional Server Env Vars: {item.optionalEnvVars.join(', ')}
                        </div>
                        {item.missingEnvVars.length > 0 && (
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                            Currently unset: {item.missingEnvVars.join(', ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer Controls */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy || !canManage}
                      onClick={() => void handleCheckConnection(item.category)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      <Activity className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                      <span>{isBusy ? 'Checking...' : 'Check Connection'}</span>
                    </button>
                    {item.officialPortalUrl && (
                      <a
                        href={item.officialPortalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <span>Official Portal</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  {!canManage && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Admin role required to edit
                    </span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
