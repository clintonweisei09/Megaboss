import { AnimatePresence, motion } from 'motion/react';
import {
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
  ArrowRight,
  CheckCheck,
  Sliders,
  Play,
} from 'lucide-react';
import {
  ALERT_TONE_OPTIONS,
  playSecurityAlertTone,
  type SecurityAlertItem,
  type SecurityAlertPrefs,
  type SecurityAlertTone,
} from '../lib/alertAudio.ts';
import type { NavSection } from '../types/megamanager.ts';

interface SecurityAlertCenterProps {
  open: boolean;
  alerts: SecurityAlertItem[];
  unacknowledgedCount: number;
  prefs: SecurityAlertPrefs;
  onUpdatePrefs: (next: SecurityAlertPrefs) => void;
  onClose: () => void;
  onAcknowledgeAll: () => void;
  onNavigate: (section: NavSection) => void;
}

function formatAlertTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Recent';
  return new Date(ms).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function SecurityAlertCenter({
  open,
  alerts,
  unacknowledgedCount,
  prefs,
  onUpdatePrefs,
  onClose,
  onAcknowledgeAll,
  onNavigate,
}: SecurityAlertCenterProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ opacity: 0, y: -12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.98 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="fixed top-20 right-4 lg:right-6 z-50 w-[min(26rem,calc(100vw-2rem))] bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 rounded-2xl shadow-2xl overflow-hidden"
          role="dialog"
          aria-label="Security and IP Enforcement Alerts"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-rose-600 via-red-600 to-amber-600 text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-tight truncate">
                  Security &amp; IP Alert Center
                </p>
                <p className="text-[11px] text-white/90 tabular-nums">
                  {unacknowledgedCount} unread urgent event{unacknowledgedCount === 1 ? '' : 's'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onUpdatePrefs({
                    ...prefs,
                    enabled: !prefs.enabled,
                  })
                }
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                title={prefs.enabled ? 'Mute alert sounds' : 'Unmute alert sounds'}
                aria-label={prefs.enabled ? 'Mute alert sounds' : 'Unmute alert sounds'}
              >
                {prefs.enabled && prefs.tone !== 'silent' ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                aria-label="Close security alerts"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Inline Audio & Popup Customization Strip */}
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                <Sliders className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                Alert Tone &amp; Badge Controls
              </span>
              <button
                type="button"
                onClick={() =>
                  playSecurityAlertTone({
                    ...prefs,
                    enabled: true,
                    tone: prefs.tone === 'silent' ? 'dual_beep' : prefs.tone,
                  })
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>Test Sound</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-0.5">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Tone Preset</span>
                <select
                  value={prefs.tone}
                  onChange={(e) =>
                    onUpdatePrefs({
                      ...prefs,
                      tone: e.target.value as SecurityAlertTone,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-[11px]"
                >
                  {ALERT_TONE_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-0.5">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Volume ({Math.round(prefs.volume * 100)}%)
                </span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round(prefs.volume * 100)}
                  onChange={(e) =>
                    onUpdatePrefs({
                      ...prefs,
                      volume: Math.max(0.05, Math.min(1, Number(e.target.value) / 100)),
                    })
                  }
                  className="w-full accent-rose-600 mt-1"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.popupAutoShow}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, popupAutoShow: e.target.checked })
                  }
                  className="rounded border-slate-300 text-rose-600"
                />
                <span>Auto-popup on urgent block</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.urgentOnly}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, urgentOnly: e.target.checked })
                  }
                  className="rounded border-slate-300 text-rose-600"
                />
                <span>Urgent only</span>
              </label>
            </div>
          </div>

          {/* Live Alert Feed */}
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {alerts.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No urgent IP blocks or token security alerts recorded yet.
              </div>
            ) : (
              alerts.slice(0, 12).map((item) => (
                <div key={item.key} className="px-4 py-3 text-xs space-y-1 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide ${
                        item.severity === 'URGENT'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                      }`}
                    >
                      {item.outcome}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatAlertTime(item.recordedAt)}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{item.message}</p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {item.ipAddress ? `IP: ${item.ipAddress}` : item.actorEmail || ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate(item.navTarget);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <span>Inspect</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={onAcknowledgeAll}
              disabled={unacknowledgedCount === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Acknowledge All</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigate('proxy_ip');
              }}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Open IP Enforcement &rarr;
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
