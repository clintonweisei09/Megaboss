import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Globe,
  Plus,
  Search,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Unlock,
  Edit3,
  Trash2,
  Ban,
  CheckCircle2,
  X,
  Info,
  RefreshCw,
  History,
  AlertTriangle,
  Sparkles,
  MapPin,
  Map as MapIcon,
  Grid3X3,
} from 'lucide-react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { StatusLabel } from './StatusLabel.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { ADMIN_ONLY_ERROR_MESSAGE } from '../lib/accessControl.ts';
import {
  allocateUniqueProxyAssignment,
  findProxyOrIpConflict,
  validateClientIpAddress,
} from '../lib/ipValidation.ts';
import {
  US_STATE_TILE_GRID,
  buildProxyMapNodes,
  summarizeRegionalResidency,
  type ProxyMapNode,
  type USCensusRegion,
} from '../lib/usResidencyMap.ts';
import type {
  AdvertiserAccount,
  AuthorizedIpRecord,
  GmailAccountRecord,
  IpAccessLogRecord,
} from '../types/megamanager.ts';

type IpCreateInput = Omit<AuthorizedIpRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & {
  confirmSuspectIpOverride?: boolean;
};

type IpUpdateInput = Partial<AuthorizedIpRecord> & {
  confirmSuspectIpOverride?: boolean;
};

interface ProxyIpViewProps {
  authorizedIps: AuthorizedIpRecord[];
  accounts: AdvertiserAccount[];
  gmailAccounts: GmailAccountRecord[];
  ipAccessLogs: IpAccessLogRecord[];
  serverIpLogs: IpAccessLogRecord[];
  clientIp: string;
  clientIpVersion: 'IPv4' | 'IPv6' | 'UNKNOWN';
  clientCountryCode?: string;
  clientLocationLabel?: string;
  mapsApiKey?: string;
  isCurrentIpAllowlisted: boolean;
  enforcementMode: 'MONITOR' | 'ENFORCE';
  canEdit: boolean;
  onRefreshContext: () => Promise<void>;
  onRegisterCurrentIp: () => Promise<void>;
  onChangeEnforcementMode: (mode: 'MONITOR' | 'ENFORCE') => Promise<void>;
  onCreateIp: (payload: IpCreateInput) => Promise<string>;
  onUpdateIp: (id: string, updates: IpUpdateInput) => Promise<void>;
  onRevokeIp: (item: AuthorizedIpRecord) => Promise<void>;
  onDeleteIp: (item: AuthorizedIpRecord) => Promise<void>;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

function ProxyGeoMarker({
  node,
  selected,
  onSelect,
  onClose,
}: {
  node: ProxyMapNode;
  selected: boolean;
  onSelect: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const isActive = node.status === 'ACTIVE' && node.residencyStatus === 'US_RESIDENT_VERIFIED';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: node.lat, lng: node.lng }}
        onClick={onSelect}
        title={`${node.ipAddress} (${node.city}, ${node.stateCode})`}
      >
        <Pin
          background={isActive ? '#10b981' : node.status === 'BLOCKED' ? '#ef4444' : '#f59e0b'}
          borderColor="#ffffff"
          glyphColor="#ffffff"
        />
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose}>
          <div className="text-xs text-slate-800 space-y-1 min-w-[190px] p-0.5">
            <p className="font-mono font-bold text-slate-900">
              {node.ipAddress} {node.proxyReference ? `(#${node.proxyReference})` : ''}
            </p>
            <p className="font-semibold text-blue-700">
              {node.city}, {node.stateCode} · {node.region}
            </p>
            {node.associatedAccountLabel && (
              <p className="text-[11px] text-slate-700">Account: {node.associatedAccountLabel}</p>
            )}
            {node.associatedGmailEmail && (
              <p className="text-[11px] text-slate-600">Gmail: {node.associatedGmailEmail}</p>
            )}
            <p className="text-[11px] font-semibold text-emerald-700">
              {node.residencyStatus === 'US_RESIDENT_VERIFIED' ? 'US Resident Verified' : 'Non-US Blocked'} ·{' '}
              {node.status}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function formatDateTime(val: unknown): string {
  if (!val) return 'Never';
  if (typeof val === 'string') {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    }
    return val;
  }
  if (typeof val === 'object' && 'seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
    const d = new Date((val as { seconds: number }).seconds * 1000);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return 'Recent';
}

export function ProxyIpView({
  authorizedIps,
  accounts,
  gmailAccounts,
  ipAccessLogs,
  serverIpLogs,
  clientIp,
  clientIpVersion,
  clientCountryCode = 'US',
  clientLocationLabel,
  mapsApiKey = '',
  isCurrentIpAllowlisted,
  enforcementMode,
  canEdit,
  onRefreshContext,
  onRegisterCurrentIp,
  onChangeEnforcementMode,
  onCreateIp,
  onUpdateIp,
  onRevokeIp,
  onDeleteIp,
  onNotify,
}: ProxyIpViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'REVOKED' | 'BLOCKED'>('ALL');
  const [regionFilter, setRegionFilter] = useState<'ALL' | USCensusRegion>('ALL');
  const [stateFilter, setStateFilter] = useState<string>('');
  const [mapMode, setMapMode] = useState<'grid' | 'geo'>(mapsApiKey ? 'geo' : 'grid');
  const [selectedMapNodeId, setSelectedMapNodeId] = useState<string | null>(null);
  const [historyIpFilter, setHistoryIpFilter] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);
  const [togglingMode, setTogglingMode] = useState(false);
  const [registeringSelf, setRegisteringSelf] = useState(false);

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AuthorizedIpRecord | null>(null);
  const [formIp, setFormIp] = useState('');
  const [formProxyRef, setFormProxyRef] = useState('');
  const [formLabel, setFormLabel] = useState('');
  const [formAccountId, setFormAccountId] = useState('');
  const [formGmailId, setFormGmailId] = useState('');
  const [formConnectionStatus, setFormConnectionStatus] = useState<'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN'>('ONLINE');
  const [formStatus, setFormStatus] = useState<'ACTIVE' | 'REVOKED' | 'BLOCKED'>('ACTIVE');
  const [formEnforceLock, setFormEnforceLock] = useState(true);
  const [formNotes, setFormNotes] = useState('');
  const [confirmSuspectIp, setConfirmSuspectIp] = useState(false);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AuthorizedIpRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const gmailById = useMemo(() => new Map(gmailAccounts.map((g) => [g.id, g])), [gmailAccounts]);

  const proxyMapNodes = useMemo(
    () =>
      buildProxyMapNodes(authorizedIps, accounts, {
        clientCountryCode,
        clientLocationLabel,
        clientIp,
      }),
    [authorizedIps, accounts, clientCountryCode, clientLocationLabel, clientIp]
  );

  const proxyNodeById = useMemo(() => new Map(proxyMapNodes.map((n) => [n.id, n])), [proxyMapNodes]);

  const regionalSummaries = useMemo(
    () => summarizeRegionalResidency(proxyMapNodes, clientCountryCode),
    [proxyMapNodes, clientCountryCode]
  );

  const nodesByState = useMemo(() => {
    const map = new Map<string, ProxyMapNode[]>();
    for (const node of proxyMapNodes) {
      const existing = map.get(node.stateCode) || [];
      existing.push(node);
      map.set(node.stateCode, existing);
    }
    return map;
  }, [proxyMapNodes]);

  const visibleMapNodes = useMemo(
    () =>
      proxyMapNodes.filter((node) => {
        if (regionFilter !== 'ALL' && node.region !== regionFilter) return false;
        if (stateFilter && node.stateCode !== stateFilter) return false;
        if (statusFilter !== 'ALL' && node.status !== statusFilter) return false;
        return true;
      }),
    [proxyMapNodes, regionFilter, stateFilter, statusFilter]
  );

  const activeIps = authorizedIps.filter((ip) => ip.status === 'ACTIVE').length;
  const lockedIps = authorizedIps.filter((ip) => ip.status === 'ACTIVE' && ip.enforceLoginRestriction).length;
  const revokedOrBlockedIps = authorizedIps.filter((ip) => ip.status !== 'ACTIVE').length;

  const filteredIps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return authorizedIps.filter((entry) => {
      if (statusFilter !== 'ALL' && entry.status !== statusFilter) return false;
      const node = proxyNodeById.get(entry.id);
      if (regionFilter !== 'ALL' && node?.region !== regionFilter) return false;
      if (stateFilter && node?.stateCode !== stateFilter) return false;
      if (!q) return true;
      const acct = entry.associatedAccountId ? accountById.get(entry.associatedAccountId) : null;
      const gmail = entry.associatedGmailId ? gmailById.get(entry.associatedGmailId) : null;
      return (
        entry.ipAddress.toLowerCase().includes(q) ||
        entry.proxyLabel.toLowerCase().includes(q) ||
        (entry.proxyReference || '').toLowerCase().includes(q) ||
        (entry.associatedAccountLabel || '').toLowerCase().includes(q) ||
        (entry.associatedGmailEmail || gmail?.email || '').toLowerCase().includes(q) ||
        (acct?.advertiserName || '').toLowerCase().includes(q) ||
        (acct?.accountCode || '').toLowerCase().includes(q) ||
        (node?.stateCode || '').toLowerCase().includes(q) ||
        (node?.city || '').toLowerCase().includes(q)
      );
    });
  }, [authorizedIps, search, statusFilter, regionFilter, stateFilter, proxyNodeById, accountById, gmailById]);

  const combinedHistory = useMemo(() => {
    const merged: IpAccessLogRecord[] = [];
    const seen = new Set<string>();
    for (const item of [...serverIpLogs, ...ipAccessLogs]) {
      const ts = item.recordedAt || '';
      const key = `${item.ipAddress}|${item.outcome}|${ts.slice(0, 19)}|${item.reason.slice(0, 40)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    return merged
      .filter((item) =>
        historyIpFilter ? item.ipAddress.toLowerCase() === historyIpFilter.toLowerCase() : true
      )
      .sort((a, b) => String(b.recordedAt || '').localeCompare(String(a.recordedAt || '')))
      .slice(0, 60);
  }, [serverIpLogs, ipAccessLogs, historyIpFilter]);

  const historyStats = useMemo(() => {
    const authorizedCount = combinedHistory.filter(
      (i) => i.outcome === 'LOGIN_ALLOWED' || i.outcome === 'RESOURCE_ALLOWED' || i.outcome === 'IP_ADDED'
    ).length;
    const rejectedCount = combinedHistory.filter(
      (i) => i.outcome === 'LOGIN_REJECTED' || i.outcome === 'RESOURCE_BLOCKED' || i.outcome === 'IP_REVOKED'
    ).length;
    return { authorizedCount, rejectedCount };
  }, [combinedHistory]);

  const liveIpValidation = useMemo(() => {
    if (!formIp.trim()) return null;
    return validateClientIpAddress(formIp, { allowSuspectOverride: confirmSuspectIp });
  }, [formIp, confirmSuspectIp]);

  const nextUniqueProxy = useMemo(
    () =>
      allocateUniqueProxyAssignment({
        existingIps: [
          ...authorizedIps.map((ip) => ip.ipAddress),
          ...accounts.map((a) => a.assignedIpAddress || ''),
        ],
        existingProxyRefs: [
          ...authorizedIps.map((ip) => ip.proxyReference || ''),
          ...accounts.map((a) => a.proxyReference || ''),
        ],
        seedIndex: authorizedIps.length,
      }),
    [authorizedIps, accounts]
  );

  const openAdd = () => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setEditing(null);
    setFormIp(nextUniqueProxy.ipAddress);
    setFormProxyRef(nextUniqueProxy.proxyReference);
    setFormLabel('Dedicated US Account Proxy');
    setFormAccountId('');
    setFormGmailId('');
    setFormConnectionStatus('ONLINE');
    setFormStatus('ACTIVE');
    setFormEnforceLock(true);
    setFormNotes('');
    setConfirmSuspectIp(false);
    setModalOpen(true);
  };

  const openEdit = (entry: AuthorizedIpRecord) => {
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    setEditing(entry);
    setFormIp(entry.ipAddress);
    setFormProxyRef(entry.proxyReference || '');
    setFormLabel(entry.proxyLabel);
    setFormAccountId(entry.associatedAccountId || '');
    setFormGmailId(entry.associatedGmailId || '');
    setFormConnectionStatus(entry.connectionStatus || (entry.status === 'ACTIVE' ? 'ONLINE' : 'OFFLINE'));
    setFormStatus(entry.status);
    setFormEnforceLock(entry.enforceLoginRestriction);
    setFormNotes(entry.notes || '');
    setConfirmSuspectIp(entry.ipAddress.trim() === '192.100.10.1');
    setModalOpen(true);
  };

  const handleSaveIp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onNotify('Read-Only Subscriber', ADMIN_ONLY_ERROR_MESSAGE, 'warning');
      return;
    }
    const validation = validateClientIpAddress(formIp, { allowSuspectOverride: confirmSuspectIp });
    if (!validation.valid || validation.version === 'UNKNOWN') {
      onNotify(
        validation.isSuspectMistypedExample ? 'Corrected IP Address Required' : 'Invalid IP Address',
        validation.error || 'Enter a valid IPv4 or IPv6 address before saving.',
        'error'
      );
      return;
    }
    const cleanIp = validation.normalized;
    const acct = formAccountId ? accountById.get(formAccountId) : null;
    const accountLabel = acct ? `${acct.advertiserName} (${acct.accountCode})` : undefined;
    const gmail = formGmailId ? gmailById.get(formGmailId) : null;
    const cleanProxyRef = formProxyRef.trim().slice(0, 60);

    const conflict = findProxyOrIpConflict({
      ipAddress: cleanIp,
      proxyReference: cleanProxyRef,
      currentAccountId: formAccountId || editing?.associatedAccountId,
      currentEmail: gmail?.email || editing?.associatedGmailEmail,
      existingAccounts: accounts,
      existingIps: authorizedIps.filter((ip) => ip.id !== editing?.id),
    });
    if (conflict.conflict && (formAccountId || formGmailId)) {
      onNotify(
        'Unique Proxy Per Account Required',
        conflict.message || 'Assign a distinct IP and Proxy # for this email/account.',
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await onUpdateIp(editing.id, {
          ipAddress: cleanIp,
          ipVersion: validation.version,
          proxyLabel: formLabel.trim() || 'Authorized IP',
          proxyReference: cleanProxyRef,
          associatedAccountId: formAccountId || '',
          associatedAccountLabel: accountLabel || '',
          associatedGmailId: formGmailId || '',
          associatedGmailEmail: gmail?.email || '',
          connectionStatus: formConnectionStatus,
          status: formStatus,
          enforceLoginRestriction: formEnforceLock,
          notes: formNotes.trim(),
          confirmSuspectIpOverride: confirmSuspectIp,
        });
        onNotify('IP Entry Updated', `Updated ${cleanIp} (${formStatus}).`, 'success');
      } else {
        await onCreateIp({
          ipAddress: cleanIp,
          ipVersion: validation.version,
          proxyLabel: formLabel.trim() || 'Primary Office IP',
          proxyReference: cleanProxyRef || undefined,
          associatedAccountId: formAccountId || undefined,
          associatedAccountLabel: accountLabel,
          associatedGmailId: formGmailId || undefined,
          associatedGmailEmail: gmail?.email,
          connectionStatus: formConnectionStatus,
          status: formStatus,
          enforceLoginRestriction: formEnforceLock,
          lastConnectionStatus: 'NEVER',
          notes: formNotes.trim(),
          confirmSuspectIpOverride: confirmSuspectIp,
        });
        onNotify(
          'IP Address Registered',
          `${cleanIp} (${validation.version}${cleanProxyRef ? ` · Proxy #${cleanProxyRef}` : ''}) added to allowlist.`,
          'success'
        );
      }
      setModalOpen(false);
    } catch (err) {
      onNotify('Save Failed', err instanceof Error ? err.message : 'Unable to save IP entry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Trusted Server IP Status & Strict Allowlist Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                enforcementMode === 'ENFORCE'
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
                  : 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400'
              }`}
            >
              {enforcementMode === 'ENFORCE' ? (
                <ShieldCheck className="w-6 h-6" />
              ) : (
                <Globe className="w-6 h-6" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Server IP Authorization &amp; Proxy Management
                </h2>
                <StatusLabel status={enforcementMode === 'ENFORCE' ? 'ALLOWED' : 'ACTIVE'} />
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {enforcementMode === 'ENFORCE' ? 'STRICT ALLOWLIST ENFORCED' : 'MONITOR & AUDIT MODE'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Server-observed client IP:{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {clientIp || 'Detecting...'}
                </span>{' '}
                ({clientIpVersion} · US-Only: {clientCountryCode}
                {clientLocationLabel ? ` · ${clientLocationLabel}` : ''}) ·{' '}
                {isCurrentIpAllowlisted ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    Allowlisted &amp; Active
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    Not yet in IP allowlist
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefreshContext();
                  onNotify('IP Telemetry Refreshed', 'Server IP & US geo security context synced.', 'info');
                } catch (err) {
                  onNotify(
                    'Refresh Failed',
                    err instanceof Error ? err.message : 'Unable to refresh IP telemetry.',
                    'error'
                  );
                } finally {
                  setRefreshing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Check IP</span>
            </button>

            {canEdit && !isCurrentIpAllowlisted && (
              <button
                type="button"
                disabled={registeringSelf}
                onClick={async () => {
                  setRegisteringSelf(true);
                  try {
                    await onRegisterCurrentIp();
                  } catch (err) {
                    onNotify(
                      'Registration Failed',
                      err instanceof Error ? err.message : 'Unable to register current IP.',
                      'error'
                    );
                  } finally {
                    setRegisteringSelf(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{registeringSelf ? 'Registering...' : 'Register Current IP'}</span>
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                disabled={togglingMode}
                onClick={async () => {
                  const next = enforcementMode === 'ENFORCE' ? 'MONITOR' : 'ENFORCE';
                  setTogglingMode(true);
                  try {
                    await onChangeEnforcementMode(next);
                  } catch (err) {
                    onNotify(
                      'Policy Update Failed',
                      err instanceof Error ? err.message : 'Unable to switch IP enforcement mode.',
                      'error'
                    );
                  } finally {
                    setTogglingMode(false);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-60 ${
                  enforcementMode === 'ENFORCE'
                    ? 'bg-amber-500 hover:bg-amber-600 text-white'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                {enforcementMode === 'ENFORCE' ? (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Switch to Monitor Mode</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Enable Strict IP Lock</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <span>
            Incoming IP restrictions are enforced directly on MegaManager sessions, credential decryption, and API routes
            using trusted server socket/proxy headers across IPv4 and IPv6. External platforms (Gmail and MegaPersonals)
            enforce their own platform security policies.
          </span>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-card-ip text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
          <div>
            <p className="text-2xl font-bold tabular-nums">{authorizedIps.length}</p>
            <p className="text-xs font-semibold text-white/95">Registered Proxy / IP Records</p>
          </div>
          <Globe className="w-8 h-8 text-white/80" />
        </div>
        <div className="bg-card-usmail text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
          <div>
            <p className="text-2xl font-bold tabular-nums">{activeIps}</p>
            <p className="text-xs font-semibold text-white/95">Active / Authorized IPs</p>
          </div>
          <ShieldCheck className="w-8 h-8 text-white/80" />
        </div>
        <div className="bg-card-gmail text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
          <div>
            <p className="text-2xl font-bold tabular-nums">{lockedIps}</p>
            <p className="text-xs font-semibold text-white/95">Login-Lock Enforced</p>
          </div>
          <Lock className="w-8 h-8 text-white/80" />
        </div>
        <div className="bg-card-mega text-white rounded-2xl p-4 shadow-md flex items-center justify-between">
          <div>
            <p className="text-2xl font-bold tabular-nums">{revokedOrBlockedIps}</p>
            <p className="text-xs font-semibold text-white/95">Revoked / Blocked IPs</p>
          </div>
          <ShieldAlert className="w-8 h-8 text-white/80" />
        </div>
      </div>

      {/* Interactive US Proxy Locations & Regional Residency Map */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  US Proxy Locations &amp; Regional Residency Map
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    clientCountryCode === 'US' || clientCountryCode === 'LOCAL'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 residency-pulse-badge'
                      : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                  }`}
                >
                  {(clientCountryCode === 'US' || clientCountryCode === 'LOCAL') && (
                    <span className="residency-pulse-dot w-1.5 h-1.5 rounded-full bg-emerald-500 text-emerald-500 shrink-0" />
                  )}
                  <span>
                    {clientCountryCode === 'US' || clientCountryCode === 'LOCAL'
                      ? 'US Residency Enforced · Verified'
                      : `Non-US Session (${clientCountryCode})`}
                  </span>
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any US Census region card, state tile, or map pin to inspect active proxy locations and filter the allowlist.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(regionFilter !== 'ALL' || stateFilter) && (
              <button
                type="button"
                onClick={() => {
                  setRegionFilter('ALL');
                  setStateFilter('');
                  setSelectedMapNodeId(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>
                  Clear Map Filter ({stateFilter || regionFilter})
                </span>
              </button>
            )}

            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setMapMode('grid')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  mapMode === 'grid'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>50-State + DC Grid</span>
              </button>
              {mapsApiKey && (
                <button
                  type="button"
                  onClick={() => setMapMode('geo')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    mapMode === 'geo'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>Geographic Map</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 4 Regional Residency Status Cards */}
        <div className="px-5 pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {regionalSummaries.map((reg) => {
            const selected = regionFilter === reg.region;
            const badgeClass =
              reg.residencyStatus === 'US_RESIDENT_VERIFIED'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : reg.residencyStatus === 'NON_US_RESTRICTED'
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400';

            return (
              <button
                key={reg.region}
                type="button"
                onClick={() => {
                  setStateFilter('');
                  setRegionFilter((prev) => (prev === reg.region ? 'ALL' : reg.region));
                }}
                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                  selected
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 ring-2 ring-blue-500/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:border-blue-300 dark:hover:border-blue-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-display text-xs font-bold text-slate-900 dark:text-white">
                    US {reg.region}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeClass} ${
                      reg.residencyStatus === 'US_RESIDENT_VERIFIED' ? 'residency-pulse-badge' : ''
                    }`}
                  >
                    {reg.residencyStatus === 'US_RESIDENT_VERIFIED' && (
                      <span className="residency-pulse-dot w-1.5 h-1.5 rounded-full bg-emerald-500 text-emerald-500 shrink-0" />
                    )}
                    <span>
                      {reg.residencyStatus === 'US_RESIDENT_VERIFIED'
                        ? 'US Verified'
                        : reg.residencyStatus === 'NON_US_RESTRICTED'
                        ? 'Restricted'
                        : 'Standby'}
                    </span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                    {reg.activeProxies} active / {reg.totalProxies} total
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {reg.statesCovered.length > 0 ? reg.statesCovered.join(', ') : 'No proxies'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Map Canvas + Selected Region/State Proxy Panel */}
        <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-8">
            {mapMode === 'geo' && mapsApiKey ? (
              <div className="h-[380px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                <APIProvider apiKey={mapsApiKey} language="en" region="US" libraries={['marker']}>
                  <GoogleMap
                    defaultCenter={{ lat: 39.5, lng: -98.35 }}
                    defaultZoom={4}
                    mapId="DEMO_MAP_ID"
                    gestureHandling="greedy"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    className="w-full h-full"
                  >
                    {visibleMapNodes.map((node) => (
                      <ProxyGeoMarker
                        key={node.id}
                        node={node}
                        selected={selectedMapNodeId === node.id}
                        onSelect={() => setSelectedMapNodeId(node.id)}
                        onClose={() => setSelectedMapNodeId(null)}
                      />
                    ))}
                  </GoogleMap>
                </APIProvider>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Interactive United States Proxy &amp; Residency Map (50 States + DC)
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                      Active US Proxy
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                      Revoked
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
                      Blocked / Non-US
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <div
                    className="grid gap-1.5 min-w-[540px]"
                    style={{
                      gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
                      gridTemplateRows: 'repeat(8, minmax(36px, auto))',
                    }}
                  >
                    {US_STATE_TILE_GRID.map((tile) => {
                      const stateNodes = nodesByState.get(tile.code) || [];
                      const activeCount = stateNodes.filter(
                        (n) => n.status === 'ACTIVE' && n.residencyStatus === 'US_RESIDENT_VERIFIED'
                      ).length;
                      const blockedCount = stateNodes.filter(
                        (n) => n.status === 'BLOCKED' || n.residencyStatus === 'NON_US_BLOCKED'
                      ).length;
                      const revokedCount = stateNodes.filter((n) => n.status === 'REVOKED').length;
                      const isStateSelected = stateFilter === tile.code;
                      const isRegionDimmed = regionFilter !== 'ALL' && tile.region !== regionFilter;

                      let tileColors =
                        'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-400';
                      if (blockedCount > 0 && activeCount === 0) {
                        tileColors = 'bg-rose-500 border-rose-600 text-white hover:bg-rose-600';
                      } else if (activeCount > 0) {
                        tileColors = 'bg-emerald-500 border-emerald-600 text-white hover:bg-emerald-600';
                      } else if (revokedCount > 0) {
                        tileColors = 'bg-amber-500 border-amber-600 text-white hover:bg-amber-600';
                      }

                      return (
                        <button
                          key={tile.code}
                          type="button"
                          onClick={() => {
                            setRegionFilter('ALL');
                            setStateFilter((prev) => (prev === tile.code ? '' : tile.code));
                            setSelectedMapNodeId(stateNodes[0]?.id || null);
                          }}
                          style={{ gridRowStart: tile.row + 1, gridColumnStart: tile.col + 1 }}
                          title={`${tile.name} (${tile.region}) — ${stateNodes.length} proxy record(s)`}
                          className={`rounded-lg border px-1 py-1 flex flex-col items-center justify-center text-center transition-all cursor-pointer ${tileColors} ${
                            isStateSelected ? 'ring-2 ring-blue-600 ring-offset-1 scale-105 z-10' : ''
                          } ${isRegionDimmed ? 'opacity-35' : 'opacity-100'}`}
                        >
                          <span className="font-mono text-[11px] font-bold leading-none">{tile.code}</span>
                          {stateNodes.length > 0 && (
                            <span className="text-[9px] font-mono opacity-95 leading-none mt-0.5">
                              {stateNodes.length}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Proxy Nodes in Active Region/State */}
          <div className="xl:col-span-4 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 overflow-hidden max-h-[380px]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h4 className="font-display text-xs font-bold text-slate-900 dark:text-white">
                  {stateFilter
                    ? `${stateFilter} Proxy Nodes (${visibleMapNodes.length})`
                    : regionFilter !== 'ALL'
                    ? `US ${regionFilter} Proxies (${visibleMapNodes.length})`
                    : `Active US Proxy Nodes (${visibleMapNodes.length})`}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Unique IP &amp; residency mapping
                </p>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800 p-2 space-y-1.5">
              {visibleMapNodes.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No proxies assigned to this state or region yet.
                </div>
              ) : (
                visibleMapNodes.map((node) => {
                  const isFocused = selectedMapNodeId === node.id;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setSelectedMapNodeId(node.id)}
                      className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        isFocused
                          ? 'bg-blue-50/90 dark:bg-blue-950/40 border-blue-400 dark:border-blue-700'
                          : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-blue-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          {node.ipAddress}
                        </span>
                        <StatusLabel status={node.status} />
                      </div>
                      <p className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 mt-0.5">
                        {node.city}, {node.stateCode} · {node.region}
                        {node.proxyReference ? ` · Proxy #${node.proxyReference}` : ''}
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                        <span className="truncate">
                          {node.associatedAccountLabel || node.associatedGmailEmail || node.proxyLabel}
                        </span>
                        <span
                          className={`shrink-0 inline-flex items-center gap-1 font-semibold ${
                            node.residencyStatus === 'US_RESIDENT_VERIFIED'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {node.residencyStatus === 'US_RESIDENT_VERIFIED' && (
                            <span className="residency-pulse-dot w-1.5 h-1.5 rounded-full bg-emerald-500 text-emerald-500 shrink-0" />
                          )}
                          <span>
                            {node.residencyStatus === 'US_RESIDENT_VERIFIED' ? 'US Resident' : 'Non-US Blocked'}
                          </span>
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Authorized IP Allowlist Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Registered Proxy &amp; IP Allowlist ({filteredIps.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage proxy references (e.g. #5954), strict IPv4/IPv6 validation, Gmail &amp; MegaPersonals assignments, and authorization status.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search IP, proxy ref, Gmail, account..."
                className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-60"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'REVOKED' | 'BLOCKED')}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              aria-label="Filter IP authorization status"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="REVOKED">REVOKED</option>
              <option value="BLOCKED">BLOCKED</option>
            </select>

            {canEdit && (
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add IP / Proxy</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto px-4 pt-3 pb-4">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-table-navy text-white font-semibold">
                <th className="py-3 px-3 rounded-tl-xl">Proxy / Ref</th>
                <th className="py-3 px-3">IP Address</th>
                <th className="py-3 px-3">Associated Gmail</th>
                <th className="py-3 px-3">MegaPersonals Account</th>
                <th className="py-3 px-3">Connection</th>
                <th className="py-3 px-3">Login Lock</th>
                <th className="py-3 px-3">Last Connection</th>
                <th className="py-3 px-3">Authorization</th>
                <th className="py-3 px-3 rounded-tr-xl text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredIps.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No registered IP addresses match your filter. Click &quot;Register Current IP&quot; or &quot;Add IP / Proxy&quot; to begin.
                  </td>
                </tr>
              ) : (
                filteredIps.map((entry) => {
                  const acct = entry.associatedAccountId ? accountById.get(entry.associatedAccountId) : null;
                  const gmail = entry.associatedGmailId ? gmailById.get(entry.associatedGmailId) : null;
                  const gmailDisplay = entry.associatedGmailEmail || gmail?.email || '—';
                  const connState = entry.connectionStatus || (entry.status === 'ACTIVE' ? 'ONLINE' : 'OFFLINE');
                  const isSelf = entry.ipAddress.toLowerCase() === clientIp.toLowerCase();
                  return (
                    <tr key={entry.id} className="hover:bg-blue-50/35 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <span>{entry.proxyLabel}</span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 text-[10px] font-mono">
                                THIS SESSION
                              </span>
                            )}
                          </div>
                          {entry.proxyReference && (
                            <span className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400">
                              Proxy #{entry.proxyReference}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {entry.ipAddress}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            {entry.ipVersion}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {gmailDisplay}
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                        {acct ? `${acct.advertiserName} (${acct.accountCode})` : entry.associatedAccountLabel || 'Workspace-wide'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusLabel status={connState} />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={async () => {
                            try {
                              await onUpdateIp(entry.id, {
                                ipAddress: entry.ipAddress,
                                enforceLoginRestriction: !entry.enforceLoginRestriction,
                              });
                              onNotify(
                                'Login Lock Updated',
                                `${entry.ipAddress} login restriction ${!entry.enforceLoginRestriction ? 'enabled' : 'paused'}.`,
                                'info'
                              );
                            } catch (err) {
                              onNotify('Update Failed', err instanceof Error ? err.message : 'Unable to update.', 'error');
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                            entry.enforceLoginRestriction
                              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {entry.enforceLoginRestriction ? (
                            <Lock className="w-3 h-3" />
                          ) : (
                            <Unlock className="w-3 h-3" />
                          )}
                          <span>{entry.enforceLoginRestriction ? 'Enforced' : 'Monitor'}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[11px] text-slate-700 dark:text-slate-300 tabular-nums">
                            {formatDateTime(entry.lastConnectionAt)}
                          </span>
                          {entry.lastConnectionStatus && (
                            <StatusLabel status={entry.lastConnectionStatus} />
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusLabel status={entry.status} />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setHistoryIpFilter((prev) =>
                                prev.toLowerCase() === entry.ipAddress.toLowerCase() ? '' : entry.ipAddress
                              )
                            }
                            className={`p-1.5 rounded-lg cursor-pointer ${
                              historyIpFilter.toLowerCase() === entry.ipAddress.toLowerCase()
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                            title="View IP connection history"
                            aria-label={`View history for ${entry.ipAddress}`}
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => openEdit(entry)}
                            className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400 cursor-pointer"
                            title="Edit IP entry"
                            aria-label={`Edit ${entry.ipAddress}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {canEdit && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  if (entry.status === 'ACTIVE') {
                                    await onRevokeIp(entry);
                                  } else {
                                    await onUpdateIp(entry.id, {
                                      ipAddress: entry.ipAddress,
                                      status: 'ACTIVE',
                                      connectionStatus: 'ONLINE',
                                    });
                                    onNotify('IP Reactivated', `${entry.ipAddress} set back to ACTIVE.`, 'success');
                                  }
                                } catch (err) {
                                  onNotify('Action Failed', err instanceof Error ? err.message : 'Error', 'error');
                                }
                              }}
                              className={`p-1.5 rounded-lg cursor-pointer ${
                                entry.status === 'ACTIVE'
                                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
                              }`}
                              title={entry.status === 'ACTIVE' ? 'Revoke IP authorization' : 'Reactivate IP'}
                              aria-label={entry.status === 'ACTIVE' ? `Revoke ${entry.ipAddress}` : `Activate ${entry.ipAddress}`}
                            >
                              {entry.status === 'ACTIVE' ? (
                                <Ban className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(entry)}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400 cursor-pointer"
                              title="Delete IP entry"
                              aria-label={`Delete ${entry.ipAddress}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      {/* IP Authorization & Attempt History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              IP Connection &amp; Authorization History ({combinedHistory.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Authorized connections ({historyStats.authorizedCount}) and rejected/revoked events ({historyStats.rejectedCount})
              {historyIpFilter ? ` · Filtered to ${historyIpFilter}` : ''}.
            </p>
          </div>
          {historyIpFilter && (
            <button
              type="button"
              onClick={() => setHistoryIpFilter('')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear IP Filter ({historyIpFilter})</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto px-4 pt-3 pb-4">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
                <th className="py-2.5 px-3 rounded-tl-lg">Timestamp</th>
                <th className="py-2.5 px-3">IP Address</th>
                <th className="py-2.5 px-3">User / Actor</th>
                <th className="py-2.5 px-3">Outcome</th>
                <th className="py-2.5 px-3 rounded-tr-lg">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {combinedHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No IP authorization events recorded for the current filter.
                  </td>
                </tr>
              ) : (
                combinedHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {formatDateTime(item.recordedAt || item.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {item.ipAddress} <span className="text-slate-400">({item.ipVersion})</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {item.actorEmail}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <StatusLabel status={item.outcome} />
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{item.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit IP Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !saving) setModalOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl"
            >
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {editing ? 'Edit Proxy / IP Record' : 'Register Authorized IP / Proxy (IPv4 / IPv6)'}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveIp} className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block space-y-1 sm:col-span-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                      <span>IPv4 / IPv6 Address *</span>
                      {!editing && (
                        <button
                          type="button"
                          onClick={() => {
                            setFormIp(nextUniqueProxy.ipAddress);
                            setFormProxyRef(nextUniqueProxy.proxyReference);
                            setConfirmSuspectIp(false);
                          }}
                          className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Generate Unique</span>
                        </button>
                      )}
                    </span>
                    <input
                      required
                      value={formIp}
                      onChange={(e) => {
                        setFormIp(e.target.value);
                        setConfirmSuspectIp(false);
                      }}
                      placeholder="198.51.100.41 or 2001:db8::1"
                      className={`w-full px-3 py-2 font-mono rounded-lg border bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 ${
                        liveIpValidation && !liveIpValidation.valid
                          ? 'border-rose-400 dark:border-rose-600'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Proxy Number / Ref</span>
                    <input
                      value={formProxyRef}
                      onChange={(e) => setFormProxyRef(e.target.value)}
                      placeholder="5954"
                      className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </label>
                </div>

                {liveIpValidation && !liveIpValidation.valid && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2 text-amber-900 dark:text-amber-100">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <p className="leading-relaxed font-medium">{liveIpValidation.error}</p>
                    </div>
                    {liveIpValidation.isSuspectMistypedExample && liveIpValidation.suggestedCorrection && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setFormIp(liveIpValidation.suggestedCorrection || '192.168.10.1');
                            setConfirmSuspectIp(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                        >
                          Use Suggested {liveIpValidation.suggestedCorrection}
                        </button>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-amber-900 dark:text-amber-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={confirmSuspectIp}
                            onChange={(e) => setConfirmSuspectIp(e.target.checked)}
                            className="rounded border-amber-400"
                          />
                          <span>Keep 192.100.10.1 anyway</span>
                        </label>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Proxy / Location Label *</span>
                    <input
                      required
                      value={formLabel}
                      onChange={(e) => setFormLabel(e.target.value)}
                      placeholder="US East Residential Proxy"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Connection Status</span>
                    <select
                      value={formConnectionStatus}
                      onChange={(e) =>
                        setFormConnectionStatus(e.target.value as 'ONLINE' | 'OFFLINE' | 'DEGRADED' | 'UNKNOWN')
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="ONLINE">ONLINE</option>
                      <option value="OFFLINE">OFFLINE</option>
                      <option value="DEGRADED">DEGRADED</option>
                      <option value="UNKNOWN">UNKNOWN</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Associated Gmail Account</span>
                    <select
                      value={formGmailId}
                      onChange={(e) => setFormGmailId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None / Unassigned</option>
                      {gmailAccounts.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.email} ({g.status})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Associated MegaPersonals Account</span>
                    <select
                      value={formAccountId}
                      onChange={(e) => setFormAccountId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Workspace-wide (Any Account)</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.advertiserName} ({a.accountCode})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Authorization Status</span>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as 'ACTIVE' | 'REVOKED' | 'BLOCKED')}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="REVOKED">REVOKED</option>
                      <option value="BLOCKED">BLOCKED</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formEnforceLock}
                      onChange={(e) => setFormEnforceLock(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                        Enforce Login Lock
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Guards MegaManager login &amp; APIs
                      </span>
                    </div>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Notes</span>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Optional proxy ISP, static IP range, or operator note..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </label>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || Boolean(liveIpValidation && !liveIpValidation.valid)}
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register IP'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete IP Address Entry?"
        description={`Remove "${deleteTarget?.ipAddress}" (${deleteTarget?.proxyLabel}) from both Firestore and the server allowlist?`}
        confirmLabel="Delete IP"
        destructive
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await onDeleteIp(deleteTarget);
            setDeleteTarget(null);
            onNotify('IP Deleted', `Removed ${deleteTarget.ipAddress} from allowlist.`, 'info');
          } catch (err) {
            onNotify('Delete Failed', err instanceof Error ? err.message : 'Unable to delete IP.', 'error');
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
