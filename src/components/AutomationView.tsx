import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Pause, Plus, RefreshCw, ShieldAlert, X, RotateCcw, Cpu } from 'lucide-react';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { apiFetch } from '../lib/apiClient.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type {
  AutomationLog,
  AutomationTask,
  AutomationTaskType,
  EnvironmentMode,
} from '../types/megamanager.ts';

interface AutomationViewProps {
  tasks: AutomationTask[];
  logs: AutomationLog[];
  onCreateTask: (payload: Omit<AutomationTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateTask: (id: string, updates: Partial<AutomationTask>) => Promise<void>;
  onAppendLog: (payload: Omit<AutomationLog, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

const PERMITTED_TYPES: { id: AutomationTaskType; label: string; desc: string }[] = [
  { id: 'ACCOUNT_SYNC', label: 'Account Sync', desc: 'Refresh authorized account metadata & timestamps' },
  {
    id: 'VERIFICATION_SYNC',
    label: 'Verification Provider Sync',
    desc: 'Synchronize verification status through configured APIs',
  },
  {
    id: 'VERIFICATION_REMINDER',
    label: 'Verification Reminder',
    desc: 'Schedule permitted verification completion reminders',
  },
  {
    id: 'GMAIL_CONFIRMATION_SCAN',
    label: 'Gmail Confirmation Scan',
    desc: 'Inspect authorized inbox for confirmation messages',
  },
  { id: 'DRAFT_PREP', label: 'Draft Preparation', desc: 'Validate ad copy & media links prior to review' },
  {
    id: 'APPROVAL_DISPATCH',
    label: 'Approval Dispatch',
    desc: 'Requires administrator approval checkpoint before release',
  },
  { id: 'RETRY_RECOVERY', label: 'Safe Retry Recovery', desc: 'Retry transient failures with exponential backoff' },
];

export function AutomationView({
  tasks,
  logs,
  onCreateTask,
  onUpdateTask,
  onAppendLog,
  onNotify,
}: AutomationViewProps) {
  const [engineActive, setEngineActive] = useState(true);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [taskName, setTaskName] = useState('');
  const [taskType, setTaskType] = useState<AutomationTaskType>('ACCOUNT_SYNC');
  const [targetId, setTargetId] = useState('MP-DEMO-001');
  const [scheduleCron, setScheduleCron] = useState('0 */4 * * *');
  const [requiresManualApproval, setRequiresManualApproval] = useState(false);
  const [environment, setEnvironment] = useState<EnvironmentMode>('production');

  const evaluateAndRunTask = async (task: AutomationTask, simulateTechnicalError = false) => {
    if (!engineActive) {
      onNotify('Engine Paused', 'Start the compliant automation engine before executing tasks.', 'warning');
      return;
    }

    setRunningTaskId(task.id);
    try {
      const result = await apiFetch<{
        allowed: boolean;
        nextStatus: AutomationTask['status'];
        reason: string;
        backoffMs: number;
      }>('/api/automation/evaluate', {
        method: 'POST',
        body: JSON.stringify({
          taskType: task.taskType,
          requiresManualApproval: task.requiresManualApproval,
          isApproved: task.status !== 'AWAITING_APPROVAL' && !task.requiresManualApproval,
          retryCount: task.retryCount,
          maxRetries: task.maxRetries,
          simulateTechnicalError,
        }),
      });

      const nextRetryCount = simulateTechnicalError
        ? Math.min(10, task.retryCount + 1)
        : Math.min(10, Math.max(0, task.retryCount));

      await onUpdateTask(task.id, {
        status: result.nextStatus,
        retryCount: nextRetryCount,
        lastError: result.allowed ? '' : `${result.reason}${result.backoffMs ? ` (Backoff: ${result.backoffMs}ms)` : ''}`,
      });

      await onAppendLog({
        taskId: task.id,
        taskName: task.name,
        taskType: task.taskType,
        level: result.allowed ? 'SUCCESS' : result.nextStatus === 'AWAITING_APPROVAL' ? 'WARN' : 'ERROR',
        message: result.backoffMs > 0 ? `${result.reason} Next backoff window: ${result.backoffMs}ms.` : result.reason,
        environment: task.environment,
      });

      onNotify(
        result.allowed ? 'Task Completed' : `Task ${result.nextStatus.replace(/_/g, ' ')}`,
        result.reason,
        result.allowed ? 'success' : 'warning'
      );
    } catch (err) {
      onNotify('Evaluation Failed', err instanceof Error ? err.message : 'Unable to evaluate task.', 'error');
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = taskName.trim();
    const cleanTarget = targetId.trim();
    if (cleanName.length < 3) {
      onNotify('Task Name Too Short', 'Task name must be at least 3 characters.', 'warning');
      return;
    }
    if (!cleanTarget) {
      onNotify('Target ID Required', 'Enter a valid account or advertisement target ID.', 'warning');
      return;
    }
    try {
      await onCreateTask({
        name: cleanName.slice(0, 140),
        taskType,
        targetId: cleanTarget.slice(0, 128),
        status: taskType === 'APPROVAL_DISPATCH' || requiresManualApproval ? 'AWAITING_APPROVAL' : 'QUEUED',
        scheduleCron: scheduleCron.trim().slice(0, 64),
        retryCount: 0,
        maxRetries: 3,
        requiresManualApproval: taskType === 'APPROVAL_DISPATCH' || requiresManualApproval,
        environment,
      });
      setTaskName('');
      setCreateOpen(false);
      onNotify('Task Queued', 'Compliant automation task added to queue.', 'success');
    } catch (err) {
      onNotify('Create Failed', err instanceof Error ? err.message : 'Unable to queue task.', 'error');
    }
  };

  const awaitingApprovalCount = tasks.filter((t) => t.status === 'AWAITING_APPROVAL').length;
  const completedCount = tasks.filter((t) => t.status === 'COMPLETED').length;

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Orchestration · Automation"
        title="Compliant Automation Engine"
        description="Schedule permitted account metadata syncs, Gmail confirmation scans, and approval-gated handoff tasks with exponential backoff recovery."
        icon={Cpu}
        stats={[
          {
            label: 'Engine Status',
            value: engineActive ? 'Running' : 'Paused',
            hint: 'Click toggle to switch',
            onClick: () => setEngineActive((prev) => !prev),
            tone: engineActive ? 'emerald' : 'amber',
          },
          {
            label: 'Queued Tasks',
            value: tasks.length,
            hint: `${completedCount} completed`,
          },
          {
            label: 'Awaiting Approval',
            value: awaitingApprovalCount,
            hint: 'Manual checkpoint gate',
            tone: awaitingApprovalCount > 0 ? 'amber' : 'default',
          },
          {
            label: 'Execution Logs',
            value: logs.length,
            hint: 'Audited task runs',
            tone: 'blue',
          },
        ]}
        actions={[
          {
            label: engineActive ? 'Pause Engine' : 'Start Engine',
            icon: engineActive ? Pause : Play,
            onClick: () => setEngineActive(!engineActive),
          },
          {
            label: 'Queue Task',
            icon: Plus,
            onClick: () => setCreateOpen(true),
            variant: 'primary',
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'Permitted Jobs Only',
            description: 'Only metadata syncs, Gmail confirmation checks, draft prep, and safe retries are permitted.',
          },
          {
            step: '02',
            title: 'Approval Gates Enforced',
            description: 'Dispatch tasks automatically pause at AWAITING_APPROVAL until an admin clears them.',
          },
          {
            step: '03',
            title: 'Exponential Backoff',
            description: 'Transient errors retry safely up to maxRetries without violating rate limits.',
          },
        ]}
      />

      {/* Compliance Guardrail Notice */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
          <p className="font-semibold text-red-700 dark:text-red-400">
            Prohibited Automations Hard-Disabled by Policy
          </p>
          <p>
            CAPTCHA solving, phone/KYC/18+ verification bypasses, bulk Gmail account creation, and unauthorized headless
            registration are permanently blocked. All publishing workflows halt at the Administrator Approval checkpoint.
          </p>
        </div>
      </div>

      {/* Task Queue Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
            Task Queue ({tasks.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-4">Task</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Schedule</th>
                <th className="py-3 px-4">Retries</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {tasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No automation tasks queued.
                  </td>
                </tr>
              ) : (
                tasks.map((task) => (
                  <tr key={task.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <p className={DISPLAY_COLORS.category}>{task.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Target: <span className={DISPLAY_COLORS.code}>{task.targetId}</span> ·{' '}
                        {task.environment === 'demo_sandbox' ? 'Demo' : 'Prod'}
                      </p>
                      {task.lastError && (
                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">{task.lastError}</p>
                      )}
                    </td>
                    <td className={`py-3 px-4 text-xs whitespace-nowrap ${DISPLAY_COLORS.action}`}>
                      {task.taskType}
                    </td>
                    <td className={`py-3 px-4 text-xs whitespace-nowrap ${DISPLAY_COLORS.timestamp}`}>
                      {task.scheduleCron || 'Manual'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {task.retryCount}/{task.maxRetries}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={task.status} />
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={runningTaskId === task.id}
                          onClick={() => void evaluateAndRunTask(task, false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Evaluate & Run</span>
                        </button>
                        <button
                          type="button"
                          disabled={runningTaskId === task.id}
                          onClick={() => void evaluateAndRunTask(task, true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium whitespace-nowrap cursor-pointer"
                          title="Test transient error & exponential backoff"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Test Backoff</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Execution Logs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
          Execution History ({logs.length})
        </h3>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {logs.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">No execution logs recorded yet.</p>
          ) : (
            logs.slice(0, 20).map((log) => (
              <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{log.taskName}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{log.message}</p>
                </div>
                <StatusLabel status={log.level} />
              </div>
            ))
          )}
        </div>
      </div>

      {/* Queue Task Modal */}
      <AnimatePresence>
        {createOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleCreateSubmit}
              className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl"
            >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
                Queue Compliant Automation Task
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Task Name
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={140}
                value={taskName}
                onChange={(e) => setTaskName(e.target.value)}
                placeholder="e.g. Hourly Authorized Inbox Confirmation Scan"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Permitted Task Type
              </label>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as AutomationTaskType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {PERMITTED_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} — {t.desc}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Target Account / Ad ID
                </label>
                <input
                  type="text"
                  required
                  minLength={1}
                  maxLength={128}
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Schedule (Cron)
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={scheduleCron}
                  onChange={(e) => setScheduleCron(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={requiresManualApproval || taskType === 'APPROVAL_DISPATCH'}
                  disabled={taskType === 'APPROVAL_DISPATCH'}
                  onChange={(e) => setRequiresManualApproval(e.target.checked)}
                />
                <span>Require Administrator Approval Checkpoint</span>
              </label>

              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as EnvironmentMode)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="production">Production</option>
              </select>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                Queue Task
              </button>
            </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
