import { useMemo, useState } from 'react';
import { CheckCircle2, XCircle, Layers, ShieldCheck, Filter } from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { hasCompletedAgeVerification } from '../lib/csvUtils.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type {
  Advertisement,
  AdvertisementLocation,
  AdvertiserAccount,
  ApprovalRequest,
  VerificationRecord,
} from '../types/megamanager.ts';

interface CampaignsViewProps {
  advertisements: Advertisement[];
  locations: AdvertisementLocation[];
  accounts: AdvertiserAccount[];
  approvalRequests: ApprovalRequest[];
  verifications?: VerificationRecord[];
  userEmail: string;
  canApprove: boolean;
  onResolveApproval: (
    request: ApprovalRequest,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes: string,
    confirmationEvidence: string
  ) => Promise<void>;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function CampaignsView({
  advertisements,
  locations,
  accounts,
  approvalRequests,
  verifications = [],
  userEmail,
  canApprove,
  onResolveApproval,
  onNotify,
}: CampaignsViewProps) {
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [reviewNotesMap, setReviewNotesMap] = useState<Record<string, string>>({});
  const [evidenceMap, setEvidenceMap] = useState<Record<string, string>>({});
  const [pendingDecision, setPendingDecision] = useState<{
    request: ApprovalRequest;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const filteredRequests = useMemo(() => {
    if (filterStatus === 'ALL') return approvalRequests;
    return approvalRequests.filter((r) => r.status === filterStatus);
  }, [approvalRequests, filterStatus]);

  const campaignGroups = useMemo(() => {
    const groups: Record<
      string,
      {
        accountCode: string;
        advertiserName: string;
        ads: Advertisement[];
        locs: AdvertisementLocation[];
      }
    > = {};

    for (const acc of accounts) {
      groups[acc.accountCode] = {
        accountCode: acc.accountCode,
        advertiserName: acc.advertiserName,
        ads: [],
        locs: [],
      };
    }

    for (const ad of advertisements) {
      if (!groups[ad.accountCode]) {
        groups[ad.accountCode] = {
          accountCode: ad.accountCode,
          advertiserName: ad.accountCode,
          ads: [],
          locs: [],
        };
      }
      groups[ad.accountCode].ads.push(ad);
    }

    for (const loc of locations) {
      const ad = advertisements.find((a) => a.id === loc.adId);
      const code = ad?.accountCode || loc.accountId;
      if (groups[code]) {
        groups[code].locs.push(loc);
      }
    }

    return Object.values(groups).filter((g) => g.ads.length > 0 || g.locs.length > 0);
  }, [accounts, advertisements, locations]);

  const handleConfirmDecision = async () => {
    if (!pendingDecision) return;
    const { request, decision } = pendingDecision;

    if (decision === 'APPROVED' && request.requestType === 'PUBLISH_AD') {
      const targetAd = advertisements.find((a) => a.id === request.targetId);
      const targetAccount =
        accounts.find((acc) => acc.id === targetAd?.accountId) ||
        accounts.find((acc) => acc.accountCode === request.accountCode);
      if (targetAccount && !hasCompletedAgeVerification(targetAccount.id, verifications, Date.now(), targetAccount.environment)) {
        onNotify(
          '18+ Age Verification Incomplete',
          `Cannot approve "${request.targetTitle}" until mandatory 18+ or AgeSmart.eu verification is completed for ${request.accountCode}.`,
          'error'
        );
        setPendingDecision(null);
        return;
      }
    }

    const notes =
      (reviewNotesMap[request.id] || '').trim() ||
      (decision === 'APPROVED'
        ? `Approved for manual handoff by ${userEmail}`
        : `Rejected during compliance review by ${userEmail}`);
    const evidence = (evidenceMap[request.id] || '').trim();

    setBusy(true);
    try {
      await onResolveApproval(request, decision, notes, evidence);
      onNotify(
        decision === 'APPROVED' ? 'Checkpoint Approved' : 'Checkpoint Rejected',
        `"${request.targetTitle}" marked ${decision}.`,
        decision === 'APPROVED' ? 'success' : 'info'
      );
      setPendingDecision(null);
    } catch (err) {
      onNotify('Decision Failed', err instanceof Error ? err.message : 'Unable to update approval.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = useMemo(
    () => approvalRequests.filter((r) => r.status === 'PENDING').length,
    [approvalRequests]
  );
  const approvedCount = useMemo(
    () => approvalRequests.filter((r) => r.status === 'APPROVED').length,
    [approvalRequests]
  );

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Governance · Campaigns"
        title="Campaigns & Administrator Approval Checkpoints"
        description="Inspect multi-location advertiser campaign rollups and resolve mandatory administrator approval checkpoints before manual publishing."
        icon={Layers}
        stats={[
          {
            label: 'All Checkpoints',
            value: approvalRequests.length,
            hint: 'Click to view all',
            active: filterStatus === 'ALL',
            onClick: () => setFilterStatus('ALL'),
          },
          {
            label: 'Pending Review',
            value: pendingCount,
            hint: 'Filter pending queue',
            active: filterStatus === 'PENDING',
            onClick: () => setFilterStatus('PENDING'),
            tone: pendingCount > 0 ? 'amber' : 'default',
          },
          {
            label: 'Approved Handoffs',
            value: approvedCount,
            hint: 'Filter approved',
            active: filterStatus === 'APPROVED',
            onClick: () => setFilterStatus('APPROVED'),
            tone: 'emerald',
          },
          {
            label: 'Active Campaigns',
            value: campaignGroups.length,
            hint: `${locations.length} target zones`,
            tone: 'blue',
          },
        ]}
        actions={[
          {
            label: 'Show Pending Only',
            icon: Filter,
            onClick: () => setFilterStatus('PENDING'),
            variant: pendingCount > 0 ? 'primary' : 'secondary',
          },
          {
            label: 'Show All Checkpoints',
            onClick: () => setFilterStatus('ALL'),
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'Inspect Campaign Group',
            description: 'Review advertiser eligibility, US market locations, and drafted ad content.',
          },
          {
            step: '02',
            title: 'Record Decision & Notes',
            description: 'Admins approve or reject each handoff request with audit-logged compliance notes.',
          },
          {
            step: '03',
            title: 'Manual Publishing',
            description: 'Approved ads transition to MANUAL_PUBLISH_REQUIRED until a confirmation ID is recorded.',
          },
        ]}
      />

      <div className="flex justify-end">
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          aria-label="Filter approval checkpoints"
        >
          <option value="ALL">All Approval Checkpoints</option>
          <option value="PENDING">Pending Review</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {/* Approval Checkpoints Queue */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
              Administrator Approval Queue ({filteredRequests.length})
            </h3>
          </div>
          {!canApprove && (
            <span className="text-xs text-amber-700 dark:text-amber-400">
              Subscriber role: Read-only visibility (only adminmegaproads@gmail.com can resolve approvals)
            </span>
          )}
        </div>

        {filteredRequests.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            No approval requests match the current filter.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs ${DISPLAY_COLORS.code}`}>
                        {req.accountCode}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className={`text-sm ${DISPLAY_COLORS.category}`}>
                        {req.targetTitle}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Type: <span className={DISPLAY_COLORS.action}>{req.requestType.replace(/_/g, ' ')}</span> · Requested by{' '}
                      <span className={DISPLAY_COLORS.email}>{req.requestedByEmail}</span> · Scope:{' '}
                      {req.environment === 'demo_sandbox' ? 'Demo Sandbox' : 'Production'}
                    </p>
                  </div>
                  <StatusLabel status={req.status} />
                </div>

                {req.status === 'PENDING' && canApprove ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <input
                      type="text"
                      value={reviewNotesMap[req.id] || ''}
                      onChange={(e) => setReviewNotesMap({ ...reviewNotesMap, [req.id]: e.target.value })}
                      placeholder="Reviewer compliance notes..."
                      className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={evidenceMap[req.id] || ''}
                      onChange={(e) => setEvidenceMap({ ...evidenceMap, [req.id]: e.target.value })}
                      placeholder="Confirmation evidence / ticket ID (optional)"
                      className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingDecision({ request: req, decision: 'REJECTED' })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDecision({ request: req, decision: 'APPROVED' })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve Handoff</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  (req.reviewNotes || req.confirmationEvidence) && (
                    <div className="text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-4">
                      {req.reviewerEmail && (
                        <span>
                          Reviewer: <span className={DISPLAY_COLORS.email}>{req.reviewerEmail}</span>
                        </span>
                      )}
                      {req.reviewNotes && <span>Notes: {req.reviewNotes}</span>}
                      {req.confirmationEvidence && (
                        <span>
                          Evidence: <span className={DISPLAY_COLORS.code}>{req.confirmationEvidence}</span>
                        </span>
                      )}
                    </div>
                  )
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Multi-location Campaign Overview */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
            Campaign Rollup by Authorized Advertiser
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">Account</th>
                <th className="py-2.5 px-3">Advertiser</th>
                <th className="py-2.5 px-3">Total Ads</th>
                <th className="py-2.5 px-3">Published Confirmed</th>
                <th className="py-2.5 px-3">Targeted US Markets</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {campaignGroups.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No active campaigns yet.
                  </td>
                </tr>
              ) : (
                campaignGroups.map((g) => (
                  <tr key={g.accountCode}>
                    <td className={`py-2.5 px-3 text-xs ${DISPLAY_COLORS.code}`}>
                      {g.accountCode}
                    </td>
                    <td className={`py-2.5 px-3 ${DISPLAY_COLORS.name}`}>
                      {g.advertiserName}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-slate-700 dark:text-slate-300">{g.ads.length}</td>
                    <td className="py-2.5 px-3 tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                      {g.ads.filter((a) => a.status === 'PUBLISHED_CONFIRMED').length}
                    </td>
                    <td className={`py-2.5 px-3 text-xs ${DISPLAY_COLORS.location}`}>
                      {g.locs.length > 0
                        ? g.locs.map((l) => `${l.city}, ${l.stateCode}`).join(' · ')
                        : g.ads.map((a) => `${a.targetCity}, ${a.targetState}`).join(' · ')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDecision)}
        title={
          pendingDecision?.decision === 'APPROVED'
            ? 'Approve Manual Publishing Handoff'
            : 'Reject Approval Request'
        }
        description={
          pendingDecision?.decision === 'APPROVED'
            ? `Approve "${pendingDecision.request.targetTitle}" (${pendingDecision.request.accountCode}) for manual administrator publishing?`
            : `Reject "${pendingDecision?.request.targetTitle}" and return it for revision?`
        }
        confirmLabel={pendingDecision?.decision === 'APPROVED' ? 'Approve Handoff' : 'Reject Request'}
        destructive={pendingDecision?.decision === 'REJECTED'}
        busy={busy}
        onCancel={() => setPendingDecision(null)}
        onConfirm={handleConfirmDecision}
      />
    </div>
  );
}
