import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Sparkles,
  Eye,
  Edit3,
  Trash2,
  Send,
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  X,
  Megaphone,
  RotateCcw,
} from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { US_STATES, getCitiesByState } from '../data/usLocations.ts';
import { apiFetch } from '../lib/apiClient.ts';
import { hasCompletedAgeVerification } from '../lib/csvUtils.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type {
  AdCategory,
  AdStatus,
  Advertisement,
  AdvertisementTemplate,
  AdvertiserAccount,
  ApprovalRequest,
  EnvironmentMode,
  VerificationRecord,
} from '../types/megamanager.ts';

interface AdvertisementsViewProps {
  advertisements: Advertisement[];
  templates: AdvertisementTemplate[];
  accounts: AdvertiserAccount[];
  approvalRequests: ApprovalRequest[];
  verifications?: VerificationRecord[];
  userEmail: string;
  canApprove?: boolean;
  onCreateAd: (payload: Omit<Advertisement, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  onUpdateAd: (id: string, updates: Partial<Advertisement>) => Promise<void>;
  onDeleteAd: (id: string) => Promise<void>;
  onCreateTemplate: (
    payload: Omit<AdvertisementTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onSubmitApproval: (
    payload: Omit<ApprovalRequest, 'id' | 'ownerId' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onNavigateToVerifications?: () => void;
  initialEditAdId?: string | null;
  onConsumeInitialEditAd?: () => void;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const CATEGORIES: AdCategory[] = [
  'WOMEN SEEK MEN',
  'MEN SEEK WOMEN',
  'COUPLES',
  'TRANS',
  'MASSAGE_WELLNESS',
];

const WORKFLOW_STEPS = [
  '1. Create Draft',
  '2. Select Authorized Account',
  '3. Select US Location',
  '4. Preview Copy & Media',
  '5. Submit Admin Approval',
  '6. Manual Publishing Handoff',
  '7. Record Confirmation ID',
];

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function AdvertisementsView({
  advertisements,
  templates,
  accounts,
  approvalRequests,
  verifications = [],
  userEmail,
  canApprove = false,
  onCreateAd,
  onUpdateAd,
  onDeleteAd,
  onCreateTemplate,
  onSubmitApproval,
  onNavigateToVerifications,
  initialEditAdId,
  onConsumeInitialEditAd,
  onNotify,
}: AdvertisementsViewProps) {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Create/Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAd, setEditingAd] = useState<Advertisement | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AdCategory>('WOMEN SEEK MEN');
  const [description, setDescription] = useState('');
  const [accountId, setAccountId] = useState('');
  const [targetState, setTargetState] = useState('NY');
  const [targetCity, setTargetCity] = useState('New York City');
  const [targetZip, setTargetZip] = useState('10019');
  const [imageUrlsInput, setImageUrlsInput] = useState('');
  const [environment, setEnvironment] = useState<EnvironmentMode>('production');
  const [saving, setSaving] = useState(false);
  const [aiAssisting, setAiAssisting] = useState(false);

  // Preview & Workflow Modal
  const [previewAd, setPreviewAd] = useState<Advertisement | null>(null);
  const [confirmationRefInput, setConfirmationRefInput] = useState('');
  const [confirmingPublish, setConfirmingPublish] = useState(false);

  // Save Template Modal
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');

  // Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<Advertisement | null>(null);
  const [deleting, setDeleting] = useState(false);

  const stateCities = useMemo(() => getCitiesByState(targetState), [targetState]);

  const accountNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const acc of accounts) {
      map[acc.id] = acc.advertiserName;
    }
    return map;
  }, [accounts]);

  const filteredAds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return advertisements.filter((ad) => {
      if (statusFilter !== 'ALL' && ad.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && ad.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        ad.title.toLowerCase().includes(q) ||
        ad.accountCode.toLowerCase().includes(q) ||
        ad.targetCity.toLowerCase().includes(q) ||
        ad.targetState.toLowerCase().includes(q)
      );
    });
  }, [advertisements, statusFilter, categoryFilter, search]);

  const openCreateModal = () => {
    setEditingAd(null);
    setTitle('');
    setCategory('WOMEN SEEK MEN');
    setDescription('');
    const defaultAcc = accounts[0];
    setAccountId(defaultAcc?.id || '');
    setTargetState(defaultAcc?.primaryState || 'NY');
    setTargetCity(defaultAcc?.primaryCity || 'New York City');
    setTargetZip(defaultAcc?.targetZip || '10019');
    setImageUrlsInput('');
    setEnvironment(defaultAcc?.environment || 'production');
    setEditorOpen(true);
  };

  const openEditModal = (ad: Advertisement) => {
    if (!canApprove && (ad.status === 'PUBLISHED_CONFIRMED' || ad.status === 'REJECTED')) {
      onNotify(
        'Advertisement Locked',
        'Published or rejected ads require administrator privileges to edit.',
        'warning'
      );
      return;
    }
    setEditingAd(ad);
    setTitle(ad.title);
    setCategory(ad.category);
    setDescription(ad.description);
    setAccountId(ad.accountId);
    setTargetState(ad.targetState);
    setTargetCity(ad.targetCity);
    setTargetZip(ad.targetZip);
    setImageUrlsInput((ad.imageUrls || []).join('\n'));
    setEnvironment(ad.environment);
    setEditorOpen(true);
  };

  useEffect(() => {
    if (!initialEditAdId) return;
    const match = advertisements.find((ad) => ad.id === initialEditAdId);
    if (match) {
      openEditModal(match);
      onConsumeInitialEditAd?.();
    }
  }, [initialEditAdId, advertisements, onConsumeInitialEditAd]);

  const handleStateChange = (code: string) => {
    setTargetState(code);
    const cities = getCitiesByState(code);
    if (cities.length > 0) {
      setTargetCity(cities[0].name);
      setTargetZip(cities[0].zipCodes[0] || '10001');
    }
  };

  const handleApplyTemplate = (tplId: string) => {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) return;
    setCategory(tpl.category);
    setTitle(tpl.titleTemplate);
    setDescription(tpl.descriptionTemplate);
    setTargetState(tpl.defaultState);
    setTargetCity(tpl.defaultCity);
    const cities = getCitiesByState(tpl.defaultState);
    const match = cities.find((c) => c.name === tpl.defaultCity) || cities[0];
    if (match) setTargetZip(match.zipCodes[0] || '10001');
    onNotify('Template Applied', `Loaded "${tpl.name}" into editor.`, 'info');
  };

  const handleAiAssist = async () => {
    setAiAssisting(true);
    try {
      const res = await apiFetch<{
        suggestedTitle: string;
        suggestedDescription: string;
        complianceNotes: string;
      }>('/api/ai/ad-assistant', {
        method: 'POST',
        body: JSON.stringify({
          category,
          city: targetCity,
          stateCode: targetState,
          existingTitle: title,
          existingDescription: description,
        }),
      });
      setTitle(res.suggestedTitle);
      setDescription(res.suggestedDescription);
      onNotify('Draft Refined via Gemini', res.complianceNotes, 'success');
    } catch (err) {
      onNotify(
        'AI Assistant Unavailable',
        err instanceof Error ? err.message : 'Unable to reach Gemini assistant.',
        'warning'
      );
    } finally {
      setAiAssisting(false);
    }
  };

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenAccount = accounts.find((a) => a.id === accountId);
    if (!chosenAccount) {
      onNotify('Account Required', 'Select an authorized advertiser account first.', 'warning');
      return;
    }
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    const cleanZip = targetZip.trim();
    if (cleanTitle.length < 3) {
      onNotify('Title Too Short', 'Advertisement title must be at least 3 characters.', 'warning');
      return;
    }
    if (cleanDescription.length < 10) {
      onNotify('Description Too Short', 'Advertisement description must be at least 10 characters.', 'warning');
      return;
    }
    if (cleanZip.length < 5 || cleanZip.length > 10) {
      onNotify('Invalid ZIP Code', 'Target ZIP code must be 5 to 10 characters.', 'warning');
      return;
    }

    const rawUrls = imageUrlsInput
      .split(/\r?\n|,/)
      .map((u) => u.trim())
      .filter((u) => u.length > 0);
    const parsedUrls = rawUrls
      .filter((u) => isSafeHttpUrl(u) && u.length <= 300)
      .slice(0, 5);
    if (rawUrls.length > parsedUrls.length) {
      onNotify(
        'Media URL Notice',
        'Only up to 5 valid http(s) URLs (max 300 chars each) were retained.',
        'info'
      );
    }

    setSaving(true);
    try {
      if (editingAd) {
        await onUpdateAd(editingAd.id, {
          title: cleanTitle,
          category,
          description: cleanDescription,
          targetState,
          targetCity,
          targetZip: cleanZip,
          imageUrls: parsedUrls,
        });
        onNotify('Advertisement Updated', `"${cleanTitle}" saved.`, 'success');
      } else {
        await onCreateAd({
          title: cleanTitle,
          category,
          description: cleanDescription,
          accountId: chosenAccount.id,
          accountCode: chosenAccount.accountCode,
          targetState,
          targetCity,
          targetZip: cleanZip,
          imageUrls: parsedUrls,
          status: 'DRAFT',
          publishMode: 'MANUAL_HANDOFF',
          confirmationRef: '',
          environment,
        });
        onNotify('Draft Created', `"${cleanTitle}" saved under ${chosenAccount.accountCode}.`, 'success');
      }
      setEditorOpen(false);
    } catch (err) {
      onNotify('Save Failed', err instanceof Error ? err.message : 'Unable to save advertisement.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForApproval = async (ad: Advertisement) => {
    if (!hasCompletedAgeVerification(ad.accountId, verifications, Date.now(), ad.environment)) {
      onNotify(
        '18+ Age Verification Incomplete',
        `Mandatory 18+ or AgeSmart.eu verification must be completed for ${ad.accountCode} before submitting an advertisement for approval.`,
        'warning'
      );
      return;
    }

    try {
      await onSubmitApproval({
        requestType: 'PUBLISH_AD',
        targetId: ad.id,
        targetTitle: ad.title,
        accountCode: ad.accountCode,
        requestedByEmail: userEmail,
        environment: ad.environment,
      });
      await onUpdateAd(ad.id, { status: 'PENDING_APPROVAL' });
      onNotify('Approval Requested', `"${ad.title}" moved to Administrator Approval Checkpoints.`, 'success');
      if (previewAd?.id === ad.id) {
        setPreviewAd({ ...ad, status: 'PENDING_APPROVAL' });
      }
    } catch (err) {
      onNotify('Submission Failed', err instanceof Error ? err.message : 'Could not submit approval.', 'error');
    }
  };

  const handleRecordConfirmation = async (ad: Advertisement) => {
    if (!hasCompletedAgeVerification(ad.accountId, verifications, Date.now(), ad.environment)) {
      onNotify(
        '18+ Age Verification Incomplete',
        `Cannot confirm publication for ${ad.accountCode} while mandatory 18+ age verification is incomplete.`,
        'error'
      );
      return;
    }

    const cleanRef = confirmationRefInput.trim();
    if (cleanRef.length < 4) {
      onNotify('Reference Required', 'Enter a verified confirmation reference ID (min 4 chars).', 'warning');
      return;
    }
    setConfirmingPublish(true);
    try {
      await onUpdateAd(ad.id, {
        status: 'PUBLISHED_CONFIRMED',
        confirmationRef: cleanRef,
      });
      setConfirmationRefInput('');
      setPreviewAd({ ...ad, status: 'PUBLISHED_CONFIRMED', confirmationRef: cleanRef });
      onNotify('Publication Confirmed', `Recorded reference ${cleanRef} for "${ad.title}".`, 'success');
    } catch (err) {
      onNotify('Update Failed', err instanceof Error ? err.message : 'Could not record confirmation.', 'error');
    } finally {
      setConfirmingPublish(false);
    }
  };

  const handleSaveAsTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTplName = templateName.trim();
    if (cleanTplName.length < 2) {
      onNotify('Template Name Too Short', 'Enter at least 2 characters for the template name.', 'warning');
      return;
    }
    const cleanTplTitle = title.trim().length >= 3 ? title.trim().slice(0, 140) : 'Untitled Template';
    const cleanTplDesc =
      description.trim().length >= 10
        ? description.trim().slice(0, 2000)
        : 'Authorized adult advertisement template description.';
    try {
      await onCreateTemplate({
        name: cleanTplName.slice(0, 100),
        category,
        titleTemplate: cleanTplTitle,
        descriptionTemplate: cleanTplDesc,
        defaultState: targetState,
        defaultCity: targetCity,
      });
      setTemplateName('');
      setTemplateModalOpen(false);
      onNotify('Template Saved', 'Reusable advertisement template created.', 'success');
    } catch (err) {
      onNotify('Template Save Failed', err instanceof Error ? err.message : 'Error saving template.', 'error');
    }
  };

  const getWorkflowStepIndex = (ad: Advertisement): number => {
    if (ad.status === 'PUBLISHED_CONFIRMED' && ad.confirmationRef) return 7;
    if (ad.status === 'MANUAL_PUBLISH_REQUIRED' || ad.status === 'APPROVED_READY') return 6;
    if (ad.status === 'PENDING_APPROVAL') return 5;
    return 4;
  };

  const draftCount = useMemo(() => advertisements.filter((a) => a.status === 'DRAFT').length, [advertisements]);
  const pendingCount = useMemo(
    () =>
      advertisements.filter((a) => a.status === 'PENDING_APPROVAL' || a.status === 'MANUAL_PUBLISH_REQUIRED').length,
    [advertisements]
  );
  const publishedCount = useMemo(
    () => advertisements.filter((a) => a.status === 'PUBLISHED_CONFIRMED').length,
    [advertisements]
  );

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Creative · Advertisements"
        title="Advertisement & Draft Management"
        description="Compose compliant adult advertisement copy, refine drafts with Gemini assistance, apply reusable templates, and guide every listing through the 7-step manual approval publishing workflow."
        icon={Megaphone}
        stats={[
          {
            label: 'All Advertisements',
            value: advertisements.length,
            hint: `${templates.length} saved templates`,
            active: statusFilter === 'ALL',
            onClick: () => setStatusFilter('ALL'),
          },
          {
            label: 'Drafts in Prep',
            value: draftCount,
            hint: 'Filter drafts',
            active: statusFilter === 'DRAFT',
            onClick: () => setStatusFilter('DRAFT'),
          },
          {
            label: 'Pending / Handoff',
            value: pendingCount,
            hint: 'Filter pending approval',
            active: statusFilter === 'PENDING_APPROVAL',
            onClick: () => setStatusFilter('PENDING_APPROVAL'),
            tone: pendingCount > 0 ? 'amber' : 'default',
          },
          {
            label: 'Published Confirmed',
            value: publishedCount,
            hint: 'Filter published',
            active: statusFilter === 'PUBLISHED_CONFIRMED',
            onClick: () => setStatusFilter('PUBLISHED_CONFIRMED'),
            tone: 'emerald',
          },
        ]}
        actions={[
          {
            label: 'Reset Filters',
            icon: RotateCcw,
            onClick: () => {
              setStatusFilter('ALL');
              setCategoryFilter('ALL');
              setSearch('');
            },
          },
          {
            label: 'New Advertisement',
            icon: Plus,
            onClick: openCreateModal,
            variant: 'primary',
          },
        ]}
        guideTitle="7-Step Compliant Publishing Pipeline"
        steps={[
          {
            step: '01',
            title: 'Draft & Target',
            description: 'Steps 1–3: Select an authorized account, US target city/ZIP, and compose compliant copy.',
          },
          {
            step: '02',
            title: 'Preview & Request Approval',
            description: 'Steps 4–5: Inspect media attachments and submit the draft to Administrator Approval Checkpoints.',
          },
          {
            step: '03',
            title: 'Manual Publish & Confirm',
            description: 'Steps 6–7: Publish manually on the authorized portal and record the platform confirmation ID.',
          },
        ]}
      />

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search title, account code, city, or state..."
          className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        >
          <option value="ALL">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        >
          <option value="ALL">All Statuses</option>
          {(
            [
              'DRAFT',
              'PENDING_APPROVAL',
              'APPROVED_READY',
              'MANUAL_PUBLISH_REQUIRED',
              'PUBLISHED_CONFIRMED',
              'PAUSED',
              'REJECTED',
            ] as AdStatus[]
          ).map((st) => (
            <option key={st} value={st}>
              {st.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </div>

      {/* Templates Bar */}
      {templates.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-red-700 dark:text-red-400">
              Saved Advertisement Templates ({templates.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className={`text-sm truncate ${DISPLAY_COLORS.category}`}>{tpl.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span className={DISPLAY_COLORS.action}>{tpl.category}</span> ·{' '}
                    <span className={DISPLAY_COLORS.location}>
                      {tpl.defaultCity}, {tpl.defaultState}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    openCreateModal();
                    handleApplyTemplate(tpl.id);
                  }}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Use Template
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ads Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-4">Title &amp; Category</th>
                <th className="py-3 px-4">Client / Account</th>
                <th className="py-3 px-4">Target Location</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Confirmation Ref</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredAds.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No advertisements match the active filters. Create a draft or add an account to auto-post a starter ad.
                  </td>
                </tr>
              ) : (
                filteredAds.map((ad) => {
                  const advertiserName = accountNameById[ad.accountId];
                  const isLocked =
                    !canApprove && (ad.status === 'PUBLISHED_CONFIRMED' || ad.status === 'REJECTED');
                  return (
                  <tr key={ad.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 max-w-xs">
                      <p className={`truncate ${DISPLAY_COLORS.category}`}>{ad.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className={DISPLAY_COLORS.action}>{ad.category}</span> ·{' '}
                        {ad.environment === 'demo_sandbox' ? 'Legacy' : 'Production'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {advertiserName && <div className={DISPLAY_COLORS.name}>{advertiserName}</div>}
                      <div className={DISPLAY_COLORS.code}>{ad.accountCode}</div>
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap ${DISPLAY_COLORS.location}`}>
                      {ad.targetCity}, {ad.targetState} <span className="font-mono text-xs">{ad.targetZip}</span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={ad.status} />
                    </td>
                    <td className={`py-3 px-4 text-xs whitespace-nowrap ${ad.confirmationRef ? DISPLAY_COLORS.code : 'text-slate-400'}`}>
                      {ad.confirmationRef || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewAd(ad);
                            setConfirmationRefInput(ad.confirmationRef || '');
                          }}
                          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Preview & 7-Step Publishing Workflow"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => openEditModal(ad)}
                          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title={
                            isLocked
                              ? 'Locked after publication/rejection (admin required)'
                              : 'Edit Advertisement'
                          }
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {ad.status === 'DRAFT' && (
                          <button
                            type="button"
                            onClick={() => void handleSubmitForApproval(ad)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>Submit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={() => setDeleteTarget(ad)}
                          className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title={
                            isLocked
                              ? 'Locked after publication/rejection (admin required)'
                              : 'Delete Advertisement'
                          }
                        >
                          <Trash2 className="w-4 h-4" />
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
      </div>

      {/* Create / Edit Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
                {editingAd ? 'Edit Advertisement Draft' : 'Create Compliant Advertisement'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAd} className="p-6 overflow-y-auto space-y-4">
              {!editingAd && templates.length > 0 && (
                <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Apply Template:</span>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleApplyTemplate(e.target.value);
                    }}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Choose a saved template...</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.category})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AdCategory)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Authorized Advertiser Account
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    disabled={Boolean(editingAd)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  >
                    {accounts.length === 0 ? (
                      <option value="">No authorized accounts available</option>
                    ) : (
                      accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountCode} — {acc.advertiserName}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Advertisement Title
                  </label>
                  <button
                    type="button"
                    onClick={handleAiAssist}
                    disabled={aiAssisting}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiAssisting ? 'Refining Copy...' : 'Refine Copy with Gemini'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  minLength={3}
                  maxLength={140}
                  placeholder="e.g. Women Seek Men — Refined Evening Companionship in Midtown"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Description Body
                </label>
                <textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  minLength={10}
                  maxLength={2000}
                  placeholder="Clear, compliant adult advertisement copy for manual review..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    US State
                  </label>
                  <select
                    value={targetState}
                    onChange={(e) => handleStateChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {US_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    City
                  </label>
                  <select
                    value={targetCity}
                    onChange={(e) => {
                      const cityName = e.target.value;
                      setTargetCity(cityName);
                      const found = stateCities.find((c) => c.name === cityName);
                      if (found) setTargetZip(found.zipCodes[0] || targetZip);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {stateCities.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ZIP Code
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={10}
                    value={targetZip}
                    onChange={(e) => setTargetZip(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Authorized Image URLs (one per line, https only)
                  </label>
                  <textarea
                    rows={2}
                    value={imageUrlsInput}
                    onChange={(e) => setImageUrlsInput(e.target.value)}
                    placeholder="https://example.com/authorized-media.jpg"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                {!editingAd && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Environment Scope
                    </label>
                    <select
                      value={environment}
                      onChange={(e) => setEnvironment(e.target.value as EnvironmentMode)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="production">Production</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setTemplateModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Save as Template</span>
                </button>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : editingAd ? 'Save Changes' : 'Save Draft'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Save Template Sub-Modal */}
      {templateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveAsTemplate}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
              Save Advertisement Template
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Template Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="e.g. Women Seek Men — Major Metro"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                Save Template
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preview & 7-Step Publishing Workflow Modal */}
      {previewAd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
                  Live Preview & 7-Step Publishing Workflow
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manual handoff & confirmation reference verification
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAd(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* 7-step progress indicator */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                  Publishing Compliance Pipeline
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {WORKFLOW_STEPS.map((label, idx) => {
                    const stepNum = idx + 1;
                    const currentStep = getWorkflowStepIndex(previewAd);
                    const done = stepNum <= currentStep;
                    return (
                      <div
                        key={label}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
                          done
                            ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Ad Preview Card */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 bg-slate-50 dark:bg-slate-950/60 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-mono text-blue-600 dark:text-blue-400">
                    {previewAd.category} · {previewAd.targetCity}, {previewAd.targetState} {previewAd.targetZip}
                  </span>
                  <StatusLabel status={previewAd.status} />
                </div>
                <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100">{previewAd.title}</h4>
                <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {previewAd.description}
                </p>
                {previewAd.imageUrls && previewAd.imageUrls.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2">
                    {previewAd.imageUrls.map((url) => (
                      <div
                        key={url}
                        className="aspect-video rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center"
                      >
                        <img
                          src={url}
                          alt="Authorized advertisement media"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>No authorized media attachments attached.</span>
                  </div>
                )}
              </div>

              {/* Action Controls by Workflow State */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-4">
                {!hasCompletedAgeVerification(previewAd.accountId, verifications, Date.now(), previewAd.environment) && (
                  <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                    <span>
                      Mandatory 18+ / AgeSmart.eu verification for <strong>{previewAd.accountCode}</strong> is incomplete.
                      Publishing is blocked until age verification succeeds.
                    </span>
                    {onNavigateToVerifications && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewAd(null);
                          onNavigateToVerifications();
                        }}
                        className="font-semibold underline whitespace-nowrap cursor-pointer"
                      >
                        Verify in Verifications
                      </button>
                    )}
                  </div>
                )}

                {previewAd.status === 'DRAFT' && (
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Step 5: Submit this draft to Administrator Approval Checkpoints before manual publishing.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleSubmitForApproval(previewAd)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium whitespace-nowrap cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>Submit for Approval</span>
                    </button>
                  </div>
                )}

                {previewAd.status === 'PENDING_APPROVAL' && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    Waiting on Administrator decision in Campaigns & Approval Checkpoints (
                    {approvalRequests.filter((r) => r.targetId === previewAd.id && r.status === 'PENDING').length} pending
                    checkpoint).
                  </p>
                )}

                {(previewAd.status === 'APPROVED_READY' || previewAd.status === 'MANUAL_PUBLISH_REQUIRED') && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <span>
                        Step 6–7: Complete manual posting on the authorized advertiser portal, then enter the issued
                        confirmation reference ID.
                      </span>
                      <a
                        href="https://megapersonals.eu/users/register"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <span>Authorized Portal</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={confirmationRefInput}
                        onChange={(e) => setConfirmationRefInput(e.target.value)}
                        placeholder="Enter platform confirmation ref (e.g. MP-CONF-90412)"
                        className="flex-1 px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={confirmingPublish}
                        onClick={() => void handleRecordConfirmation(previewAd)}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium whitespace-nowrap disabled:opacity-50 cursor-pointer"
                      >
                        {confirmingPublish ? 'Recording...' : 'Record Confirmation ID'}
                      </button>
                    </div>
                  </div>
                )}

                {previewAd.status === 'PUBLISHED_CONFIRMED' && (
                  <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400">
                    <span>Verified & Published Confirmation ID:</span>
                    <span className="font-mono font-semibold">{previewAd.confirmationRef}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Advertisement"
        description={`Remove advertisement "${deleteTarget?.title}"? This action cannot be undone.`}
        confirmLabel="Delete Advertisement"
        destructive
        busy={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await onDeleteAd(deleteTarget.id);
            setDeleteTarget(null);
            onNotify('Advertisement Deleted', 'Advertisement record removed.', 'info');
          } catch (err) {
            onNotify('Delete Failed', err instanceof Error ? err.message : 'Unable to delete advertisement.', 'error');
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
