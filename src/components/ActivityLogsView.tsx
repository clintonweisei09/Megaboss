import { useMemo, useState } from 'react';
import { Activity, Bell, Check, Search, RotateCcw, Globe } from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type { AuditLog, IpAccessLogRecord, NotificationItem } from '../types/megamanager.ts';

interface ActivityLogsViewProps {
  auditLogs: AuditLog[];
  ipAccessLogs?: IpAccessLogRecord[];
  serverIpLogs?: IpAccessLogRecord[];
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => Promise<void>;
  onNotify?: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

interface UnifiedActivityRow {
  id: string;
  timestamp: string;
  sortTime: number;
  action: string;
  actor: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  isIpEvent: boolean;
}

function toEpochMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof val === 'object' && 'seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

function formatDateTime(ms: number, fallbackStr?: string): string {
  if (ms > 0) {
    return new Date(ms).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return fallbackStr || 'Recent';
}

export function ActivityLogsView({
  auditLogs,
  ipAccessLogs = [],
  serverIpLogs = [],
  notifications,
  onMarkNotificationRead,
  onNotify,
}: ActivityLogsViewProps) {
  const [search, setSearch] = useState('');
  const [resourceFilter, setResourceFilter] = useState('ALL');
  const [markingId, setMarkingId] = useState<string | null>(null);

  const handleMarkRead = async (id: string) => {
    setMarkingId(id);
    try {
      await onMarkNotificationRead(id);
    } catch (err) {
      onNotify?.('Update Failed', err instanceof Error ? err.message : 'Unable to mark notification as read.', 'error');
    } finally {
      setMarkingId(null);
    }
  };

  const unifiedRows = useMemo<UnifiedActivityRow[]>(() => {
    const rows: UnifiedActivityRow[] = [];

    for (const log of auditLogs) {
      const ms = toEpochMs(log.createdAt);
      rows.push({
        id: `audit_${log.id}`,
        timestamp: formatDateTime(ms),
        sortTime: ms,
        action: log.action,
        actor: log.actorEmail,
        resourceType: log.resourceType,
        resourceId: log.resourceId,
        summary: log.summary,
        isIpEvent: log.resourceType === 'authorized_ips' || log.action.includes('IP'),
      });
    }

    const seenIpKeys = new Set<string>();
    for (const ipLog of [...serverIpLogs, ...ipAccessLogs]) {
      const ts = ipLog.recordedAt || '';
      const dedupeKey = `${ipLog.ipAddress}|${ipLog.outcome}|${ts.slice(0, 19)}`;
      if (seenIpKeys.has(dedupeKey)) continue;
      seenIpKeys.add(dedupeKey);
      const ms = toEpochMs(ipLog.recordedAt || ipLog.createdAt);
      rows.push({
        id: `ip_${ipLog.id}`,
        timestamp: formatDateTime(ms, ipLog.recordedAt),
        sortTime: ms,
        action: ipLog.outcome,
        actor: ipLog.actorEmail,
        resourceType: 'ip_access_logs',
        resourceId: ipLog.ipAddress,
        summary: ipLog.reason,
        isIpEvent: true,
      });
    }

    return rows.sort((a, b) => b.sortTime - a.sortTime);
  }, [auditLogs, ipAccessLogs, serverIpLogs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedRows.filter((l) => {
      if (resourceFilter === 'IP_AUTH') {
        if (!l.isIpEvent) return false;
      } else if (resourceFilter !== 'ALL' && l.resourceType !== resourceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actor.toLowerCase().includes(q) ||
        l.summary.toLowerCase().includes(q) ||
        l.resourceId.toLowerCase().includes(q) ||
        l.resourceType.toLowerCase().includes(q)
      );
    });
  }, [unifiedRows, search, resourceFilter]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const ipEventsCount = unifiedRows.filter((r) => r.isIpEvent).length;

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Observability · Audit & IP Security Trail"
        title="Activity Logs & IP Authorization History"
        description="Track immutable administrator actions, linked Gmail/Mega/US Mail edits, server IP authorization decisions, and live notifications."
        icon={Activity}
        stats={[
          {
            label: 'Total Events',
            value: unifiedRows.length,
            hint: 'Click to clear filters',
            active: resourceFilter === 'ALL',
            onClick: () => setResourceFilter('ALL'),
          },
          {
            label: 'IP Auth Events',
            value: ipEventsCount,
            hint: 'Click to filter IP checks',
            tone: 'blue',
            active: resourceFilter === 'IP_AUTH',
            onClick: () => setResourceFilter('IP_AUTH'),
          },
          {
            label: 'Unread Alerts',
            value: unreadCount,
            hint: `${notifications.length} total alerts`,
            tone: unreadCount > 0 ? 'amber' : 'emerald',
          },
          {
            label: 'Filtered Stream',
            value: filteredLogs.length,
            hint: resourceFilter === 'ALL' ? 'All sources' : resourceFilter,
          },
        ]}
        actions={[
          {
            label: 'Reset Log Filters',
            icon: RotateCcw,
            onClick: () => {
              setSearch('');
              setResourceFilter('ALL');
            },
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'Immutable Audit Trail',
            description: 'Every account edit, credential seal, and allowlist update appends a timestamped record.',
          },
          {
            step: '02',
            title: 'IP Login & Access Tracking',
            description: 'Filter by IP Security to inspect permitted logins and rejected unauthorized IP attempts.',
          },
          {
            step: '03',
            title: 'Notification Triage',
            description: 'Acknowledge unread operational alerts right from the top panel.',
          },
        ]}
      />

      {/* System Notifications */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              System Notifications ({unreadCount} unread)
            </h3>
          </div>
        </div>

        {notifications.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">No notifications recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {notifications.slice(0, 12).map((n) => (
              <div key={n.id} className="py-3 flex items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{n.title}</span>
                    <StatusLabel status={n.severity} />
                    {!n.read && (
                      <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">UNREAD</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{n.message}</p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    disabled={markingId === n.id}
                    onClick={() => void handleMarkRead(n.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3 h-3" />
                    <span>{markingId === n.id ? 'Updating...' : 'Mark Read'}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Unified Audit & IP Log Stream */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Unified Activity Stream ({filteredLogs.length})
            </h3>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search action, email, IP..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <select
              value={resourceFilter}
              onChange={(e) => setResourceFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Domains</option>
              <option value="IP_AUTH">IP Authorization &amp; Logins</option>
              <option value="advertiser_accounts">Mega Accounts</option>
              <option value="gmail_accounts">Gmail Accounts</option>
              <option value="us_mail_accounts">US Mail Accounts</option>
              <option value="authorized_ips">Authorized IPs</option>
              <option value="advertisements">Advertisements</option>
              <option value="email_connections">Gmail OAuth Connections</option>
              <option value="integration_credentials">Tokens &amp; Credentials</option>
              <option value="users">Access Control</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-table-navy text-white text-xs font-semibold">
                <th className="py-2.5 px-3 rounded-tl-xl">Timestamp</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3">Resource / IP</th>
                <th className="py-2.5 px-3 rounded-tr-xl">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No activity log entries match your filter.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {log.timestamp}
                    </td>
                    <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                      {log.isIpEvent ? (
                        <StatusLabel status={log.action} />
                      ) : (
                        <span className={DISPLAY_COLORS.action}>{log.action}</span>
                      )}
                    </td>
                    <td className={`py-2.5 px-3 text-xs whitespace-nowrap ${DISPLAY_COLORS.email}`}>
                      {log.actor}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs whitespace-nowrap">
                      {log.isIpEvent && <Globe className="w-3 h-3 inline mr-1 text-blue-500" />}
                      <span className={DISPLAY_COLORS.category}>{log.resourceType}</span>
                      <span className="text-slate-400">/</span>
                      <span className={DISPLAY_COLORS.code}>{log.resourceId.slice(0, 24)}</span>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 dark:text-slate-300">{log.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
