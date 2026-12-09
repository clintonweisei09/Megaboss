import { useState } from 'react';
import {
  HelpCircle,
  ShieldCheck,
  KeyRound,
  Globe,
  Mail,
  Check,
  Copy,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import type { NavSection } from '../types/megamanager.ts';

interface HelpSupportViewProps {
  projectId: string;
  vaultConfigured: boolean;
  onCopyFirestoreRules: () => Promise<void> | void;
  onOpenRulesModal: () => void;
  onNavigate: (section: NavSection) => void;
}

export function HelpSupportView({
  projectId,
  vaultConfigured,
  onCopyFirestoreRules,
  onOpenRulesModal,
  onNavigate,
}: HelpSupportViewProps) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <HelpCircle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              MegaManager Operator Guide &amp; Security Reference
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              How linked accounts, AES-256-GCM encrypted credentials, Google OAuth, and IP allowlisting work together.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">
            <Mail className="w-5 h-5" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              1. Linked Accounts &amp; CSV Bulk Imports
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Every row on the Dashboard Account List links a Gmail record, MegaPersonals advertiser profile, US Mail
            mailbox, and assigned IP address. Existing imported CSV accounts (up to 20 MB per file) and profile photos
            are preserved automatically and remain searchable across both Dashboard and Mega Accounts.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('mega')}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Open Mega Accounts &amp; CSV Importer &rarr;
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <KeyRound className="w-5 h-5" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              2. AES-256-GCM Credential Encryption
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Gmail and US Mail passwords are encrypted server-side with AES-256-GCM before saving to{' '}
            <span className="font-mono">account_credentials</span>. Passwords stay masked in the table, never appear in
            CSV exports or logs, and are decrypted only on explicit Super Admin click.
          </p>
          {!vaultConfigured ? (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Add <span className="font-mono font-semibold">APP_ENCRYPTION_KEY</span> in Environment Secrets so
                encrypted credentials persist across server restarts.
              </span>
            </div>
          ) : (
            <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              APP_ENCRYPTION_KEY is configured and active.
            </p>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
            <Globe className="w-5 h-5" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              3. Server IPv4 &amp; IPv6 Login Restriction
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Use the Proxy / IP screen to register authorized IPv4 and IPv6 addresses. Always click{' '}
            <strong>Register Current IP</strong> first before enabling <strong>Strict IP Lock</strong> so your own
            admin browser stays allowlisted. Third-party Gmail and MegaPersonals logins are controlled by their own
            platforms.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('proxy_ip')}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Configure Proxy / IP Allowlist &rarr;
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              4. Firestore Security Rules ({projectId})
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Only verified <span className="font-mono">adminmegaproads@gmail.com</span> holds write access. Whenever you
            see a rules sync notice, copy <span className="font-mono">firestore.rules</span> and publish it inside
            Firebase Console &rarr; Firestore &rarr; Rules using the Firebase project owner account.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={async () => {
                await onCopyFirestoreRules();
                setCopied(true);
                setTimeout(() => setCopied(false), 2500);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied Rules' : 'Copy Firestore Rules'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenRulesModal}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              View Rules
            </button>
            <a
              href={`https://console.firebase.google.com/project/${projectId}/firestore/rules`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800"
            >
              <span>Open Firebase Console</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
