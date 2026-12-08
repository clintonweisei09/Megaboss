import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ShieldCheck,
  Phone,
  UserCheck,
  FileCheck2,
  ExternalLink,
  RefreshCw,
  BellRing,
  CalendarClock,
  FileSpreadsheet,
  FileJson,
  KeyRound,
  AlertTriangle,
  CheckCircle2,
  Plug,
} from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { apiFetch, apiFetchRaw } from '../lib/apiClient.ts';
import { exportVerificationsToCsv, hasCompletedAgeVerification } from '../lib/csvUtils.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type {
  AdvertiserAccount,
  AutomationTask,
  EnvironmentMode,
  NavSection,
  VerificationProviderStatusItem,
  VerificationProvidersResponse,
  VerificationRecord,
  VerificationRecordStatus,
  VerificationType,
} from '../types/megamanager.ts';

interface VerificationManagementViewProps {
  verifications: VerificationRecord[];
  accounts: AdvertiserAccount[];
  userEmail: string;
  canApprove: boolean;
  integrationsTabEnabled?: boolean;
  onCreateVerification: (
    payload: Omit<VerificationRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<string>;
  onUpdateVerification: (
    id: string,
    updates: Partial<VerificationRecord>,
    actionLabel?: string
  ) => Promise<void>;
  onNotifyAdmins: (title: string, message: string, severity: 'info' | 'warning' | 'success' | 'error') => Promise<void>;
  onScheduleReminderTask: (
    payload: Omit<AutomationTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onNavigate: (section: NavSection) => void;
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

const CHANNEL_LABELS: Record<VerificationType, string> = {
  PHONE: 'Phone OTP',
  AGE_18: 'Age (18+)',
  AGESMART_EU: 'AgeSmart.eu',
  IDENTITY: 'Identity Verification',
  KYC: 'KYC Review',
};

export function VerificationManagementView({
  verifications,
  accounts,
  userEmail,
  canApprove,
  integrationsTabEnabled = false,
  onCreateVerification,
  onUpdateVerification,
  onNotifyAdmins,
  onScheduleReminderTask,
  onNavigate,
  onNotify,
}: VerificationManagementViewProps) {
  const [providers, setProviders] = useState<VerificationProviderStatusItem[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | VerificationType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | VerificationRecordStatus>('ALL');

  // Workflow Form
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [activeChannel, setActiveChannel] = useState<VerificationType>('PHONE');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [providerRefInput, setProviderRefInput] = useState('');
  const [kycNotesInput, setKycNotesInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastWorkflowNotice, setLastWorkflowNotice] = useState<{
    status: 'NOT_CONFIGURED' | 'DISABLED' | 'CONFIGURATION_REQUIRED' | 'INFO' | 'ERROR';
    message: string;
    missingEnvVars?: string[];
  } | null>(null);

  // Syncing & Review
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<VerificationRecord | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'APPROVED' | 'REJECTED' | 'EXPIRED'>('APPROVED');
  const [reviewNotesModal, setReviewNotesModal] = useState('');
  const [reviewRefModal, setReviewRefModal] = useState('');
  const [reviewConfirmOpen, setReviewConfirmOpen] = useState(false);
  const [savingReview, setSavingReview] = useState(false);

  const effectiveAccountId = selectedAccountId || accounts[0]?.id || '';
  const selectedAccount = useMemo(
    () => accounts.find((a) => a.id === effectiveAccountId) || null,
    [accounts, effectiveAccountId]
  );

  const accountNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const acc of accounts) {
      map[acc.id] = acc.advertiserName;
    }
    return map;
  }, [accounts]);

  const fetchProviders = async () => {
    setLoadingProviders(true);
    try {
      const res = await apiFetch<VerificationProvidersResponse>('/api/verifications/providers');
      setProviders(res.providers || []);
    } catch (err) {
      onNotify(
        'Provider Status Check Failed',
        err instanceof Error ? err.message : 'Unable to reach verification provider status endpoint.',
        'warning'
      );
    } finally {
      setLoadingProviders(false);
    }
  };

  useEffect(() => {
    void fetchProviders();
  }, []);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  const activeProviderMeta = useMemo(
    () => providers.find((p) => p.channel === activeChannel) || null,
    [providers, activeChannel]
  );

  // Summary metrics (Requirement 7)
  const metrics = useMemo(() => {
    const total = verifications.length;
    const completed = verifications.filter((v) => v.status === 'COMPLETED' || v.status === 'APPROVED').length;
    const pending = verifications.filter(
      (v) => v.status === 'PENDING' || v.status === 'CONFIGURATION_REQUIRED' || v.status === 'NOT_CONFIGURED'
    ).length;
    const failed = verifications.filter((v) => v.status === 'FAILED' || v.status === 'REJECTED').length;
    const expired = verifications.filter((v) => v.status === 'EXPIRED').length;

    const byChannel = (types: VerificationType[]) => {
      const list = verifications.filter((v) => types.includes(v.verificationType));
      return {
        total: list.length,
        verified: list.filter((v) => v.status === 'COMPLETED' || v.status === 'APPROVED').length,
        pending: list.filter(
          (v) => v.status === 'PENDING' || v.status === 'CONFIGURATION_REQUIRED' || v.status === 'NOT_CONFIGURED'
        ).length,
        attention: list.filter((v) => v.status === 'FAILED' || v.status === 'REJECTED' || v.status === 'EXPIRED').length,
      };
    };

    return {
      total,
      completed,
      pending,
      failed,
      expired,
      phone: byChannel(['PHONE']),
      age: byChannel(['AGE_18', 'AGESMART_EU']),
      identity: byChannel(['IDENTITY']),
      kyc: byChannel(['KYC']),
    };
  }, [verifications]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return verifications.filter((v) => {
      if (typeFilter !== 'ALL' && v.verificationType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.accountCode.toLowerCase().includes(q) ||
        v.providerName.toLowerCase().includes(q) ||
        (v.providerRefId || '').toLowerCase().includes(q) ||
        (v.phoneMasked || '').toLowerCase().includes(q)
      );
    });
  }, [verifications, search, typeFilter, statusFilter]);

  const handleRequestOtp = async () => {
    if (!selectedAccount) {
      onNotify('Select Account', 'Choose an authorized advertiser account first.', 'warning');
      return;
    }
    setSubmitting(true);
    setLastWorkflowNotice(null);
    try {
      const { httpStatus, data } = await apiFetchRaw<{
        configured?: boolean;
        disabled?: boolean;
        status: VerificationRecordStatus | 'DISABLED';
        providerName?: string;
        providerRefId?: string;
        phoneMasked?: string;
        missingEnvVars?: string[];
        retryAfterSeconds?: number;
        message?: string;
      }>('/api/verifications/phone/request-otp', {
        method: 'POST',
        body: JSON.stringify({
          phone: phoneInput,
          accountCode: selectedAccount.accountCode,
        }),
      });

      if (httpStatus === 400) {
        setLastWorkflowNotice({ status: 'ERROR', message: data.message || 'Invalid phone number.' });
        onNotify('Phone Validation Error', data.message || 'Invalid phone format.', 'warning');
        return;
      }

      if (httpStatus === 429) {
        if (data.retryAfterSeconds) setOtpCooldown(data.retryAfterSeconds);
        onNotify('OTP Cooldown Active', data.message || 'Wait before requesting a new OTP.', 'warning');
        return;
      }

      const nowIso = new Date().toISOString();
      if (data.status === 'DISABLED' || data.status === 'NOT_CONFIGURED' || data.status === 'CONFIGURATION_REQUIRED' || !data.configured) {
        const noticeStatus =
          data.status === 'DISABLED'
            ? 'DISABLED'
            : data.status === 'CONFIGURATION_REQUIRED'
            ? 'CONFIGURATION_REQUIRED'
            : 'NOT_CONFIGURED';
        setLastWorkflowNotice({
          status: noticeStatus,
          message:
            data.message ||
            `SMS provider is ${noticeStatus.replace(/_/g, ' ')}. External OTP skipped cleanly without blocking.`,
          missingEnvVars: data.missingEnvVars,
        });
        onNotify(
          `SMS Provider: ${noticeStatus.replace(/_/g, ' ')}`,
          data.message || 'Optional Twilio credentials are not set. Configure keys under Integrations when ready.',
          'info'
        );
        return;
      }

      setOtpCooldown(60);
      await onCreateVerification({
        accountId: selectedAccount.id,
        accountCode: selectedAccount.accountCode,
        verificationType: 'PHONE',
        providerName: data.providerName || 'Twilio Verify',
        providerRefId: data.providerRefId || '',
        phoneMasked: data.phoneMasked || '',
        ageConfirmed18Plus: false,
        status: 'PENDING',
        lastCheckedAt: nowIso,
        environment: selectedAccount.environment,
      });
      setLastWorkflowNotice({
        status: 'INFO',
        message: data.message || 'Authorized OTP dispatched.',
      });
      onNotify('OTP Sent', data.message || 'Verification code sent.', 'success');
    } catch (err) {
      onNotify('OTP Request Failed', err instanceof Error ? err.message : 'Unable to send OTP.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmOtp = async () => {
    if (!selectedAccount) return;
    setSubmitting(true);
    setLastWorkflowNotice(null);
    try {
      const { httpStatus, data } = await apiFetchRaw<{
        configured?: boolean;
        status: VerificationRecordStatus | 'DISABLED';
        providerRefId?: string;
        phoneMasked?: string;
        missingEnvVars?: string[];
        verifiedAt?: string;
        message?: string;
      }>('/api/verifications/phone/confirm-otp', {
        method: 'POST',
        body: JSON.stringify({
          phone: phoneInput,
          code: otpInput,
        }),
      });

      if (httpStatus === 400) {
        onNotify('Validation Error', data.message || 'Invalid OTP input.', 'warning');
        return;
      }

      if (data.status === 'DISABLED' || data.status === 'NOT_CONFIGURED' || data.status === 'CONFIGURATION_REQUIRED' || !data.configured) {
        const noticeStatus =
          data.status === 'DISABLED'
            ? 'DISABLED'
            : data.status === 'CONFIGURATION_REQUIRED'
            ? 'CONFIGURATION_REQUIRED'
            : 'NOT_CONFIGURED';
        setLastWorkflowNotice({
          status: noticeStatus,
          message: data.message || `SMS provider is ${noticeStatus.replace(/_/g, ' ')}.`,
          missingEnvVars: data.missingEnvVars,
        });
        onNotify(
          `SMS Provider: ${noticeStatus.replace(/_/g, ' ')}`,
          data.message || 'External OTP confirmation skipped until optional provider keys are added.',
          'info'
        );
        return;
      }

      const matchingPending = verifications.find(
        (v) => v.accountId === selectedAccount.id && v.verificationType === 'PHONE' && v.status === 'PENDING'
      );
      const nowIso = new Date().toISOString();

      if (matchingPending) {
        await onUpdateVerification(
          matchingPending.id,
          {
            status: data.status,
            providerRefId: data.providerRefId || matchingPending.providerRefId || '',
            verifiedAt: data.verifiedAt || matchingPending.verifiedAt || '',
            lastCheckedAt: nowIso,
          },
          data.status === 'COMPLETED' ? 'PHONE_OTP_COMPLETED' : 'PHONE_OTP_FAILED'
        );
      } else {
        await onCreateVerification({
          accountId: selectedAccount.id,
          accountCode: selectedAccount.accountCode,
          verificationType: 'PHONE',
          providerName: 'Twilio Verify',
          providerRefId: data.providerRefId || '',
          phoneMasked: data.phoneMasked || '',
          ageConfirmed18Plus: false,
          status: data.status,
          verifiedAt: data.verifiedAt || '',
          lastCheckedAt: nowIso,
          environment: selectedAccount.environment,
        });
      }

      setOtpInput('');
      onNotify(
        data.status === 'COMPLETED' ? 'Phone Verified' : 'OTP Check Failed',
        data.message || 'Verification updated.',
        data.status === 'COMPLETED' ? 'success' : 'error'
      );
    } catch (err) {
      onNotify('OTP Confirm Failed', err instanceof Error ? err.message : 'Unable to confirm OTP.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartAgeSmartSession = async () => {
    if (!selectedAccount) {
      onNotify('Select Account', 'Choose an authorized advertiser account first.', 'warning');
      return;
    }
    setSubmitting(true);
    setLastWorkflowNotice(null);
    try {
      const { httpStatus, data } = await apiFetchRaw<{
        configured?: boolean;
        status: VerificationRecordStatus | 'DISABLED';
        officialPortalUrl: string;
        verificationUrl?: string;
        providerRefId?: string;
        missingEnvVars?: string[];
        message?: string;
      }>('/api/verifications/agesmart/session', {
        method: 'POST',
        body: JSON.stringify({ accountCode: selectedAccount.accountCode }),
      });

      if (httpStatus >= 400) {
        setLastWorkflowNotice({
          status: 'ERROR',
          message: data.message || `AgeSmart.eu session request failed (HTTP ${httpStatus}).`,
        });
        onNotify('AgeSmart Session Error', data.message || `HTTP ${httpStatus}`, 'error');
        return;
      }

      const nowIso = new Date().toISOString();
      if (!data.configured || data.status === 'DISABLED' || data.status === 'NOT_CONFIGURED' || data.status === 'CONFIGURATION_REQUIRED') {
        const noticeStatus =
          data.status === 'DISABLED'
            ? 'DISABLED'
            : data.status === 'CONFIGURATION_REQUIRED'
            ? 'CONFIGURATION_REQUIRED'
            : 'NOT_CONFIGURED';
        setLastWorkflowNotice({
          status: noticeStatus,
          message:
            data.message ||
            'AgeSmart.eu API keys are optional and currently not configured. Direct users to the official https://agesmart.eu portal.',
          missingEnvVars: data.missingEnvVars,
        });
        onNotify(
          `AgeSmart.eu: ${noticeStatus.replace(/_/g, ' ')}`,
          'You can open https://agesmart.eu directly or configure optional server credentials in Integrations.',
          'info'
        );
        return;
      }

      await onCreateVerification({
        accountId: selectedAccount.id,
        accountCode: selectedAccount.accountCode,
        verificationType: activeChannel,
        providerName: 'AgeSmart.eu',
        providerRefId: data.providerRefId || providerRefInput.trim() || '',
        ageConfirmed18Plus: false,
        status: data.status,
        lastCheckedAt: nowIso,
        environment: selectedAccount.environment,
      });
      setLastWorkflowNotice({
        status: 'INFO',
        message: `AgeSmart.eu session created (${data.providerRefId || 'Pending'}). Open the official verification link to complete 18+ confirmation.`,
      });
      onNotify('AgeSmart.eu Session Created', data.message || 'Verification session started.', 'success');
    } catch (err) {
      onNotify('AgeSmart Request Failed', err instanceof Error ? err.message : 'Unable to reach AgeSmart.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitProviderReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) {
      onNotify('Select Account', 'Choose an authorized advertiser account first.', 'warning');
      return;
    }
    const cleanRef = providerRefInput.trim();
    if (cleanRef.length < 3) {
      onNotify('Reference ID Required', 'Enter a provider reference ID (minimum 3 characters).', 'warning');
      return;
    }

    setSubmitting(true);
    setLastWorkflowNotice(null);
    const nowIso = new Date().toISOString();
    const isConfigured = Boolean(activeProviderMeta?.configured);

    try {
      const initialStatus: VerificationRecordStatus = isConfigured ? 'PENDING' : 'NOT_CONFIGURED';
      await onCreateVerification({
        accountId: selectedAccount.id,
        accountCode: selectedAccount.accountCode,
        verificationType: activeChannel,
        providerName: activeProviderMeta?.providerName || CHANNEL_LABELS[activeChannel],
        providerRefId: cleanRef,
        ageConfirmed18Plus: false,
        kycDecisionNotes: kycNotesInput.trim() || undefined,
        status: initialStatus,
        lastCheckedAt: nowIso,
        environment: selectedAccount.environment,
      });

      if (!isConfigured) {
        setLastWorkflowNotice({
          status: 'NOT_CONFIGURED',
          message: `Saved reference ${cleanRef} (${initialStatus.replace(/_/g, ' ')}). Automated provider sync is optional and skipped when server keys are omitted; admins can still review manually.`,
          missingEnvVars: activeProviderMeta?.missingEnvVars,
        });
      } else {
        setLastWorkflowNotice({
          status: 'INFO',
          message: `Logged reference ${cleanRef} as PENDING. Run Provider Sync to verify status or perform admin KYC review.`,
        });
      }

      setProviderRefInput('');
      setKycNotesInput('');
      onNotify(
        isConfigured ? 'Verification Request Logged' : 'Reference Saved (Manual / Optional Sync)',
        `Reference ${cleanRef} recorded for ${selectedAccount.accountCode}.`,
        isConfigured ? 'success' : 'info'
      );
    } catch (err) {
      onNotify('Create Failed', err instanceof Error ? err.message : 'Unable to save verification record.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncRecord = async (record: VerificationRecord) => {
    setSyncingId(record.id);
    try {
      const { httpStatus, data } = await apiFetchRaw<{
        configured?: boolean;
        disabled?: boolean;
        status: VerificationRecordStatus | 'DISABLED';
        checkedAt: string;
        message?: string;
      }>('/api/verifications/sync', {
        method: 'POST',
        body: JSON.stringify({
          verificationType: record.verificationType,
          providerRefId: record.providerRefId || '',
        }),
      });

      if (httpStatus >= 400) {
        onNotify('Sync Failed', data.message || `Provider sync returned HTTP ${httpStatus}.`, 'error');
        return;
      }

      if (data.disabled || !data.configured || data.status === 'DISABLED' || data.status === 'NOT_CONFIGURED') {
        await onUpdateVerification(
          record.id,
          {
            lastCheckedAt: data.checkedAt || new Date().toISOString(),
          },
          'OPTIONAL_PROVIDER_CHECK'
        );
        onNotify(
          data.disabled ? 'Integration Disabled' : 'External Sync Skipped (Not Configured)',
          data.message || 'Optional provider credentials not set; existing verification status preserved.',
          'info'
        );
        return;
      }

      const nextStatus = data.status as VerificationRecordStatus;
      const isAgeChannel = record.verificationType === 'AGE_18' || record.verificationType === 'AGESMART_EU';
      const isDone = nextStatus === 'COMPLETED' || nextStatus === 'APPROVED';

      await onUpdateVerification(
        record.id,
        {
          status: nextStatus,
          lastCheckedAt: data.checkedAt || new Date().toISOString(),
          verifiedAt: isDone ? record.verifiedAt || new Date().toISOString() : record.verifiedAt,
          ageConfirmed18Plus: isAgeChannel && isDone ? true : record.ageConfirmed18Plus,
        },
        'PROVIDER_STATUS_SYNC'
      );

      onNotify('Provider Synced', data.message || `Updated status to ${nextStatus}.`, 'success');
    } catch (err) {
      onNotify('Sync Failed', err instanceof Error ? err.message : 'Provider sync failed.', 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const handleBatchSyncPending = async () => {
    const candidates = verifications.filter(
      (v) => v.status === 'PENDING' || v.status === 'CONFIGURATION_REQUIRED' || v.status === 'NOT_CONFIGURED'
    );
    if (candidates.length === 0) {
      onNotify('Nothing to Sync', 'No pending verification records found.', 'info');
      return;
    }
    setSyncingAll(true);
    let skippedOptional = 0;
    let updatedCount = 0;
    let errorCount = 0;
    try {
      for (const rec of candidates.slice(0, 10)) {
        try {
          const { httpStatus, data } = await apiFetchRaw<{
            configured?: boolean;
            disabled?: boolean;
            status: VerificationRecordStatus | 'DISABLED';
            checkedAt: string;
          }>('/api/verifications/sync', {
            method: 'POST',
            body: JSON.stringify({
              verificationType: rec.verificationType,
              providerRefId: rec.providerRefId || '',
            }),
          });
          if (httpStatus >= 400) {
            errorCount += 1;
            continue;
          }
          if (!data.configured || data.disabled || data.status === 'DISABLED' || data.status === 'NOT_CONFIGURED') {
            skippedOptional += 1;
            await onUpdateVerification(
              rec.id,
              { lastCheckedAt: data.checkedAt || new Date().toISOString() },
              'OPTIONAL_PROVIDER_CHECK'
            );
            continue;
          }
          await onUpdateVerification(
            rec.id,
            {
              status: data.status as VerificationRecordStatus,
              lastCheckedAt: data.checkedAt || new Date().toISOString(),
            },
            'BATCH_VERIFICATION_SYNC'
          );
          updatedCount += 1;
        } catch {
          errorCount += 1;
        }
      }

      onNotify(
        errorCount > 0 && updatedCount === 0
          ? 'Batch Sync Had Errors'
          : skippedOptional > 0 && updatedCount === 0
          ? 'Optional Providers Skipped'
          : 'Batch Sync Complete',
        errorCount > 0
          ? `Synced ${updatedCount}, skipped ${skippedOptional} optional, ${errorCount} failed.`
          : skippedOptional > 0
          ? `Synced ${updatedCount} record(s); skipped ${skippedOptional} unconfigured or disabled optional provider(s).`
          : `Synchronized ${updatedCount} verification record(s) with authorized providers.`,
        errorCount > 0 ? 'warning' : updatedCount > 0 ? 'success' : 'info'
      );
    } catch (err) {
      onNotify('Batch Sync Failed', err instanceof Error ? err.message : 'Unable to run batch sync.', 'error');
    } finally {
      setSyncingAll(false);
    }
  };

  const handleOpenReviewModal = (record: VerificationRecord) => {
    setReviewTarget(record);
    setReviewDecision('APPROVED');
    setReviewNotesModal(record.kycDecisionNotes || '');
    setReviewRefModal(record.providerRefId || '');
  };

  const handleConfirmManualReview = async () => {
    if (!reviewTarget || !canApprove) return;
    if (!reviewNotesModal.trim()) {
      onNotify('Review Notes Required', 'Document administrator KYC/compliance verification notes.', 'warning');
      return;
    }
    setSavingReview(true);
    try {
      const nowIso = new Date().toISOString();
      const isApproved = reviewDecision === 'APPROVED';
      const isAgeChannel = reviewTarget.verificationType === 'AGE_18' || reviewTarget.verificationType === 'AGESMART_EU';
      await onUpdateVerification(
        reviewTarget.id,
        {
          status: reviewDecision,
          providerRefId: reviewRefModal.trim() || reviewTarget.providerRefId || '',
          kycDecisionNotes: reviewNotesModal.trim(),
          reviewerEmail: userEmail,
          verifiedAt: isApproved ? nowIso : reviewTarget.verifiedAt,
          lastCheckedAt: nowIso,
          ageConfirmed18Plus: isAgeChannel ? isApproved : reviewTarget.ageConfirmed18Plus,
        },
        `ADMIN_KYC_${reviewDecision}`
      );
      setReviewConfirmOpen(false);
      setReviewTarget(null);
      onNotify('Review Recorded', `${reviewTarget.accountCode} verification marked ${reviewDecision}.`, 'success');
    } catch (err) {
      onNotify('Review Failed', err instanceof Error ? err.message : 'Unable to save review.', 'error');
    } finally {
      setSavingReview(false);
    }
  };

  const handleNotifyPendingAdmins = async () => {
    const pendingList = verifications.filter(
      (v) => v.status === 'PENDING' || v.status === 'CONFIGURATION_REQUIRED' || v.status === 'EXPIRED'
    );
    try {
      await onNotifyAdmins(
        'Verification Compliance Digest',
        `${pendingList.length} verification record(s) require attention (${metrics.pending} pending/config, ${metrics.expired} expired).`,
        pendingList.length > 0 ? 'warning' : 'info'
      );
      onNotify('Administrators Notified', 'Verification compliance notification dispatched to Activity Logs.', 'success');
    } catch (err) {
      onNotify('Notification Failed', err instanceof Error ? err.message : 'Unable to dispatch notification.', 'error');
    }
  };

  const handleScheduleReminder = async (accountCode: string, env: EnvironmentMode) => {
    try {
      await onScheduleReminderTask({
        name: `Verification Reminder & Status Check — ${accountCode}`,
        taskType: 'VERIFICATION_REMINDER',
        targetId: accountCode,
        status: 'QUEUED',
        scheduleCron: '0 */12 * * *',
        retryCount: 0,
        maxRetries: 3,
        requiresManualApproval: false,
        environment: env,
      });
      onNotify('Reminder Scheduled', `Queued permitted verification reminder task for ${accountCode}.`, 'success');
    } catch (err) {
      onNotify('Schedule Failed', err instanceof Error ? err.message : 'Unable to schedule verification reminder.', 'error');
    }
  };

  const handleExportCsv = () => {
    const csv = exportVerificationsToCsv(filteredRecords);
    downloadBlob(
      `megamanager-verifications-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    onNotify('Verification CSV Exported', `Downloaded ${filteredRecords.length} verification record(s).`, 'success');
  };

  const handleExportJson = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      summary: metrics,
      providers: providers.map(({ channel, providerName, status, configured, missingEnvVars }) => ({
        channel,
        providerName,
        status,
        configured,
        missingEnvVars,
      })),
      records: filteredRecords,
    };
    downloadBlob(
      `megamanager-verifications-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json;charset=utf-8;'
    );
    onNotify('Verification JSON Exported', 'Verification audit bundle downloaded.', 'success');
  };

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Compliance · Verifications"
        title="Verification & KYC Management"
        description="Orchestrate authorized Phone OTP, 18+ Age Verification, AgeSmart.eu sessions, third-party Identity checks, and administrator-reviewed KYC workflows without ever fabricating or bypassing compliance gates."
        icon={ShieldCheck}
        stats={[
          {
            label: 'Total Requests',
            value: metrics.total,
            hint: 'All verification tracks',
            active: statusFilter === 'ALL',
            onClick: () => setStatusFilter('ALL'),
          },
          {
            label: 'Completed / Approved',
            value: metrics.completed,
            hint: 'Filter verified',
            active: statusFilter === 'COMPLETED',
            onClick: () => setStatusFilter('COMPLETED'),
            tone: 'emerald',
          },
          {
            label: 'Pending / Config Req',
            value: metrics.pending,
            hint: 'Awaiting provider or setup',
            active: statusFilter === 'PENDING',
            onClick: () => setStatusFilter('PENDING'),
            tone: metrics.pending > 0 ? 'amber' : 'default',
          },
          {
            label: 'Failed / Expired',
            value: metrics.failed + metrics.expired,
            hint: `${metrics.failed} failed · ${metrics.expired} expired`,
            active: statusFilter === 'EXPIRED',
            onClick: () => setStatusFilter('EXPIRED'),
            tone: metrics.failed + metrics.expired > 0 ? 'red' : 'default',
          },
        ]}
        actions={[
          {
            label: syncingAll ? 'Syncing Providers...' : 'Sync Provider Statuses',
            icon: RefreshCw,
            onClick: () => void handleBatchSyncPending(),
            disabled: syncingAll,
          },
          {
            label: 'Export Verification CSV',
            icon: FileSpreadsheet,
            onClick: handleExportCsv,
            variant: 'primary',
          },
        ]}
        guideTitle="Non-Bypass Verification & Publishing Policy"
        steps={[
          {
            step: '01',
            title: 'Reference-Only Storage',
            description: 'Store provider reference IDs and masked phone numbers—never raw ID documents or secrets.',
          },
          {
            step: '02',
            title: 'Optional Provider Keys',
            description: 'Unconfigured SMS, AgeSmart.eu, Identity, or KYC APIs report NOT CONFIGURED cleanly without blocking.',
          },
          {
            step: '03',
            title: 'Compliance & Expiry Tracking',
            description: 'Verified 18+ checks enforce publishing gates and track provider expiration dates cleanly.',
          },
        ]}
      />

      {/* Requirement 7: Detailed 5-Summary + 4-Channel Status Matrix */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Verification Requests', val: metrics.total, tone: 'text-slate-900 dark:text-slate-100' },
          { label: 'Completed Verifications', val: metrics.completed, tone: 'text-emerald-700 dark:text-emerald-400' },
          { label: 'Pending Verifications', val: metrics.pending, tone: 'text-amber-700 dark:text-amber-400' },
          { label: 'Failed Verifications', val: metrics.failed, tone: 'text-red-700 dark:text-red-400' },
          { label: 'Expired Verifications', val: metrics.expired, tone: 'text-red-700 dark:text-red-400' },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
            <p className={`mt-1 text-2xl font-bold font-mono tabular-nums ${item.tone}`}>{item.val}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Phone Verification Status', data: metrics.phone, icon: Phone, filter: 'PHONE' as VerificationType },
          { label: 'Age Verification (18+ / AgeSmart)', data: metrics.age, icon: ShieldCheck, filter: 'AGE_18' as VerificationType },
          { label: 'Identity Verification Status', data: metrics.identity, icon: UserCheck, filter: 'IDENTITY' as VerificationType },
          { label: 'KYC Status', data: metrics.kyc, icon: FileCheck2, filter: 'KYC' as VerificationType },
        ].map((ch) => {
          const Icon = ch.icon;
          return (
            <motion.button
              key={ch.label}
              type="button"
              whileHover={{ y: -1 }}
              onClick={() => setTypeFilter(typeFilter === ch.filter ? 'ALL' : ch.filter)}
              className={`text-left bg-white dark:bg-slate-900 border rounded-xl p-4 space-y-2 transition-colors cursor-pointer ${
                typeFilter === ch.filter
                  ? 'border-blue-500 dark:border-blue-400'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{ch.label}</span>
                <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              </div>
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-400">{ch.data.verified} verified</span>
                <span className="text-amber-700 dark:text-amber-400">{ch.data.pending} pending</span>
                <span className="text-red-700 dark:text-red-400">{ch.data.attention} failed/exp</span>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Requirement 3, 5, 10: Provider Integration Status Matrix */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
              Optional Verification Provider Integrations (Server Credentials)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              External credentials are optional during development. Unconfigured integrations skip cleanly without blocking MegaManager workflows.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchProviders()}
              disabled={loadingProviders}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingProviders ? 'animate-spin' : ''}`} />
              <span>Refresh Providers</span>
            </button>
            {integrationsTabEnabled && (
              <button
                type="button"
                onClick={() => onNavigate('integrations')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
              >
                <Plug className="w-3.5 h-3.5" />
                <span>Manage Integrations</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('tokens')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Token Governance</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {providers.map((p) => (
            <div
              key={p.channel}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {CHANNEL_LABELS[p.channel]}
                  </span>
                </div>
                <StatusLabel status={p.status} />
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {p.providerName}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{p.notes}</p>
              </div>
              <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                {p.missingEnvVars.length > 0 && (
                  <p
                    className={`text-[11px] font-mono break-all ${
                      p.status === 'CONFIGURATION_REQUIRED'
                        ? 'text-amber-800 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {p.status === 'CONFIGURATION_REQUIRED' ? 'Needs: ' : 'Optional: '}
                    {p.missingEnvVars.join(', ')}
                  </p>
                )}
                {p.officialPortalUrl && (
                  <a
                    href={p.officialPortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <span>Official AgeSmart.eu Portal</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Verification Workflows */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
              Run Verification Workflow
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select an authorized advertiser account and verification channel
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={effectiveAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              aria-label="Select advertiser account for verification"
            >
              {accounts.length === 0 ? (
                <option value="">No authorized accounts available</option>
              ) : (
                accounts.map((acc) => {
                  const ageOk = hasCompletedAgeVerification(acc.id, verifications, Date.now(), acc.environment);
                  return (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountCode} — {acc.advertiserName} ({ageOk ? '18+ Verified' : '18+ Incomplete'})
                    </option>
                  );
                })
              )}
            </select>

            {selectedAccount && (
              <span
                className={`text-xs font-medium ${
                  hasCompletedAgeVerification(selectedAccount.id, verifications, Date.now(), selectedAccount.environment)
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {hasCompletedAgeVerification(selectedAccount.id, verifications, Date.now(), selectedAccount.environment)
                  ? '18+ Publishing Gate: Cleared'
                  : '18+ Publishing Gate: Blocked Until Verified'}
              </span>
            )}
          </div>
        </div>

        {/* Channel Switcher */}
        <div className="flex flex-wrap gap-2">
          {(['PHONE', 'AGE_18', 'AGESMART_EU', 'IDENTITY', 'KYC'] as VerificationType[]).map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => {
                setActiveChannel(ch);
                setLastWorkflowNotice(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                activeChannel === ch
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {CHANNEL_LABELS[ch]}
            </button>
          ))}
        </div>

        {lastWorkflowNotice && (
          <div
            className={`p-3.5 rounded-lg border text-xs flex items-start justify-between gap-3 ${
              lastWorkflowNotice.status === 'CONFIGURATION_REQUIRED'
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                : lastWorkflowNotice.status === 'ERROR'
                ? 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-800 text-red-900 dark:text-red-200'
                : 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-medium">{lastWorkflowNotice.message}</p>
                {lastWorkflowNotice.missingEnvVars && lastWorkflowNotice.missingEnvVars.length > 0 && (
                  <p className="font-mono text-[11px]">
                    Optional server env vars: {lastWorkflowNotice.missingEnvVars.join(', ')}
                  </p>
                )}
              </div>
            </div>
            {integrationsTabEnabled && (
              <button
                type="button"
                onClick={() => onNavigate('integrations')}
                className="text-xs font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Integrations
              </button>
            )}
          </div>
        )}

        {/* Channel-Specific Controls */}
        {activeChannel === 'PHONE' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                1. Phone Entry & Authorized OTP Delivery
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Validates US/E.164 numbers and stores only masked digits (`***-***-1234`). Rate-limited to 1 request per 60s.
              </p>
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+1 415 555 0199"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={submitting || otpCooldown > 0 || !selectedAccount}
                onClick={() => void handleRequestOtp()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>
                  {otpCooldown > 0
                    ? `Request New OTP (${otpCooldown}s)`
                    : submitting
                    ? 'Contacting Provider...'
                    : 'Send Verification OTP'}
                </span>
              </button>
            </div>

            <div className="space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                2. Confirm Received OTP Code
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Submits the 4–10 digit SMS verification code directly to the configured SMS verification provider.
              </p>
              <input
                type="text"
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value)}
                placeholder="Enter OTP code"
                maxLength={10}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={submitting || !otpInput.trim() || !selectedAccount}
                onClick={() => void handleConfirmOtp()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm OTP with Provider</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitProviderReference} className="space-y-4">
            {(activeChannel === 'AGESMART_EU' || activeChannel === 'AGE_18') && (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Official AgeSmart.eu Verification Flow
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Start an official AgeSmart.eu API verification session or direct advertisers to complete age verification on AgeSmart.eu.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={activeProviderMeta?.officialPortalUrl || 'https://agesmart.eu'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900"
                  >
                    <span>Official AgeSmart.eu Page</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    disabled={submitting || !selectedAccount}
                    onClick={() => void handleStartAgeSmartSession()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Create API Session</span>
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Authorized Provider Reference / Session ID (Never Upload Raw ID Documents)
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={providerRefInput}
                  onChange={(e) => setProviderRefInput(e.target.value)}
                  placeholder="e.g. ASM-2026-90412 or KYC-REF-8821"
                  maxLength={128}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Compliance / Review Notes (Optional)
                </label>
                <input
                  type="text"
                  value={kycNotesInput}
                  onChange={(e) => setKycNotesInput(e.target.value)}
                  placeholder="Verification tracking context or authorized submission reference"
                  maxLength={500}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Provider status:{' '}
                <strong className="font-mono">{activeProviderMeta?.status || 'NOT_CONFIGURED'}</strong>. Records remain{' '}
                <span className="font-mono">PENDING</span> or <span className="font-mono">NOT CONFIGURED</span> until verified.
              </p>
              <button
                type="submit"
                disabled={submitting || !selectedAccount}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Recording...' : `Record ${CHANNEL_LABELS[activeChannel]} Request`}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Automation & Reporting Actions Bar (Requirement 8) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleBatchSyncPending()}
            disabled={syncingAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            <span>Auto-Sync Pending Verifications</span>
          </button>
          <button
            type="button"
            onClick={() => void handleNotifyPendingAdmins()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>Notify Admins of Pending</span>
          </button>
          {selectedAccount && (
            <button
              type="button"
              onClick={() => void handleScheduleReminder(selectedAccount.accountCode, selectedAccount.environment)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Schedule Reminder ({selectedAccount.accountCode})</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Verification CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Verification JSON</span>
          </button>
        </div>
      </div>

      {/* Filters + Verification Records Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search account code, provider, reference ID, or masked phone..."
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Types</option>
            <option value="PHONE">Phone OTP</option>
            <option value="AGE_18">Age (18+)</option>
            <option value="AGESMART_EU">AgeSmart.eu</option>
            <option value="IDENTITY">Identity</option>
            <option value="KYC">KYC</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Statuses</option>
            <option value="NOT_CONFIGURED">NOT CONFIGURED</option>
            <option value="CONFIGURATION_REQUIRED">CONFIGURATION REQUIRED</option>
            <option value="PENDING">PENDING</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="APPROVED">APPROVED</option>
            <option value="FAILED">FAILED</option>
            <option value="REJECTED">REJECTED</option>
            <option value="EXPIRED">EXPIRED</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-4">Account</th>
                <th className="py-3 px-4">Type & Provider</th>
                <th className="py-3 px-4">Reference / Masked Info</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Timestamps</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No verification records match your current filters.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const advertiserName = accountNameById[rec.accountId];
                  return (
                  <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      {advertiserName && (
                        <p className={`text-xs ${DISPLAY_COLORS.name}`}>{advertiserName}</p>
                      )}
                      <p className={`text-xs ${DISPLAY_COLORS.code}`}>
                        {rec.accountCode}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Production
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className={`text-xs ${DISPLAY_COLORS.action}`}>
                        {CHANNEL_LABELS[rec.verificationType]}
                      </p>
                      <p className={`text-xs ${DISPLAY_COLORS.category}`}>{rec.providerName}</p>
                      {rec.isDemoSimulated && (
                        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                          DEMO ONLY · Simulated (Not Genuine Verification)
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {rec.providerRefId && (
                        <p className={DISPLAY_COLORS.code}>Ref: {rec.providerRefId}</p>
                      )}
                      {rec.phoneMasked && (
                        <p className={DISPLAY_COLORS.phone}>Phone: {rec.phoneMasked}</p>
                      )}
                      {rec.reviewerEmail && (
                        <p className={DISPLAY_COLORS.email}>Reviewer: {rec.reviewerEmail}</p>
                      )}
                      {rec.kycDecisionNotes && (
                        <p className="text-slate-500 dark:text-slate-400 truncate max-w-xs">{rec.kycDecisionNotes}</p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={rec.status} />
                    </td>
                    <td className={`py-3 px-4 text-[11px] space-y-0.5 whitespace-nowrap ${DISPLAY_COLORS.timestamp}`}>
                      {rec.verifiedAt && <p>Verified: {rec.verifiedAt.slice(0, 10)}</p>}
                      {rec.expiresAt && <p>Expires: {rec.expiresAt.slice(0, 10)}</p>}
                      {rec.lastCheckedAt && <p>Checked: {rec.lastCheckedAt.slice(0, 10)}</p>}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={syncingId === rec.id}
                          onClick={() => void handleSyncRecord(rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${syncingId === rec.id ? 'animate-spin' : ''}`} />
                          <span>Sync</span>
                        </button>
                        {canApprove && (
                          <button
                            type="button"
                            onClick={() => handleOpenReviewModal(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
                          >
                            <FileCheck2 className="w-3 h-3" />
                            <span>Review</span>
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

      {/* Admin Manual KYC / Verification Review Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl">
            <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
              Administrator Manual KYC / Verification Review
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Account: <span className={DISPLAY_COLORS.code}>{reviewTarget.accountCode}</span>
              {accountNameById[reviewTarget.accountId] && (
                <>
                  {' '}· <span className={DISPLAY_COLORS.name}>{accountNameById[reviewTarget.accountId]}</span>
                </>
              )}{' '}
              · Channel: <span className={DISPLAY_COLORS.action}>{CHANNEL_LABELS[reviewTarget.verificationType]}</span>
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Decision</label>
              <select
                value={reviewDecision}
                onChange={(e) => setReviewDecision(e.target.value as typeof reviewDecision)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="APPROVED">APPROVED (Verified & Authorized)</option>
                <option value="REJECTED">REJECTED (Compliance Hold)</option>
                <option value="EXPIRED">EXPIRED (Requires Re-Verification)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Provider Reference ID
              </label>
              <input
                type="text"
                maxLength={128}
                value={reviewRefModal}
                onChange={(e) => setReviewRefModal(e.target.value)}
                placeholder="Authorized provider reference ID"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Audit Decision Notes (Required)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={reviewNotesModal}
                onChange={(e) => setReviewNotesModal(e.target.value)}
                placeholder="Document authorized review outcome and evidence..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setReviewConfirmOpen(true)}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
              >
                Record Decision
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={reviewConfirmOpen}
        title={`Confirm ${reviewDecision} Decision`}
        description={`Mark ${reviewTarget?.accountCode} (${reviewTarget?.verificationType}) as ${reviewDecision}? This updates audit logs immediately.`}
        confirmLabel={`Confirm ${reviewDecision}`}
        destructive={reviewDecision !== 'APPROVED'}
        busy={savingReview}
        onCancel={() => setReviewConfirmOpen(false)}
        onConfirm={handleConfirmManualReview}
      />
    </div>
  );
}
