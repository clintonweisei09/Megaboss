import { AnimatePresence, motion } from 'motion/react';
import { Menu, Sun, Moon, LogOut } from 'lucide-react';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import { WebsiteTrafficEye } from './WebsiteTrafficEye.tsx';
import type { NavSection, SiteMetrics } from '../types/megamanager.ts';

interface TopBarProps {
  activeSection: NavSection;
  userEmail: string;
  userRole: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  siteMetrics: SiteMetrics;
  onOpenMobileNav: () => void;
  onSignOut: () => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  accounts: 'Accounts',
  verifications: 'Verification & KYC Management',
  integrations: 'Integration Management',
  emails: 'Email Connections',
  advertisements: 'Advertisements',
  campaigns: 'Campaigns',
  locations: 'US Locations',
  automation: 'Automation Engine',
  tokens: 'Token Management',
  logs: 'Activity Logs',
  reports: 'Reports & Exports',
  backend_db: 'Backend & Database Control',
  settings: 'Settings & Access Control',
};

export function TopBar({
  activeSection,
  userEmail,
  userRole,
  theme,
  onToggleTheme,
  siteMetrics = { totalVisitors: 0, totalViews: 0 },
  onOpenMobileNav,
  onSignOut,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-gradient-to-r from-white/92 via-white/88 to-slate-50/90 dark:from-slate-900/92 dark:via-slate-900/88 dark:to-slate-950/90 backdrop-blur-md border-b border-slate-200/85 dark:border-slate-800/85 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0 transition-colors duration-200">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">
            Workspace
          </span>
          <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
          <AnimatePresence mode="wait" initial={false}>
            <motion.h1
              key={activeSection}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="font-display font-semibold text-red-700 dark:text-red-400 truncate"
            >
              {SECTION_TITLES[activeSection]}
            </motion.h1>
          </AnimatePresence>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <WebsiteTrafficEye
          totalVisitors={siteMetrics.totalVisitors}
          totalViews={siteMetrics.totalViews}
        />

        <motion.button
          type="button"
          onClick={onToggleTheme}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.94 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={theme}
              initial={{ opacity: 0, rotate: -35, scale: 0.8 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 35, scale: 0.8 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </motion.span>
          </AnimatePresence>
        </motion.button>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 border-l border-slate-200 dark:border-slate-800 pl-3">
          <span className={`truncate max-w-[160px] ${DISPLAY_COLORS.email}`}>
            {userEmail}
          </span>
          <span aria-hidden="true">·</span>
          <span className={DISPLAY_COLORS.action}>{userRole}</span>
        </div>

        <motion.button
          type="button"
          onClick={onSignOut}
          whileHover={{ y: -0.5 }}
          whileTap={{ scale: 0.97 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </motion.button>
      </div>
    </header>
  );
}
