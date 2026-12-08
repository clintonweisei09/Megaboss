import { CheckCircle2, Clock, AlertCircle, PauseCircle, XCircle } from 'lucide-react';

interface StatusLabelProps {
  status: string;
}

export function StatusLabel({ status }: StatusLabelProps) {
  const normalized = status.toUpperCase();

  if (
    normalized === 'ACTIVE' ||
    normalized === 'VERIFIED_MANUAL' ||
    normalized === 'CONFIRMED' ||
    normalized === 'HEALTHY' ||
    normalized === 'PUBLISHED_CONFIRMED' ||
    normalized === 'APPROVED' ||
    normalized === 'COMPLETED' ||
    normalized === 'SUCCESS' ||
    normalized === 'AVAILABLE' ||
    normalized === 'READY' ||
    normalized === 'CONNECTED'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (normalized === 'CONFIGURATION_REQUIRED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>CONFIGURATION REQUIRED</span>
      </span>
    );
  }

  if (normalized === 'NOT_CONFIGURED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>NOT CONFIGURED</span>
      </span>
    );
  }

  if (
    normalized === 'PENDING_VERIFICATION' ||
    normalized === 'PENDING_APPROVAL' ||
    normalized === 'PENDING_CONFIRMATION' ||
    normalized === 'PENDING' ||
    normalized === 'AWAITING_APPROVAL' ||
    normalized === 'MANUAL_PUBLISH_REQUIRED' ||
    normalized === 'APPROVED_READY' ||
    normalized === 'QUEUED' ||
    normalized === 'RUNNING' ||
    normalized === 'SCHEDULED' ||
    normalized === 'WARN' ||
    normalized === 'DEGRADED' ||
    normalized === 'NEEDS_REAUTH'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (
    normalized === 'FAILED' ||
    normalized === 'CONNECTION_FAILED' ||
    normalized === 'SUSPENDED' ||
    normalized === 'REJECTED' ||
    normalized === 'REVOKED' ||
    normalized === 'EXPIRED' ||
    normalized === 'ERROR' ||
    normalized === 'RESTRICTED' ||
    normalized === 'TOKEN_EXPIRED'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (normalized === 'PAUSED' || normalized === 'DISABLED' || normalized === 'DRAFT' || normalized === 'ROTATED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
        <PauseCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{status.replace(/_/g, ' ')}</span>
    </span>
  );
}
