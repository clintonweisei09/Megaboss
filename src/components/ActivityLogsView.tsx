import { useMemo, useState } from 'react';
import { Activity, Bell, Check, Search, RotateCcw } from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type { AuditLog, NotificationItem } from '../types/megamanager.ts';

interface ActivityLogsViewProps {
  auditLogs: AuditLog[];
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => Promise<void>;
  onNotify?: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function ActivityLogsView({
  auditLogs,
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

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (resourceFilter !== 'ALL' && l.resourceType !== resourceFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q) ||
        l.summary.toLowerCase().includes(q) ||
        l.resourceId.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, search, resourceFilter]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const distinctResources = useMemo(
    () => new Set(auditLogs.map((l) => l.resourceType)).size,
    [auditLogs]
  );

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Observability · Audit Trail"
        title="Activity Logs & Compliance Audit Trail"
        description="Track immutable administrator actions, approval checkpoint decisions, token lifecycle events, and live operational notifications."
        icon={Activity}
        stats={[
          {
            label: 'Total Audit Events',
            value: auditLogs.length,
            hint: 'Click to clear filters',
            active: resourceFilter === 'ALL',
            onClick: () => setResourceFilter('ALL'),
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
            hint: resourceFilter === 'ALL' ? 'All resources' : resourceFilter,
            tone: 'blue',
          },
          {
            label: 'Audited Domains',
            value: distinctResources,
            hint: 'Collections tracked',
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
            title: 'Immutable Recordkeeping',
            description: 'Every account edit, approval decision, and token change appends an audit log entry.',
          },
          {
            step: '02',
            title: 'Resource Filtering',
            description: 'Narrow audit entries by collection or search by actor email, action, or resource ID.',
          },
          {
            step: '03',
            title: 'Notification Triage',
            description: 'Acknowledge unread operational alerts as workflows progress through approval gates.',
          },
        ]}
      />

      {/* System Notifications */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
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

      {/* Audit Log Stream */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
              Audit Log Records ({filteredLogs.length})
            </h3>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter logs..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <select
              value={resourceFilter}
              onChange={(e) => setResourceFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Resources</option>
              <option value="advertiser_accounts">Accounts</option>
              <option value="advertisements">Advertisements</option>
              <option value="approval_requests">Approval Checkpoints</option>
              <option value="email_connections">Email Connections</option>
              <option value="integration_credentials">Tokens & Credentials</option>
              <option value="advertisement_locations">US Locations</option>
              <option value="users">Access Control</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3">Resource</th>
                <th className="py-2.5 px-3">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No audit log entries match your filter.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id}>
                    <td className={`py-2.5 px-3 text-xs whitespace-nowrap ${DISPLAY_COLORS.action}`}>
                      {log.action}
                    </td>
                    <td className={`py-2.5 px-3 text-xs whitespace-nowrap ${DISPLAY_COLORS.email}`}>
                      {log.actorEmail}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs whitespace-nowrap">
                      <span className={DISPLAY_COLORS.category}>{log.resourceType}</span>
                      <span className="text-slate-400">/</span>
                      <span className={DISPLAY_COLORS.code}>{log.resourceId.slice(0, 12)}</span>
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
