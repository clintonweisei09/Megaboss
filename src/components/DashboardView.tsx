import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { motion } from 'motion/react';
import {
  Database,
  ArrowRight,
  LayoutDashboard,
  Users,
  Mail,
  Megaphone,
  Layers,
  MapPin,
  Cpu,
  KeyRound,
  Activity,
  FileBarChart2,
  Settings,
  ShieldCheck,
  Plug,
} from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { TokensBadge } from './TokensBadge.tsx';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import { getVariedStarterTokenBalance } from '../lib/csvUtils.ts';
import type {
  Advertisement,
  AdvertiserAccount,
  ApprovalRequest,
  AuditLog,
  NavSection,
  VerificationRecord,
} from '../types/megamanager.ts';

interface DashboardViewProps {
  accounts: AdvertiserAccount[];
  advertisements: Advertisement[];
  approvals: ApprovalRequest[];
  auditLogs: AuditLog[];
  verifications?: VerificationRecord[];
  emailCount: number;
  locationCount: number;
  taskCount: number;
  credentialCount: number;
  verificationCount?: number;
  unreadNotifications: number;
  onSeedDemo: () => Promise<void>;
  seeding: boolean;
  onNavigate: (section: NavSection) => void;
}

export function DashboardView({
  accounts,
  advertisements,
  approvals,
  auditLogs,
  verifications = [],
  emailCount,
  locationCount,
  taskCount,
  credentialCount,
  verificationCount = 0,
  unreadNotifications,
  onSeedDemo,
  seeding,
  onNavigate,
}: DashboardViewProps) {
  const totalAccounts = accounts.length;
  const activeAccounts = accounts.filter((a) => a.status === 'ACTIVE').length;
  const pendingVerification = accounts.filter((a) => a.status === 'PENDING_VERIFICATION').length;
  const suspendedAccounts = accounts.filter((a) => a.status === 'SUSPENDED').length;
  const failedAccounts = accounts.filter((a) => a.status === 'FAILED').length;

  const totalAds = advertisements.length;
  const publishedAds = advertisements.filter((a) => a.status === 'PUBLISHED_CONFIRMED').length;
  const draftAds = advertisements.filter((a) => a.status === 'DRAFT').length;
  const pendingAds = advertisements.filter(
    (a) => a.status === 'PENDING_APPROVAL' || a.status === 'MANUAL_PUBLISH_REQUIRED'
  ).length;
  const pendingApprovals = approvals.filter((r) => r.status === 'PENDING').length;

  const phoneByAccountId: Record<string, string> = {};
  for (const v of verifications) {
    if (v.accountId && v.phoneMasked && !phoneByAccountId[v.accountId]) {
      phoneByAccountId[v.accountId] = v.phoneMasked;
    }
  }

  const kpis = [
    { label: 'Total Accounts', value: totalAccounts, sub: 'Authorized directory records' },
    { label: 'Active Accounts', value: activeAccounts, sub: 'Verified & available' },
    { label: 'Pending Verification', value: pendingVerification, sub: 'Awaiting confirmation' },
    { label: 'Suspended Accounts', value: suspendedAccounts, sub: 'Compliance hold' },
    { label: 'Failed Attempts', value: failedAccounts, sub: 'Needs operator review' },
    { label: 'Total Advertisements', value: totalAds, sub: 'All campaigns & drafts' },
    { label: 'Published Ads', value: publishedAds, sub: 'Confirmed live' },
    { label: 'Draft Ads', value: draftAds, sub: 'In editorial prep' },
    { label: 'Pending Ads', value: pendingAds, sub: `${pendingApprovals} approval request(s)` },
  ];

  const categoryDirectory: {
    id: NavSection;
    title: string;
    metric: string;
    summary: string;
    icon: typeof Users;
  }[] = [
    {
      id: 'accounts',
      title: 'Accounts',
      metric: `${totalAccounts} records`,
      summary: 'Authorized profiles, CSV import & status tracking',
      icon: Users,
    },
    {
      id: 'verifications',
      title: 'Verifications',
      metric: `${verificationCount} checks`,
      summary: 'Phone OTP, 18+ AgeSmart.eu, Identity & KYC workflows',
      icon: ShieldCheck,
    },
    {
      id: 'integrations',
      title: 'Integrations',
      metric: '4 Providers',
      summary: 'Optional Twilio, AgeSmart, Identity & KYC controls',
      icon: Plug,
    },
    {
      id: 'emails',
      title: 'Email Connections',
      metric: `${emailCount} connected`,
      summary: 'Choose Google account & scan confirmation mail',
      icon: Mail,
    },
    {
      id: 'advertisements',
      title: 'Advertisements',
      metric: `${totalAds} ads`,
      summary: 'Compliant copy, Gemini drafting & 7-step flow',
      icon: Megaphone,
    },
    {
      id: 'campaigns',
      title: 'Campaigns',
      metric: `${pendingApprovals} pending`,
      summary: 'Multi-market rollups & admin approval queue',
      icon: Layers,
    },
    {
      id: 'locations',
      title: 'US Locations',
      metric: `${locationCount} markets`,
      summary: '50-state + DC geo-targeting & Maps pins',
      icon: MapPin,
    },
    {
      id: 'automation',
      title: 'Automation',
      metric: `${taskCount} tasks`,
      summary: 'Permitted sync jobs & safe retry backoff',
      icon: Cpu,
    },
    {
      id: 'tokens',
      title: 'Token Management',
      metric: `${credentialCount} keys`,
      summary: 'Official API status & SHA-256 internal tokens',
      icon: KeyRound,
    },
    {
      id: 'logs',
      title: 'Activity Logs',
      metric: `${unreadNotifications} unread`,
      summary: 'Immutable audit trail & system notifications',
      icon: Activity,
    },
    {
      id: 'reports',
      title: 'Reports',
      metric: 'CSV · JSON',
      summary: 'Compliance audit exports & verification metrics',
      icon: FileBarChart2,
    },
    {
      id: 'settings',
      title: 'Settings',
      metric: 'RBAC · Sandbox',
      summary: 'Operator roles, theme & 10-account sandbox',
      icon: Settings,
    },
  ];

  const stateMap: Record<string, { state: string; accounts: number; ads: number }> = {};
  for (const acc of accounts) {
    const st = acc.primaryState || 'US';
    if (!stateMap[st]) stateMap[st] = { state: st, accounts: 0, ads: 0 };
    stateMap[st].accounts += 1;
  }
  for (const ad of advertisements) {
    const st = ad.targetState || 'US';
    if (!stateMap[st]) stateMap[st] = { state: st, accounts: 0, ads: 0 };
    stateMap[st].ads += 1;
  }
  const regionalChartData = Object.values(stateMap).slice(0, 8);

  const activityTrendData = [
    { stage: 'Drafts', count: draftAds, verified: 0 },
    { stage: 'Pending Review', count: pendingAds, verified: pendingApprovals },
    {
      stage: 'Approved/Manual',
      count: advertisements.filter((a) => a.status === 'APPROVED_READY' || a.status === 'MANUAL_PUBLISH_REQUIRED')
        .length,
      verified: activeAccounts,
    },
    { stage: 'Published Confirmed', count: publishedAds, verified: publishedAds },
  ];

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Operations Hub · Overview"
        title="MegaManager Executive Homepage"
        description="Central command view across authorized advertiser accounts, compliant advertisement drafts, US geographic markets, and administrator approval checkpoints."
        icon={LayoutDashboard}
        stats={[
          {
            label: 'Authorized Accounts',
            value: totalAccounts,
            hint: `${activeAccounts} active`,
            onClick: () => onNavigate('accounts'),
            tone: 'blue',
          },
          {
            label: 'Pending Approvals',
            value: pendingApprovals,
            hint: 'Review queue',
            onClick: () => onNavigate('campaigns'),
            tone: pendingApprovals > 0 ? 'amber' : 'default',
          },
          {
            label: 'Published Confirmed',
            value: publishedAds,
            hint: `${draftAds} in draft`,
            onClick: () => onNavigate('advertisements'),
            tone: 'emerald',
          },
          {
            label: 'US Targeted Markets',
            value: locationCount,
            hint: `${auditLogs.length} audit logs`,
            onClick: () => onNavigate('locations'),
          },
        ]}
        actions={[
          {
            label: seeding ? 'Seeding Demo Data...' : 'Load 10 Demo Records',
            icon: Database,
            onClick: () => void onSeedDemo(),
            variant: totalAccounts === 0 ? 'primary' : 'secondary',
            disabled: seeding,
          },
          {
            label: 'Manage Accounts',
            icon: Users,
            onClick: () => onNavigate('accounts'),
            variant: totalAccounts === 0 ? 'secondary' : 'primary',
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'Verify & Register',
            description: 'Add legitimately owned accounts manually or via validated CSV without storing passwords.',
          },
          {
            step: '02',
            title: 'Target & Compose',
            description: 'Assign US city/ZIP zones and prepare compliant advertisement copy for review.',
          },
          {
            step: '03',
            title: 'Approve & Confirm',
            description: 'Resolve admin checkpoints before manual publishing and record the issued confirmation ID.',
          },
        ]}
      />

      {/* Quick-Launch Category Directory */}
      <section aria-label="Workspace categories" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Workspace Categories
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Select any module to open its dedicated homepage &amp; controls
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {categoryDirectory.map((cat) => {
            const Icon = cat.icon;
            return (
              <motion.button
                key={cat.id}
                type="button"
                onClick={() => onNavigate(cat.id)}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 rounded-xl p-4 space-y-2 transition-colors cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {cat.metric}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{cat.title}</p>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors shrink-0" />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                  {cat.summary}
                </p>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* 9-Card KPI Overview Grid */}
      <section aria-label="Account and advertisement metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((kpi) => (
          <motion.div
            key={kpi.label}
            whileHover={{ y: -1 }}
            transition={{ duration: 0.14 }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-2"
          >
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {kpi.value}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">{kpi.sub}</span>
            </div>
          </motion.div>
        ))}
      </section>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Publishing Pipeline &amp; Verification Performance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Progression from draft preparation to confirmed publication
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('advertisements')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>Manage Ads</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityTrendData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '8px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  name="Advertisements"
                  stroke="#2563eb"
                  fill="#2563eb"
                  fillOpacity={0.15}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="verified"
                  name="Verified / Confirmed"
                  stroke="#16a34a"
                  fill="#16a34a"
                  fillOpacity={0.1}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                US Regional Distribution (Accounts vs Ads)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Authorized accounts and targeted advertisements by US state
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('locations')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>US Locations</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            {regionalChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                No regional account data yet. Add accounts or load demo records.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={regionalChartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="state" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#1e293b',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="accounts" name="Accounts" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="ads" name="Advertisements" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Authorized Client & Advertiser Directory Snapshot */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Authorized Client &amp; Advertiser Directory
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Color-coded client profiles, contact endpoints, US markets, and varied profile token balances
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('accounts')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
          >
            <span>Open Accounts</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {accounts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No authorized client profiles yet. Load 10 demo records or add an account to inspect client details.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-3">Client / Advertiser</th>
                  <th className="px-4 py-3">Account ID</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">US Target</th>
                  <th className="px-4 py-3">Tokens</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {accounts.slice(0, 6).map((acc) => {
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
                      <td className="px-5 py-3">
                        <div className={DISPLAY_COLORS.name}>{acc.advertiserName}</div>
                        <div className={`text-xs ${DISPLAY_COLORS.code}`}>{acc.businessIdentifier}</div>
                      </td>
                      <td className={`px-4 py-3 text-xs whitespace-nowrap ${DISPLAY_COLORS.code}`}>
                        {acc.accountCode}
                      </td>
                      <td className={`px-4 py-3 text-xs ${DISPLAY_COLORS.email}`}>{acc.email}</td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {matchedPhone ? (
                          <span className={DISPLAY_COLORS.phone}>{matchedPhone}</span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">Unlinked</span>
                        )}
                      </td>
                      <td className={`px-4 py-3 text-xs whitespace-nowrap ${DISPLAY_COLORS.location}`}>
                        {acc.primaryCity}, {acc.primaryState} · <span className="font-mono">{acc.targetZip}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <TokensBadge
                          balance={resolvedTokens}
                          size="sm"
                          onClick={() => onNavigate('accounts')}
                          title={`Profile Tokens (${resolvedTokens}) — open Accounts`}
                        />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusLabel status={acc.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent System Activities */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent System Activities
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest audited account, approval, and integration events
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
          >
            View All Logs
          </button>
        </div>
        {auditLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No activity recorded yet. Perform an action or load the 10 demonstration records.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {auditLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-sm text-slate-800 dark:text-slate-200 truncate">{log.summary}</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className={DISPLAY_COLORS.action}>{log.action}</span>
                    <span aria-hidden="true">·</span>
                    <span className={DISPLAY_COLORS.email}>{log.actorEmail}</span>
                    <span aria-hidden="true">·</span>
                    <span className={DISPLAY_COLORS.category}>{log.resourceType}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
