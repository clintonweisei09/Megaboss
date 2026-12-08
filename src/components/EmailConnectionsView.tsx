import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { RefreshCw, Send, Search, MailCheck, AlertCircle, CheckCircle2, Mail, ExternalLink } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { CategoryHomepage } from './CategoryHomepage.tsx';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import { StatusLabel } from './StatusLabel.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { apiFetch } from '../lib/apiClient.ts';
import {
  formatFirebaseAuthError,
  getCachedGoogleAccessToken,
  getCachedGoogleEmail,
} from '../lib/firebase.ts';
import { DISPLAY_COLORS } from '../lib/displayStyles.ts';
import type { EmailConnection, GmailMessageSummary } from '../types/megamanager.ts';

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function formatGmailApiError(prefix: string, status: number, rawBody: string): string {
  try {
    const parsed = JSON.parse(rawBody) as { error?: { message?: string } };
    const message = parsed?.error?.message;
    if (typeof message === 'string' && message.trim()) {
      return `${prefix} (${status}): ${message}`;
    }
  } catch {
    // Fall back to trimmed raw response
  }
  return `${prefix} (${status}): ${rawBody.slice(0, 400)}`;
}

function extractGmailDisabledEnableUrl(message: string): string | null {
  const lower = message.toLowerCase();
  if (
    !lower.includes('has not been used in project') &&
    !lower.includes('it is disabled') &&
    !lower.includes('gmail api has not been used')
  ) {
    return null;
  }
  const match = message.match(/https:\/\/console\.developers\.google\.com\/[^\s"']+/i);
  if (match?.[0]) {
    return match[0];
  }
  return `https://console.cloud.google.com/apis/library/gmail.googleapis.com?project=${encodeURIComponent(firebaseConfig.projectId)}`;
}

interface EmailConnectionsViewProps {
  connections: EmailConnection[];
  googleAccessToken: string | null;
  userEmail: string;
  onReconnectGoogle: () => Promise<string | null>;
  onClearGoogleToken: () => void;
  onCreateConnection: (email: string) => Promise<void>;
  onUpdateConnection: (id: string, updates: Partial<EmailConnection>) => Promise<void>;
  onNotify: (title: string, description: string, type: 'success' | 'error' | 'info' | 'warning') => void;
}

export function EmailConnectionsView({
  connections,
  googleAccessToken,
  userEmail,
  onReconnectGoogle,
  onClearGoogleToken,
  onCreateConnection,
  onUpdateConnection,
  onNotify,
}: EmailConnectionsViewProps) {
  const [searchQuery, setSearchQuery] = useState('confirm OR verify OR registration');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [scanning, setScanning] = useState(false);
  const [selectedMsg, setSelectedMsg] = useState<GmailMessageSummary | null>(null);

  // Send Notification Form + Mandatory Confirmation Dialog
  const [sendTo, setSendTo] = useState('');
  const [sendSubject, setSendSubject] = useState('MegaManager — Advertiser Verification & Status Update');
  const [sendBody, setSendBody] = useState(
    'Hello,\n\nYour authorized advertiser account status has been reviewed in MegaManager. Please confirm receipt of your onboarding verification notice.\n\nRegards,\nMegaManager Operations'
  );
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const healthyCount = connections.filter((c) => c.connectionHealth === 'HEALTHY').length;
  const totalConfirmations = connections.reduce((acc, c) => acc + (c.confirmationMessageCount || 0), 0);

  const [authorizingGmail, setAuthorizingGmail] = useState(false);
  const [authorizedGmailEmail, setAuthorizedGmailEmail] = useState<string | null>(() =>
    getCachedGoogleEmail()
  );
  const [gmailApiDisabledUrl, setGmailApiDisabledUrl] = useState<string | null>(null);
  const [gmailAuthError, setGmailAuthError] = useState<string | null>(null);
  const activeGmailEmail = authorizedGmailEmail || userEmail;

  useEffect(() => {
    const cachedEmail = getCachedGoogleEmail();
    if (cachedEmail) {
      setAuthorizedGmailEmail(cachedEmail);
    } else if (!googleAccessToken) {
      setAuthorizedGmailEmail(null);
    }
  }, [googleAccessToken]);

  const oauthAudienceUrl = `https://console.cloud.google.com/auth/audience?project=${encodeURIComponent(firebaseConfig.projectId)}`;
  const oauthConsentUrl = `https://console.cloud.google.com/apis/credentials/consent?project=${encodeURIComponent(firebaseConfig.projectId)}`;

  const isGmailTokenError = (message: string): boolean => {
    const lower = message.toLowerCase();
    return (
      lower.includes('invalid credentials') ||
      lower.includes('unauthenticated') ||
      lower.includes('access_token_scope_insufficient') ||
      lower.includes('insufficient authentication scopes') ||
      lower.includes('missing google oauth access token') ||
      lower.includes('(401)')
    );
  };

  const handleAuthorizeGmail = async (): Promise<boolean> => {
    if (authorizingGmail) return false;
    setAuthorizingGmail(true);
    try {
      const authorizedEmail = await onReconnectGoogle();
      const targetEmail = (authorizedEmail || userEmail || '').trim();
      if (!targetEmail || !targetEmail.includes('@')) {
        onNotify(
          'Gmail Account Needed',
          'Google authorization finished, but no verified Gmail address was provided.',
          'warning'
        );
        return false;
      }
      const existing = connections.find((c) => c.email.toLowerCase() === targetEmail.toLowerCase());
      if (existing) {
        await onUpdateConnection(existing.id, {
          connectionHealth: 'HEALTHY',
          verificationStatus: 'CONFIRMED',
          lastCheckedAt: new Date().toISOString(),
        });
      } else {
        await onCreateConnection(targetEmail);
      }
      setAuthorizedGmailEmail(targetEmail);
      setGmailAuthError(null);
      onNotify('Gmail Authorized', `Connected inbox ${targetEmail}.`, 'success');
      return true;
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err || 'Gmail authorization failed.');
      let friendly = formatFirebaseAuthError(err);
      try {
        const parsed = JSON.parse(raw) as { error?: string; path?: string };
        if (parsed.error) {
          friendly = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
        }
      } catch {
        // Use formatted Firebase auth error
      }
      setGmailAuthError(friendly);
      onNotify('Gmail Authorization Failed', friendly, 'error');
      return false;
    } finally {
      setAuthorizingGmail(false);
    }
  };

  const handleScanInbox = async () => {
    let activeToken = googleAccessToken || getCachedGoogleAccessToken();
    if (!activeToken) {
      const authorized = await handleAuthorizeGmail();
      if (!authorized) return;
      activeToken = getCachedGoogleAccessToken();
    }
    if (!activeToken) {
      onNotify('Gmail Session Needed', 'Please click "Authorize with Google" first.', 'warning');
      return;
    }

    setScanning(true);
    try {
      let scannedMessages: GmailMessageSummary[] = [];
      try {
        const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
        listUrl.searchParams.set('maxResults', '12');
        listUrl.searchParams.set('q', searchQuery.trim() || 'in:inbox');
        const listRes = await fetch(listUrl.toString(), {
          headers: { Authorization: `Bearer ${activeToken}` },
        });
        if (!listRes.ok) {
          const errText = await listRes.text();
          throw new Error(formatGmailApiError('Gmail API error', listRes.status, errText));
        }
        const listJson = (await listRes.json()) as { messages?: { id: string; threadId: string }[] };
        const rawMessages = listJson.messages || [];
        const details = await Promise.all(
          rawMessages.slice(0, 10).map(async (m) => {
            const msgRes = await fetch(
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
              { headers: { Authorization: `Bearer ${activeToken}` } }
            );
            if (!msgRes.ok) return null;
            const msgData = (await msgRes.json()) as {
              id: string;
              threadId: string;
              snippet?: string;
              payload?: { headers?: { name: string; value: string }[] };
            };
            const headers = msgData.payload?.headers || [];
            const getHeader = (name: string) =>
              headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
            const subject = getHeader('Subject') || '(No Subject)';
            const from = getHeader('From') || 'Unknown';
            const date = getHeader('Date') || '';
            const snippet = msgData.snippet || '';
            const combined = `${subject} ${from} ${snippet}`.toLowerCase();
            return {
              id: msgData.id,
              threadId: msgData.threadId,
              subject,
              from,
              date,
              snippet,
              isConfirmationCandidate:
                combined.includes('confirm') ||
                combined.includes('verify') ||
                combined.includes('megapersonals') ||
                combined.includes('registration'),
            } satisfies GmailMessageSummary;
          })
        );
        scannedMessages = details.filter((item): item is GmailMessageSummary => item !== null);
      } catch (directErr) {
        if (directErr instanceof TypeError) {
          const fallback = await apiFetch<{ messages: GmailMessageSummary[] }>('/api/gmail/messages', {
            method: 'POST',
            includeGoogleAccessToken: true,
            googleAccessToken: activeToken,
            body: JSON.stringify({ q: searchQuery }),
          });
          scannedMessages = fallback.messages || [];
        } else {
          throw directErr;
        }
      }

      setMessages(scannedMessages);
      const confirmCount = scannedMessages.filter((m) => m.isConfirmationCandidate).length;

      const targetEmailLower = activeGmailEmail.trim().toLowerCase();
      const existingConn = connections.find((c) => c.email.toLowerCase() === targetEmailLower);
      if (existingConn) {
        await onUpdateConnection(existingConn.id, {
          connectionHealth: 'HEALTHY',
          verificationStatus: confirmCount > 0 ? 'CONFIRMED' : existingConn.verificationStatus,
          confirmationMessageCount: confirmCount,
          lastCheckedAt: new Date().toISOString(),
        });
      }
      setGmailApiDisabledUrl(null);
      onNotify(
        'Inbox Scanned',
        `Retrieved ${scannedMessages.length} messages (${confirmCount} confirmation candidate(s)).`,
        'success'
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to scan Gmail';
      const disabledUrl = extractGmailDisabledEnableUrl(message);
      if (disabledUrl) {
        setGmailApiDisabledUrl(disabledUrl);
      }
      if (isGmailTokenError(message)) {
        onClearGoogleToken();
      }
      onNotify('Gmail Scan Failed', message, 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleSendConfirmed = async () => {
    const activeToken = googleAccessToken || getCachedGoogleAccessToken();
    if (!activeToken) {
      setConfirmSendOpen(false);
      onNotify('Gmail Session Needed', 'Please click "Authorize with Google" before sending.', 'warning');
      return;
    }

    setSending(true);
    try {
      const cleanTo = sendTo.trim().replace(/[\r\n]/g, '');
      const cleanSubject = sendSubject.trim().replace(/[\r\n]/g, '').slice(0, 160);
      const cleanBody = sendBody.trim().slice(0, 4000);
      const mimeMessage = [
        `To: ${cleanTo}`,
        `Subject: ${cleanSubject}`,
        'Content-Type: text/plain; charset="UTF-8"',
        '',
        cleanBody,
      ].join('\r\n');

      try {
        const directRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${activeToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ raw: encodeBase64UrlUtf8(mimeMessage) }),
        });
        if (!directRes.ok) {
          const errText = await directRes.text();
          throw new Error(formatGmailApiError('Gmail send failed', directRes.status, errText));
        }
      } catch (directErr) {
        if (directErr instanceof TypeError) {
          await apiFetch('/api/gmail/send', {
            method: 'POST',
            includeGoogleAccessToken: true,
            googleAccessToken: activeToken,
            body: JSON.stringify({
              to: cleanTo,
              subject: cleanSubject,
              body: cleanBody,
            }),
          });
        } else {
          throw directErr;
        }
      }

      setGmailApiDisabledUrl(null);
      setConfirmSendOpen(false);
      setSendTo('');
      onNotify('Notification Sent', `Administrative notification sent via Gmail to ${cleanTo}.`, 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send email';
      const disabledUrl = extractGmailDisabledEnableUrl(message);
      if (disabledUrl) {
        setGmailApiDisabledUrl(disabledUrl);
        setConfirmSendOpen(false);
      }
      if (isGmailTokenError(message)) {
        onClearGoogleToken();
        setConfirmSendOpen(false);
      }
      onNotify('Send Failed', message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <CategoryHomepage
        kicker="Messaging · Gmail OAuth"
        title="Email Connections & Verification Inbox"
        description="Connect any authorized Google Workspace or Gmail account using Google's account chooser, scan for registration confirmation emails, and send administrator-confirmed notices."
        icon={Mail}
        stats={[
          {
            label: 'Connected Accounts',
            value: connections.length,
            hint: 'Authorized addresses',
          },
          {
            label: 'Healthy Connections',
            value: healthyCount,
            hint: 'Active sync records',
            tone: healthyCount > 0 ? 'emerald' : 'default',
          },
          {
            label: 'Confirmation Matches',
            value: totalConfirmations,
            hint: 'Scanned verification emails',
            tone: 'blue',
          },
          {
            label: 'Browser OAuth Session',
            value: googleAccessToken ? 'Connected' : 'Pending',
            hint: googleAccessToken ? activeGmailEmail : 'Click Authorize Gmail',
            tone: googleAccessToken ? 'emerald' : 'amber',
          },
        ]}
        actions={[
          {
            label: scanning ? 'Scanning...' : 'Scan Gmail Inbox',
            icon: RefreshCw,
            onClick: () => void handleScanInbox(),
            disabled: scanning || authorizingGmail,
          },
          {
            label: authorizingGmail
              ? 'Authorizing Gmail...'
              : googleAccessToken
              ? 'Switch / Refresh Gmail Account'
              : 'Choose Gmail Account',
            icon: MailCheck,
            onClick: () => void handleAuthorizeGmail(),
            variant: 'primary',
            disabled: authorizingGmail,
          },
        ]}
        steps={[
          {
            step: '01',
            title: 'User-Chosen OAuth',
            description: 'Google account picker always prompts you to select any authorized Gmail account — no personal default is forced.',
          },
          {
            step: '02',
            title: 'Read-Only Scan',
            description: 'Queries your connected inbox via official Gmail REST API (`gmail.readonly`) for confirmation matches.',
          },
          {
            step: '03',
            title: 'Explicit Send Gate',
            description: 'Outbound notices require explicit administrator confirmation and keep tokens strictly in memory.',
          },
        ]}
      />

      {/* OAuth Connection Health Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-red-700 dark:text-red-400">
              Active Gmail Authorization Status
            </h2>
            {googleAccessToken ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  Connected as <span className={DISPLAY_COLORS.email}>{activeGmailEmail}</span>
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Authorize a Gmail account to enable live inbox scanning</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Connect existing authorized Gmail accounts only. Bulk automated Gmail registration is strictly disabled.
            Access tokens are persisted securely per-user in private Firestore storage across page refreshes and are never saved in localStorage.{' '}
            <a
              href={oauthAudienceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <span>Manage Google OAuth Test Users ({firebaseConfig.projectId})</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <GoogleSignInButton
            onClick={() => void handleAuthorizeGmail()}
            loading={authorizingGmail}
            label={googleAccessToken ? 'Switch or Refresh Gmail' : 'Authorize with Google'}
          />
        </div>
      </div>

      {gmailAuthError && (
        <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-red-700 dark:text-red-400">
              Gmail Authorization Blocked (Error 403: access_denied)
            </p>
            <p className="text-xs text-red-900 dark:text-red-300 leading-relaxed">{gmailAuthError}</p>
            <ol className="text-xs text-red-800 dark:text-red-300/90 leading-relaxed list-decimal list-inside space-y-0.5">
              <li>
                Open <strong>Add OAuth Test Users</strong> for project{' '}
                <span className="font-mono font-semibold">{firebaseConfig.projectId}</span>.
              </li>
              <li>
                Under <strong>Test users</strong>, click <strong>+ Add users</strong> and add{' '}
                <span className="font-mono font-semibold">{userEmail || 'your Gmail address'}</span> plus any Gmail
                account you want to select in the chooser (or click <strong>Publish App</strong>, then choose{' '}
                <strong>Advanced → Go to {firebaseConfig.authDomain}</strong> when prompted).
              </li>
              <li>Save in Google Cloud Console, then return here and click <strong>Authorize with Google</strong>.</li>
            </ol>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={oauthAudienceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold whitespace-nowrap"
            >
              <span>Add OAuth Test Users</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={oauthConsentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 text-xs font-medium text-red-900 dark:text-red-200 hover:bg-red-100 dark:hover:bg-red-900/40 whitespace-nowrap"
            >
              <span>OAuth Consent Screen</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setGmailAuthError(null)}
              className="px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 text-xs font-medium text-red-900 dark:text-red-200 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {gmailApiDisabledUrl && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-amber-950 dark:text-amber-200">
              Enable Gmail API in Google Cloud Console
            </p>
            <p className="text-xs text-amber-900 dark:text-amber-300 leading-relaxed">
              Google blocked the request because the Gmail API is still disabled on project{' '}
              <span className="font-mono font-semibold">{firebaseConfig.projectId}</span>. Open the link below, click{' '}
              <strong>Enable</strong>, wait 1–2 minutes for propagation, and retry sending.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={gmailApiDisabledUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap"
            >
              <span>Enable Gmail API</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setGmailApiDisabledUrl(null)}
              className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Connected Accounts Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
            Connected Email Accounts ({connections.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="px-4 py-3">Authorized Email</th>
                <th className="px-4 py-3">Environment</th>
                <th className="px-4 py-3">Connection Health</th>
                <th className="px-4 py-3">Verification Status</th>
                <th className="px-4 py-3 text-right">Confirmation Messages</th>
                <th className="px-4 py-3">Last Checked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {connections.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    No Gmail connections registered yet. Use Authorize with Google above to connect your chosen inbox.
                  </td>
                </tr>
              ) : (
                connections.map((conn) => (
                  <tr key={conn.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className={`px-4 py-3 ${DISPLAY_COLORS.email}`}>{conn.email}</td>
                    <td className={`px-4 py-3 text-xs ${DISPLAY_COLORS.action}`}>
                      {conn.environment}
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={conn.connectionHealth} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={conn.verificationStatus} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {conn.confirmationMessageCount}
                    </td>
                    <td className={`px-4 py-3 text-xs ${DISPLAY_COLORS.timestamp}`}>
                      {conn.lastCheckedAt ? new Date(conn.lastCheckedAt).toLocaleString() : 'Never'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Gmail Scanner & Notification Sender */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Scanner */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
                Check Registration Confirmation Messages
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Queries connected Gmail inbox via official Gmail REST API (`gmail.readonly`)
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.985 }}
              onClick={handleScanInbox}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Scanning...' : 'Scan Gmail'}</span>
            </motion.button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-80 overflow-y-auto">
            {messages.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Click &quot;Scan Gmail&quot; with an active Google session to inspect recent confirmation messages.
              </div>
            ) : (
              messages.map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => setSelectedMsg(msg)}
                  className="w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors space-y-1 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm truncate ${DISPLAY_COLORS.category}`}>
                      {msg.subject}
                    </span>
                    {msg.isConfirmationCandidate && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                        <MailCheck className="w-3.5 h-3.5" />
                        <span>Confirmation Match</span>
                      </span>
                    )}
                  </div>
                  <p className={`text-xs truncate ${DISPLAY_COLORS.email}`}>{msg.from}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{msg.snippet}</p>
                </button>
              ))
            )}
          </div>

          {selectedMsg && (
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs space-y-1.5">
              <div className="flex justify-between gap-2">
                <strong className="text-slate-900 dark:text-slate-100">{selectedMsg.subject}</strong>
                <button
                  type="button"
                  onClick={() => setSelectedMsg(null)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
              <p className="text-slate-500 dark:text-slate-400">From: {selectedMsg.from}</p>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{selectedMsg.snippet}</p>
            </div>
          )}
        </div>

        {/* Send Permitted Administrative Notification */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
              Send Permitted Administrative Notification
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sends an administrative message from your authorized Gmail account (`gmail.send`) after explicit confirmation.
            </p>
          </div>

          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Recipient Email</span>
              <input
                type="email"
                value={sendTo}
                onChange={(e) => setSendTo(e.target.value)}
                placeholder="advertiser@example.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Subject</span>
              <input
                type="text"
                value={sendSubject}
                onChange={(e) => setSendSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Message Body</span>
              <textarea
                rows={4}
                value={sendBody}
                onChange={(e) => setSendBody(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </label>
            {!googleAccessToken && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                <span>Gmail send permission is required for this browser session.</span>
                <button
                  type="button"
                  disabled={authorizingGmail}
                  onClick={() => void handleAuthorizeGmail()}
                  className="font-semibold underline underline-offset-2 hover:text-amber-950 dark:hover:text-amber-100 cursor-pointer disabled:opacity-60"
                >
                  {authorizingGmail ? 'Authorizing...' : 'Authorize Gmail now'}
                </button>
              </div>
            )}

            <div className="flex justify-end">
              <motion.button
                type="button"
                whileTap={{ scale: 0.985 }}
                disabled={authorizingGmail}
                onClick={async () => {
                  if (!sendTo.trim() || !sendTo.includes('@')) {
                    onNotify('Invalid Recipient', 'Enter a valid recipient email address.', 'warning');
                    return;
                  }
                  if (!sendSubject.trim() || !sendBody.trim()) {
                    onNotify('Incomplete Email', 'Enter both a subject and message body.', 'warning');
                    return;
                  }
                  if (!(googleAccessToken || getCachedGoogleAccessToken())) {
                    const authorized = await handleAuthorizeGmail();
                    if (!authorized) return;
                  }
                  setConfirmSendOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>
                  {authorizingGmail
                    ? 'Authorizing Gmail...'
                    : googleAccessToken
                    ? 'Send Notification'
                    : 'Authorize Gmail & Send'}
                </span>
              </motion.button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmSendOpen}
        title="Send Email via Connected Gmail?"
        description={`Confirm sending "${sendSubject}" to ${sendTo} using your authorized Gmail account (${activeGmailEmail})?`}
        confirmLabel="Confirm & Send"
        busy={sending}
        onCancel={() => setConfirmSendOpen(false)}
        onConfirm={handleSendConfirmed}
      />
    </div>
  );
}
