import { Download, FileSpreadsheet, FileJson, ShieldCheck, FileBarChart2 } from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { exportAccountsToCsv, exportVerificationsToCsv } from '../lib/csvUtils.ts';
import type {
  Advertisement,
  AdvertisementLocation,
  AdvertiserAccount,
  ApprovalRequest,
  AuditLog,
  VerificationRecord,
} from '../types/megamanager.ts';

interface ReportsViewProps {
  accounts: AdvertiserAccount[];
  advertisements: Advertisement[];
  locations: AdvertisementLocation[];
  approvals: ApprovalRequest[];
  auditLogs: AuditLog[];
  verifications?: VerificationRecord[];
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function downloadBlob(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ReportsView({
  accounts,
  advertisements,
  locations,
  approvals,
  auditLogs,
  verifications = [],
  onNotify,
}: ReportsViewProps) {
  const handleExportAccountsCsv = () => {
    const csv = exportAccountsToCsv(accounts);
    downloadBlob(`megamanager-accounts-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8;');
    onNotify('Export Complete', `Exported ${accounts.length} account records to CSV.`, 'success');
  };

  const handleExportAdsCsv = () => {
    const headers = [
      'id',
      'accountCode',
      'title',
      'category',
      'status',
      'targetCity',
      'targetState',
      'targetZip',
      'confirmationRef',
      'environment',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = advertisements.map((ad) =>
      [
        ad.id,
        ad.accountCode,
        ad.title,
        ad.category,
        ad.status,
        ad.targetCity,
        ad.targetState,
        ad.targetZip,
        ad.confirmationRef || '',
        ad.environment,
      ]
        .map(esc)
        .join(',')
    );
    downloadBlob(
      `megamanager-advertisements-${new Date().toISOString().slice(0, 10)}.csv`,
      [headers.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8;'
    );
    onNotify('Export Complete', `Exported ${advertisements.length} advertisement records to CSV.`, 'success');
  };

  const handleExportVerificationsCsv = () => {
    const csv = exportVerificationsToCsv(verifications);
    downloadBlob(`megamanager-verifications-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8;');
    onNotify('Export Complete', `Exported ${verifications.length} verification records to CSV.`, 'success');
  };

  const handleExportComplianceBundleJson = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      summary: {
        totalAccounts: accounts.length,
        activeVerifiedAccounts: accounts.filter((a) => a.status === 'ACTIVE').length,
        totalAdvertisements: advertisements.length,
        publishedConfirmed: advertisements.filter((a) => a.status === 'PUBLISHED_CONFIRMED').length,
        usTargetLocations: locations.length,
        approvalCheckpoints: approvals.length,
        verificationRecords: verifications.length,
        completedVerifications: verifications.filter((v) => v.status === 'COMPLETED' || v.status === 'APPROVED').length,
        auditEntries: auditLogs.length,
      },
      accounts: accounts.map(({ id, accountCode, advertiserName, status, verificationStatus, primaryState, environment }) => ({
        id,
        accountCode,
        advertiserName,
        status,
        verificationStatus,
        primaryState,
        environment,
      })),
      verifications,
      approvals,
      auditLogs,
    };
    downloadBlob(
      `megamanager-compliance-audit-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json;charset=utf-8;'
    );
    onNotify('Compliance Bundle Exported', 'JSON audit report downloaded.', 'success');
  };

  const demoCount = accounts.filter((a) => a.environment === 'demo_sandbox').length;
  const prodCount = accounts.filter((a) => a.environment === 'production').length;
  const verifiedRate =
    accounts.length > 0
      ? Math.round((accounts.filter((a) => a.verificationStatus === 'VERIFIED_MANUAL').length / accounts.length) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Analytics · Exports"
        title="Compliance Reports & Data Exports"
        description="Generate structured CSV and JSON compliance snapshots across authorized advertiser accounts, advertisement campaigns, US target markets, and immutable audit logs."
        icon={FileBarChart2}
        stats={[
          {
            label: 'Manual Verification Rate',
            value: `${verifiedRate}%`,
            hint: 'Confirmed records',
            tone: verifiedRate > 50 ? 'emerald' : 'default',
          },
          {
            label: 'Production / Sandbox',
            value: `${prodCount} / ${demoCount}`,
            hint: 'Isolated datasets',
            tone: 'blue',
          },
          {
            label: 'US Market Zones',
            value: locations.length,
            hint: `${advertisements.length} total ads`,
          },
          {
            label: 'Audit & Approvals',
            value: `${auditLogs.length} / ${approvals.length}`,
            hint: 'Logs / checkpoints',
          },
        ]}
        actions={[
          {
            label: 'Export Accounts CSV',
            icon: FileSpreadsheet,
            onClick: handleExportAccountsCsv,
          },
          {
            label: 'Download Audit JSON',
            icon: FileJson,
            onClick: handleExportComplianceBundleJson,
            variant: 'primary',
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'Zero-Secret Exports',
            description: 'CSV exports omit plaintext credentials, private tokens, and internal keys.',
          },
          {
            step: '02',
            title: 'Environment Isolation',
            description: 'Every exported row preserves its `production` or `demo_sandbox` scope flag.',
          },
          {
            step: '03',
            title: 'Full Audit JSON',
            description: 'Compliance bundle includes approval decisions, timestamps, and administrator actions.',
          },
        ]}
      />

      {/* Compliance Snapshot Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Manual Verification Rate</p>
          <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {verifiedRate}%
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Confirmed authorized records</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Production vs Sandbox</p>
          <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {prodCount} / {demoCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Isolated by environment flag</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Targeted US Markets</p>
          <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {locations.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Active city/state assignments</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Approval Checkpoints</p>
          <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {approvals.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Tracked manual sign-offs</p>
        </div>
      </div>

      {/* Export Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <FileSpreadsheet className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
              Authorized Accounts CSV
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Exports account IDs, advertiser identifiers, verification statuses, and US primary markets without any
              secrets or passwords.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportAccountsCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Accounts CSV</span>
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
              Verification &amp; KYC CSV
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Exports Phone OTP, 18+ AgeSmart.eu, Identity, and KYC verification reference IDs and timestamps.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportVerificationsCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Verifications CSV</span>
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
              Advertisement Campaigns CSV
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Exports drafts, approval states, US location targets, and verified manual publishing confirmation IDs.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportAdsCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Ads CSV</span>
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <FileJson className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
              Compliance Audit Bundle (JSON)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Structured audit bundle containing verification summary, approval decisions, and immutable log trail.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportComplianceBundleJson}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Download Audit JSON</span>
          </button>
        </div>
      </div>
    </div>
  );
}
