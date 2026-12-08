export const DISPLAY_COLORS = {
  /** Uniform color across Dashboard and every tab for client, advertiser, customer, and operator names */
  name: 'text-indigo-700 dark:text-indigo-300 font-semibold',
  /** Distinct color for email addresses (clients, Gmail inboxes, reviewers, operators) */
  email: 'text-sky-700 dark:text-sky-400 font-medium',
  /** Distinct color for masked phone numbers and SMS/OTP numbers */
  phone: 'text-teal-700 dark:text-teal-400 font-mono font-medium',
  /** Distinct color for Account IDs, Business IDs, confirmation refs, and provider references */
  code: 'text-amber-700 dark:text-amber-300 font-mono font-medium',
  /** Distinct color for US Cities, States, ZIP codes, and target markets */
  location: 'text-emerald-700 dark:text-emerald-400 font-medium',
  /** Distinct color for advertisement titles, campaign titles, and provider labels */
  category: 'text-violet-700 dark:text-violet-300 font-medium',
  /** Distinct color for actions, categories, roles, and task types */
  action: 'text-cyan-700 dark:text-cyan-300 font-mono font-medium',
  /** Muted tabular timestamps & coordinates */
  timestamp: 'text-slate-500 dark:text-slate-400 font-mono tabular-nums',
} as const;
