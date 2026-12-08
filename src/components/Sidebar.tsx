import { motion, AnimatePresence } from 'motion/react';
import {
  Users,
  Mail,
  Megaphone,
  Layers,
  MapPin,
  Cpu,
  KeyRound,
  Activity,
  FileBarChart2,
  Database,
  Settings,
  ShieldCheck,
  Plug,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/megamanager.ts';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  showIntegrations?: boolean;
  pendingApprovalCount: number;
  pendingVerificationCount?: number;
  unreadNotifications: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof Users }[] = [
  { id: 'accounts', label: 'Accounts', icon: Users },
  { id: 'verifications', label: 'Verifications', icon: ShieldCheck },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'emails', label: 'Email Connections', icon: Mail },
  { id: 'advertisements', label: 'Advertisements', icon: Megaphone },
  { id: 'campaigns', label: 'Campaigns', icon: Layers },
  { id: 'locations', label: 'US Locations', icon: MapPin },
  { id: 'automation', label: 'Automation', icon: Cpu },
  { id: 'tokens', label: 'Token Management', icon: KeyRound },
  { id: 'logs', label: 'Activity Logs', icon: Activity },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'backend_db', label: 'Backend & Database', icon: Database },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelect,
  showIntegrations = false,
  pendingApprovalCount,
  pendingVerificationCount = 0,
  unreadNotifications,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const visibleNavItems = showIntegrations
    ? NAV_ITEMS
    : NAV_ITEMS.filter((item) => item.id !== 'integrations');

  const renderNavContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 w-64 shrink-0">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-red-600 dark:text-red-400 whitespace-nowrap">
          MegaManager
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const count =
            item.id === 'campaigns' || item.id === 'automation'
              ? pendingApprovalCount
              : item.id === 'verifications'
              ? pendingVerificationCount
              : item.id === 'logs'
              ? unreadNotifications
              : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`relative w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'text-blue-700 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={isMobile ? 'mobileActiveNav' : 'desktopActiveNav'}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-0 rounded-lg bg-blue-50 dark:bg-blue-950/50"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10 flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span className="relative z-10 text-xs font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
        <p className="font-medium text-slate-700 dark:text-slate-300">Compliance Policy Active</p>
        <p className="leading-relaxed">Manual verification &amp; admin approval required before publishing.</p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex shrink-0">{renderNavContent(false)}</aside>
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-slate-950/60"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-50 flex"
            >
              {renderNavContent(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
