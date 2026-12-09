import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Menu,
  Calendar,
  ChevronDown,
  LogOut,
  Settings,
  Shield,
  Sun,
  Moon,
  User,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { NavSection } from '../types/megamanager.ts';

interface TopBarProps {
  activeSection: NavSection;
  userEmail: string;
  userRole: string;
  isOnline: boolean;
  clientIp?: string;
  theme: 'light' | 'dark';
  urgentAlertCount?: number;
  alertSoundEnabled?: boolean;
  onToggleSecurityAlerts?: () => void;
  onToggleTheme: () => void;
  onOpenMobileNav: () => void;
  onToggleDesktopSidebar: () => void;
  onSelectSection: (section: NavSection) => void;
  onSignOut: () => void;
}

const SECTION_HEADERS: Record<NavSection, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Account Dashboard',
    subtitle: 'Overview of your Gmail and Mega accounts',
  },
  gmail: {
    title: 'Gmail Accounts',
    subtitle: 'Manage Gmail credentials, OAuth links, and account associations',
  },
  mega: {
    title: 'Mega Accounts',
    subtitle: 'Manage MegaPersonals accounts, US Mail links, CSV imports, and profiles',
  },
  automation_dashboard: {
    title: 'Automation Dashboard',
    subtitle: 'Manage Gmail OAuth setup, MegaPersonals workflows, and real backend execution logs',
  },
  proxy_ip: {
    title: 'Proxy / IP Authorization',
    subtitle: 'Control IPv4/IPv6 allowlists and server login restrictions',
  },
  logs: {
    title: 'Activity Logs',
    subtitle: 'Real-time account actions, IP authorization checks, and security audit history',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Administrator access, vault security, sessions, and system preferences',
  },
  help: {
    title: 'Help & Support',
    subtitle: 'Operator setup guide, OAuth instructions, encryption, and Firestore rules',
  },
  accounts: {
    title: 'Mega Accounts',
    subtitle: 'Manage MegaPersonals accounts, profiles, and verification readiness',
  },
  emails: {
    title: 'Gmail Accounts',
    subtitle: 'Connect authorized Gmail OAuth accounts and scan confirmation emails',
  },
  verifications: {
    title: 'Verification & KYC',
    subtitle: 'Phone, AgeSmart.eu, and identity verification management',
  },
  integrations: {
    title: 'Integrations',
    subtitle: 'Manage third-party verification and workspace API configurations',
  },
  advertisements: {
    title: 'Advertisements',
    subtitle: 'Draft, review, and track compliant directory advertisements',
  },
  campaigns: {
    title: 'Campaigns',
    subtitle: 'Review approval checkpoints and active US regional campaigns',
  },
  locations: {
    title: 'US Locations',
    subtitle: 'Manage US state, city, and ZIP targeting locations',
  },
  automation: {
    title: 'Automation Engine',
    subtitle: 'Schedule compliant account syncs and inbox verification reminders',
  },
  tokens: {
    title: 'Token Management',
    subtitle: 'Manage hashed internal application tokens and API credentials',
  },
  reports: {
    title: 'Reports & Exports',
    subtitle: 'Export sanitized operational CSV and compliance summaries',
  },
};

function formatHeaderClock(date: Date): string {
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function TopBar({
  activeSection,
  userEmail,
  userRole,
  isOnline,
  clientIp,
  theme,
  urgentAlertCount = 0,
  alertSoundEnabled = true,
  onToggleSecurityAlerts,
  onToggleTheme,
  onOpenMobileNav,
  onToggleDesktopSidebar,
  onSelectSection,
  onSignOut,
}: TopBarProps) {
  const [clockText, setClockText] = useState(() => formatHeaderClock(new Date()));
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(formatHeaderClock(new Date()));
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const headerInfo = SECTION_HEADERS[activeSection] || SECTION_HEADERS.dashboard;
  const displayTitle = userRole === 'Super Admin' ? 'Admin' : 'Subscriber';

  return (
    <header className="sticky top-0 z-30 min-h-[70px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/90 dark:border-slate-800 px-4 lg:px-7 py-2.5 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-3.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          className="hidden lg:inline-flex p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label="Toggle sidebar width"
        >
          <Menu className="w-5 h-5" />
        </button>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="min-w-0"
          >
            <h1 className="font-display text-xl lg:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {headerInfo.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:block">
              {headerInfo.subtitle}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex items-center gap-2.5 lg:gap-4 shrink-0">
        {/* Live Connection Indicator backed by real health ping */}
        <div
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap ${
            isOnline
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800/70 dark:text-emerald-300'
              : 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-800/70 dark:text-amber-300'
          }`}
          title={clientIp ? `Observed IP: ${clientIp}` : undefined}
        >
          <span
            className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-amber-500'}`}
          />
          <span>{isOnline ? 'Online' : 'Reconnecting'}</span>
        </div>

        {/* Security & IP Enforcement Alert Badge Button */}
        {onToggleSecurityAlerts && (
          <button
            type="button"
            onClick={onToggleSecurityAlerts}
            className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              urgentAlertCount > 0
                ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-300'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100 dark:bg-slate-950/60 dark:border-slate-800 dark:text-slate-300'
            }`}
            title="Security & IP Enforcement Alerts and Sound Controls"
            aria-label={`Security alerts (${urgentAlertCount} unread)`}
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Alerts</span>
            {alertSoundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 opacity-75" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 opacity-60" />
            )}
            {urgentAlertCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums leading-none">
                {urgentAlertCount > 99 ? '99+' : urgentAlertCount}
              </span>
            )}
          </button>
        )}

        {/* Live Date / Time */}
        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
          <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
          <span>{clockText}</span>
        </div>

        {/* Admin / Subscriber Account Menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-expanded={menuOpen}
            aria-label="Account menu"
          >
            <span className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </span>
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
              {displayTitle}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          <AnimatePresence>
            {menuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="absolute right-0 mt-2 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-2 z-50"
              >
                <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 space-y-0.5">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {userEmail}
                  </p>
                  <p className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                    Role: {userRole}
                  </p>
                  {clientIp && (
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Session IP: {clientIp}
                    </p>
                  )}
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onSelectSection('settings');
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-400" />
                    <span>Settings &amp; Access</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onSelectSection('proxy_ip');
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Shield className="w-3.5 h-3.5 text-blue-500" />
                    <span>Proxy / IP Allowlist</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleTheme();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                    ) : (
                      <Moon className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode</span>
                  </button>
                </div>

                <div className="border-t border-slate-100 dark:border-slate-800 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Logout</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
