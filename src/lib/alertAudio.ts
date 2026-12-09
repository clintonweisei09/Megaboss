import type {
  IpAccessLogRecord,
  NavSection,
  NotificationItem,
  TokenUsageLogRecord,
} from '../types/megamanager.ts';

export type SecurityAlertTone = 'security_siren' | 'sonar_pulse' | 'dual_beep' | 'amber_chime' | 'silent';

export interface SecurityAlertPrefs {
  enabled: boolean;
  tone: SecurityAlertTone;
  volume: number; // 0.05 to 1.0
  urgentOnly: boolean;
  popupAutoShow: boolean;
}

export const ALERT_TONE_OPTIONS: Array<{
  id: SecurityAlertTone;
  label: string;
  description: string;
}> = [
  { id: 'dual_beep', label: 'Dual Tactical Beep', description: 'Two sharp attention tones for urgent blocks' },
  { id: 'security_siren', label: 'Security Alert Chirp', description: 'High-priority escalating security tone' },
  { id: 'sonar_pulse', label: 'Sonar Ping', description: 'Clean resonant ping for IP/session alerts' },
  { id: 'amber_chime', label: 'Soft Amber Chime', description: 'Gentle chime for lower-fatigue monitoring' },
  { id: 'silent', label: 'Visual Badges Only (Silent)', description: 'Show popup badges without playing audio' },
];

export const DEFAULT_SECURITY_ALERT_PREFS: SecurityAlertPrefs = {
  enabled: true,
  tone: 'dual_beep',
  volume: 0.6,
  urgentOnly: true,
  popupAutoShow: true,
};

const STORAGE_KEY = 'mm_security_alert_prefs';

export function loadSecurityAlertPrefs(): SecurityAlertPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_SECURITY_ALERT_PREFS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SECURITY_ALERT_PREFS };
    const parsed = JSON.parse(raw) as Partial<SecurityAlertPrefs>;
    const validTone = ALERT_TONE_OPTIONS.some((t) => t.id === parsed.tone)
      ? (parsed.tone as SecurityAlertTone)
      : DEFAULT_SECURITY_ALERT_PREFS.tone;
    const vol =
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? Math.max(0.05, Math.min(1, parsed.volume))
        : DEFAULT_SECURITY_ALERT_PREFS.volume;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_SECURITY_ALERT_PREFS.enabled,
      tone: validTone,
      volume: vol,
      urgentOnly:
        typeof parsed.urgentOnly === 'boolean' ? parsed.urgentOnly : DEFAULT_SECURITY_ALERT_PREFS.urgentOnly,
      popupAutoShow:
        typeof parsed.popupAutoShow === 'boolean'
          ? parsed.popupAutoShow
          : DEFAULT_SECURITY_ALERT_PREFS.popupAutoShow,
    };
  } catch {
    return { ...DEFAULT_SECURITY_ALERT_PREFS };
  }
}

export function saveSecurityAlertPrefs(prefs: SecurityAlertPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Storage quota or restricted iframe
  }
}

export function playSecurityAlertTone(prefs: SecurityAlertPrefs): boolean {
  if (!prefs.enabled || prefs.tone === 'silent') return false;
  if (typeof window === 'undefined') return false;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const baseGain = Math.max(0.02, Math.min(0.45, prefs.volume * 0.35));
    const now = ctx.currentTime;

    const scheduleBeep = (
      startOffset: number,
      duration: number,
      startFreq: number,
      endFreq: number,
      type: OscillatorType
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now + startOffset);
      if (endFreq !== startFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + startOffset + duration);
      }
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(baseGain, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (prefs.tone === 'security_siren') {
      scheduleBeep(0, 0.16, 740, 1080, 'sawtooth');
      scheduleBeep(0.19, 0.16, 1080, 740, 'sawtooth');
      scheduleBeep(0.38, 0.18, 880, 1240, 'sawtooth');
    } else if (prefs.tone === 'sonar_pulse') {
      scheduleBeep(0, 0.36, 980, 960, 'sine');
    } else if (prefs.tone === 'amber_chime') {
      scheduleBeep(0, 0.22, 660, 660, 'triangle');
      scheduleBeep(0.18, 0.28, 880, 880, 'triangle');
    } else {
      // dual_beep
      scheduleBeep(0, 0.11, 920, 920, 'square');
      scheduleBeep(0.15, 0.14, 1180, 1180, 'square');
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
    return true;
  } catch {
    return false;
  }
}

export interface SecurityAlertItem {
  key: string;
  source: 'IP_ENFORCEMENT' | 'TOKEN_SECURITY' | 'SYSTEM_SECURITY';
  severity: 'URGENT' | 'WARNING';
  title: string;
  message: string;
  ipAddress?: string;
  actorEmail?: string;
  outcome: string;
  recordedAt: string;
  navTarget: NavSection;
}

export function isUrgentIpOutcome(outcome: string): boolean {
  const upper = (outcome || '').toUpperCase();
  return upper === 'LOGIN_REJECTED' || upper === 'RESOURCE_BLOCKED' || upper === 'IP_REVOKED';
}

export function isUrgentTokenOutcome(outcome: string): boolean {
  const upper = (outcome || '').toUpperCase();
  return upper === 'REVOKED' || upper === 'RATE_LIMITED' || upper === 'REJECTED' || upper === 'EXPIRED';
}

export function collectSecurityAlerts(params: {
  ipLogs: IpAccessLogRecord[];
  tokenUsageLogs: TokenUsageLogRecord[];
  notifications: NotificationItem[];
  urgentOnly?: boolean;
}): SecurityAlertItem[] {
  const alerts: SecurityAlertItem[] = [];
  const seen = new Set<string>();
  const urgentOnly = params.urgentOnly ?? true;

  for (const log of params.ipLogs) {
    const isUrgent = isUrgentIpOutcome(log.outcome);
    if (!isUrgent && (urgentOnly || log.outcome !== 'IP_UPDATED')) continue;
    const ts = log.recordedAt || '';
    const key = `ip:${log.outcome}:${log.ipAddress}:${ts.slice(0, 19)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    alerts.push({
      key,
      source: 'IP_ENFORCEMENT',
      severity: isUrgent ? 'URGENT' : 'WARNING',
      title:
        log.outcome === 'LOGIN_REJECTED'
          ? 'Blocked Login IP'
          : log.outcome === 'RESOURCE_BLOCKED'
          ? 'API Access Blocked by IP Lock'
          : log.outcome === 'IP_REVOKED'
          ? 'IP Authorization Revoked'
          : 'IP Security Policy Updated',
      message: log.reason,
      ipAddress: log.ipAddress,
      actorEmail: log.actorEmail,
      outcome: log.outcome,
      recordedAt: ts || new Date().toISOString(),
      navTarget: 'proxy_ip',
    });
  }

  for (const tlog of params.tokenUsageLogs) {
    const isUrgent = isUrgentTokenOutcome(tlog.outcome);
    if (!isUrgent) continue;
    const ts = tlog.recordedAt || '';
    const key = `tok:${tlog.outcome}:${tlog.tokenId}:${ts.slice(0, 19)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    alerts.push({
      key,
      source: 'TOKEN_SECURITY',
      severity: tlog.outcome === 'EXPIRED' ? 'WARNING' : 'URGENT',
      title: `Token ${tlog.outcome.replace(/_/g, ' ')}: ${tlog.tokenLabel}`,
      message: tlog.details || `Token check recorded outcome: ${tlog.outcome}`,
      ipAddress: tlog.clientIp,
      actorEmail: tlog.actorEmail,
      outcome: tlog.outcome,
      recordedAt: ts || new Date().toISOString(),
      navTarget: 'tokens',
    });
  }

  for (const n of params.notifications) {
    if (n.read) continue;
    if (n.severity !== 'error' && (urgentOnly || n.severity !== 'warning')) continue;
    const key = `notif:${n.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    alerts.push({
      key,
      source: 'SYSTEM_SECURITY',
      severity: n.severity === 'error' ? 'URGENT' : 'WARNING',
      title: n.title,
      message: n.message,
      outcome: n.severity.toUpperCase(),
      recordedAt:
        typeof n.createdAt === 'string'
          ? n.createdAt
          : n.createdAt && typeof n.createdAt === 'object' && 'seconds' in n.createdAt
          ? new Date(((n.createdAt as { seconds: number }).seconds || 0) * 1000).toISOString()
          : new Date().toISOString(),
      navTarget: 'logs',
    });
  }

  return alerts.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)).slice(0, 40);
}
