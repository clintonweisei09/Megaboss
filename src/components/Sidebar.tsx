import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutGrid,
  Settings,
  FileText,
  Globe,
  HelpCircle,
  LogOut,
  Rocket,
  Cpu,
  KeyRound,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/megamanager.ts';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  onLogout: () => void;
  unreadNotifications: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed?: boolean;
}

type SidebarItemId =
  | 'dashboard'
  | 'gmail'
  | 'mega'
  | 'automation_dashboard'
  | 'tokens'
  | 'settings'
  | 'logs'
  | 'proxy_ip'
  | 'help'
  | 'logout';

interface SidebarItem {
  id: SidebarItemId;
  label: string;
  matchSections?: NavSection[];
}

const SIDEBAR_ITEMS: SidebarItem[] = [
  { id: 'dashboard', label: 'Dashboard', matchSections: ['dashboard'] },
  { id: 'gmail', label: 'Gmail Accounts', matchSections: ['gmail', 'emails'] },
  {
    id: 'mega',
    label: 'Mega Accounts',
    matchSections: ['mega', 'accounts', 'verifications', 'advertisements', 'campaigns', 'locations', 'reports'],
  },
  { id: 'automation_dashboard', label: 'Automation Dashboard', matchSections: ['automation_dashboard', 'automation'] },
  { id: 'tokens', label: 'Token Management', matchSections: ['tokens'] },
  { id: 'settings', label: 'Settings', matchSections: ['settings', 'integrations'] },
  { id: 'logs', label: 'Activity Logs', matchSections: ['logs'] },
  { id: 'proxy_ip', label: 'Proxy / IP', matchSections: ['proxy_ip'] },
  { id: 'help', label: 'Help & Support', matchSections: ['help'] },
  { id: 'logout', label: 'Logout' },
];

function GmailNavBadge() {
  return (
    <span className="w-6 h-6 rounded-md bg-white flex items-center justify-center shrink-0 shadow-2xs">
      <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
        <path fill="#EA4335" d="M20 6v12h-3V9.5L12 13.5 7 9.5V18H4V6l8 6 8-6z" />
        <path fill="#4285F4" d="M4 6v12h3V9.5L4 6z" />
        <path fill="#34A853" d="M20 6v12h-3V9.5L20 6z" />
      </svg>
    </span>
  );
}

function MegaNavBadge() {
  return (
    <span className="w-6 h-6 rounded-full bg-gradient-to-br from-rose-500 to-red-600 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-2xs">
      M
    </span>
  );
}

function renderSidebarIcon(id: SidebarItemId, isActive: boolean) {
  switch (id) {
    case 'dashboard':
      return <LayoutGrid className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-blue-200'}`} />;
    case 'gmail':
      return <GmailNavBadge />;
    case 'mega':
      return <MegaNavBadge />;
    case 'automation_dashboard':
      return <Cpu className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-indigo-300'}`} />;
    case 'tokens':
      return <KeyRound className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-amber-300'}`} />;
    case 'settings':
      return <Settings className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-slate-300'}`} />;
    case 'logs':
      return <FileText className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-slate-300'}`} />;
    case 'proxy_ip':
      return <Globe className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-sky-300'}`} />;
    case 'help':
      return <HelpCircle className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-slate-300'}`} />;
    case 'logout':
      return <LogOut className="w-5 h-5 shrink-0 text-rose-400" />;
  }
}

export function Sidebar({
  activeSection,
  onSelect,
  onLogout,
  unreadNotifications,
  mobileOpen,
  onCloseMobile,
  collapsed = false,
}: SidebarProps) {
  const renderNavContent = (isMobile: boolean) => (
    <div
      className={`flex flex-col h-full bg-navy-sidebar text-white shrink-0 border-r border-slate-900/80 shadow-xl transition-all duration-200 ${
        collapsed && !isMobile ? 'w-[76px]' : 'w-64'
      }`}
    >
      {/* Brand Header */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelect('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl overflow-hidden bg-slate-950 flex items-center justify-center shadow-lg shadow-emerald-950/60 border border-emerald-400/50 shrink-0">
            <img
              src="/assets/aistudio/megaman_24e967b9.png"
              alt="MegaManager logo"
              className="w-full h-full object-cover"
            />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="font-display text-lg font-bold tracking-tight bg-gradient-to-r from-emerald-300 via-green-400 to-lime-300 bg-clip-text text-transparent leading-tight truncate">
                MegaManager
              </p>
              <p className="text-[11px] text-blue-200/80 font-medium truncate">
                Manage Your Accounts
              </p>
            </div>
          )}
        </button>

        {isMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Exact 8 Navigation Items */}
      <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-1.5" aria-label="Main navigation">
        {SIDEBAR_ITEMS.map((item) => {
          const isLogout = item.id === 'logout';
          const isActive = !isLogout && (item.matchSections?.includes(activeSection) ?? false);
          const badgeCount = item.id === 'logs' ? unreadNotifications : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onCloseMobile();
                if (item.id === 'logout') {
                  onLogout();
                } else {
                  onSelect(item.id);
                }
              }}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`group relative w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'text-white shadow-lg shadow-blue-950/60'
                  : isLogout
                  ? 'text-rose-200 hover:bg-rose-500/15 hover:text-white'
                  : 'text-slate-200/90 hover:bg-white/10 hover:text-white'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={isMobile ? 'mobileActiveNav' : 'desktopActiveNav'}
                  transition={{ type: 'spring', stiffness: 460, damping: 36, mass: 0.7 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-blue-500 via-blue-600 to-blue-700 border border-blue-400/40"
                  aria-hidden="true"
                />
              )}

              <span className="relative z-10 flex items-center gap-3 min-w-0">
                {renderSidebarIcon(item.id, isActive)}
                {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
              </span>

              {badgeCount > 0 && (!collapsed || isMobile) && (
                <span className="relative z-10 px-1.5 py-0.5 rounded-md bg-amber-400/20 text-amber-300 text-[11px] font-mono tabular-nums">
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Promo / Security Card matching reference */}
      {(!collapsed || isMobile) && (
        <div className="px-3.5 pb-4 pt-2 shrink-0 space-y-3">
          <div className="bg-sidebar-promo rounded-2xl border border-blue-400/20 p-4 text-center space-y-2.5 shadow-inner">
            <div className="w-10 h-10 mx-auto rounded-xl bg-gradient-to-br from-amber-400/25 to-blue-500/25 border border-white/15 flex items-center justify-center">
              <Rocket className="w-5 h-5 text-amber-300" />
            </div>
            <p className="text-xs font-semibold leading-snug text-slate-100">
              <span className="text-white">Secure</span>
              <span className="text-blue-300"> · </span>
              <span className="text-amber-300">Manage</span>
              <span className="text-blue-300"> · </span>
              <span className="text-white">Grow Your Accounts</span>
            </p>
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onSelect('proxy_ip');
              }}
              className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-400 hover:to-blue-500 text-xs font-semibold text-white shadow-md shadow-blue-950/50 transition-all cursor-pointer"
            >
              IP Security Guard
            </button>
          </div>
          <p className="text-center text-[11px] font-mono text-slate-400">v1.0.0</p>
        </div>
      )}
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
              className="fixed inset-0 bg-slate-950/65"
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
