import { useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, ArrowUpRight, type LucideIcon } from 'lucide-react';

export interface CategoryStatTile {
  label: string;
  value: string | number;
  hint: string;
  onClick?: () => void;
  active?: boolean;
  tone?: 'default' | 'emerald' | 'amber' | 'red' | 'blue';
}

export interface CategoryAction {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
}

export interface CategoryStep {
  step: string;
  title: string;
  description: string;
}

interface CategoryHomepageProps {
  kicker: string;
  title: string;
  description: string;
  icon: LucideIcon;
  stats: CategoryStatTile[];
  actions?: CategoryAction[];
  guideTitle?: string;
  steps?: CategoryStep[];
  children?: ReactNode;
}

const VALUE_TONE_CLASSES: Record<NonNullable<CategoryStatTile['tone']>, string> = {
  default: 'text-slate-900 dark:text-slate-100',
  emerald: 'text-emerald-700 dark:text-emerald-400',
  amber: 'text-amber-700 dark:text-amber-400',
  red: 'text-red-700 dark:text-red-400',
  blue: 'text-blue-700 dark:text-blue-400',
};

export function CategoryHomepage({
  kicker,
  title,
  description,
  icon: Icon,
  stats,
  actions = [],
  guideTitle = 'Workflow Overview & Safeguards',
  steps = [],
  children,
}: CategoryHomepageProps) {
  const [guideOpen, setGuideOpen] = useState(false);

  return (
    <motion.section
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      aria-label={`${title} overview`}
      className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800/90 rounded-xl overflow-hidden shadow-2xs transition-colors duration-200"
    >
      {/* Hero Banner Header */}
      <div className="bg-hero-surface p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-red-600 dark:text-red-400">
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{kicker}</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-red-700 dark:text-red-400 tracking-tight text-balance">
            {title}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
            {description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {actions.map((action) => {
            const ActionIcon = action.icon;
            const isPrimary = action.variant === 'primary';
            return (
              <motion.button
                key={action.label}
                type="button"
                disabled={action.disabled}
                onClick={action.onClick}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.985 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-55 ${
                  isPrimary
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-xs hover:shadow-sm'
                    : 'border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-950/80 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {ActionIcon && <ActionIcon className="w-4 h-4 shrink-0" />}
                <span>{action.label}</span>
              </motion.button>
            );
          })}

          {steps.length > 0 && (
            <motion.button
              type="button"
              onClick={() => setGuideOpen((prev) => !prev)}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              aria-expanded={guideOpen}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{guideOpen ? 'Hide Guide' : 'Workflow Guide'}</span>
              <motion.span
                animate={{ rotate: guideOpen ? 180 : 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="inline-flex"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </motion.span>
            </motion.button>
          )}
        </div>
      </div>

      {/* Interactive Category Stats Strip (Hairline Divided, Single Elevation) */}
      {stats.length > 0 && (
        <div
          className={`border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 ${
            stats.length >= 4 ? 'lg:grid-cols-4' : stats.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
          } divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800`}
        >
          {stats.map((stat) => {
            const toneClass = VALUE_TONE_CLASSES[stat.tone || 'default'];
            const interactive = Boolean(stat.onClick);
            const Tag = interactive ? motion.button : 'div';
            return (
              <Tag
                key={stat.label}
                {...(interactive
                  ? {
                      type: 'button' as const,
                      onClick: stat.onClick,
                      whileHover: { backgroundColor: 'rgba(148, 163, 184, 0.08)' },
                      whileTap: { scale: 0.99 },
                      transition: { duration: 0.12 },
                    }
                  : {})}
                className={`p-4 sm:px-5 text-left flex flex-col justify-between gap-1.5 transition-all duration-150 ${
                  interactive ? 'cursor-pointer hover:bg-slate-50/90 dark:hover:bg-slate-800/40' : ''
                } ${
                  stat.active
                    ? 'bg-gradient-to-br from-blue-50/90 via-blue-50/50 to-sky-50/60 dark:from-blue-950/45 dark:via-blue-950/25 dark:to-indigo-950/35'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                    {stat.label}
                  </span>
                  {interactive && (
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                  )}
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`font-display text-2xl font-bold font-mono tabular-nums ${toneClass}`}>
                    {stat.value}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{stat.hint}</span>
                </div>
              </Tag>
            );
          })}
        </div>
      )}

      {/* Collapsible Workflow Guide */}
      <AnimatePresence initial={false}>
        {guideOpen && steps.length > 0 && (
          <motion.div
            key="guide-panel"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
          >
            <div className="p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {guideTitle}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {steps.map((s) => (
                  <div key={s.step} className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-mono text-blue-600 dark:text-blue-400">
                      <span>{s.step}</span>
                      <span className="text-slate-300 dark:text-slate-700">/</span>
                      <span className="font-sans font-semibold text-slate-900 dark:text-slate-100">{s.title}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{s.description}</p>
                  </div>
                ))}
              </div>
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
