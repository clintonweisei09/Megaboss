import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { requireAdmin, requireAuth, type AuthRequest } from './src/server/authMiddleware.ts';
import { isAuthorizedAdminEmail } from './src/lib/accessControl.ts';
import {
  checkComplianceRules,
  evaluateTaskCompliance,
  generateInternalToken,
  verifyInternalToken,
} from './src/server/services.ts';
import {
  confirmSmsOtp,
  createAgeSmartSession,
  getVerificationProvidersStatus,
  mapProviderStatusToRecordStatus,
  requestSmsOtp,
  runDemoVerificationSimulation,
  syncVerificationWithProvider,
  validatePhoneNumber,
  verifyAgeSmartWebhookSignature,
} from './src/server/verificationService.ts';
import {
  checkIntegrationConnection,
  getIntegrationsOverview,
  isIntegrationEnabled,
  isIntegrationsTabEnabled,
  isValidIntegrationCategory,
  setIntegrationEnabled,
} from './src/server/integrationManager.ts';
import { parseAccountsCsv } from './src/lib/csvUtils.ts';
import { SAMPLE_ACCOUNT_RECORDS } from './src/data/sampleAccounts.ts';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const FIRESTORE_DATABASE_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-fde783d9-7416-4328-b3ba-bd943de6a3ac';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Lightweight pre-auth website traffic buffer (flushed into Firestore site_metrics/global by signed-in clients)
  const seenVisitorIds = new Set<string>();
  const pendingVisitorIds = new Set<string>();
  let pendingViewCount = 0;
  let cachedBaselineTotals = { totalVisitors: 0, totalViews: 0 };

  function isValidVisitorId(val: unknown): val is string {
    return typeof val === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(val);
  }

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'megamanager-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/metrics/traffic', (_req, res) => {
    res.json({
      totalVisitors: cachedBaselineTotals.totalVisitors + pendingVisitorIds.size,
      totalViews: cachedBaselineTotals.totalViews + pendingViewCount,
    });
  });

  app.post('/api/metrics/visit', (req, res) => {
    const rawVisitorId = req.body?.visitorId;
    const visitorId = isValidVisitorId(rawVisitorId)
      ? rawVisitorId
      : `anon_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    pendingViewCount += 1;
    if (!seenVisitorIds.has(visitorId)) {
      if (seenVisitorIds.size >= 50000) {
        seenVisitorIds.clear();
      }
      seenVisitorIds.add(visitorId);
      pendingVisitorIds.add(visitorId);
    }

    res.json({
      totalVisitors: cachedBaselineTotals.totalVisitors + pendingVisitorIds.size,
      totalViews: cachedBaselineTotals.totalViews + pendingViewCount,
    });
  });

  app.post('/api/metrics/claim-pending', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const rawVisitorId = req.body?.visitorId;
    const includeCurrentView = Boolean(req.body?.includeCurrentView);
    const isNewBrowserVisitor = Boolean(req.body?.isNewBrowserVisitor);

    let visitorDelta = 0;
    const drainedIds: string[] = [];
    for (const id of pendingVisitorIds) {
      if (drainedIds.length >= 10) break;
      drainedIds.push(id);
    }
    for (const id of drainedIds) {
      pendingVisitorIds.delete(id);
      visitorDelta += 1;
    }

    const drainedViews = Math.min(25, pendingViewCount);
    pendingViewCount = Math.max(0, pendingViewCount - drainedViews);
    let viewDelta = drainedViews;

    if (includeCurrentView) {
      viewDelta = Math.min(25, viewDelta + 1);
    }
    if (isNewBrowserVisitor && isValidVisitorId(rawVisitorId)) {
      if (!seenVisitorIds.has(rawVisitorId)) {
        seenVisitorIds.add(rawVisitorId);
        visitorDelta = Math.min(10, visitorDelta + 1);
      } else if (visitorDelta === 0 && !pendingVisitorIds.has(rawVisitorId)) {
        visitorDelta = Math.min(10, visitorDelta + 1);
      }
    }

    res.json({
      visitorDelta,
      viewDelta,
      remainingPendingVisitors: pendingVisitorIds.size,
      remainingPendingViews: pendingViewCount,
    });
  });

  app.post('/api/metrics/baseline', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const totalVisitors = Number(req.body?.totalVisitors);
    const totalViews = Number(req.body?.totalViews);
    if (
      Number.isFinite(totalVisitors) &&
      totalVisitors >= 0 &&
      Number.isFinite(totalViews) &&
      totalViews >= 0
    ) {
      cachedBaselineTotals = {
        totalVisitors: Math.round(totalVisitors),
        totalViews: Math.round(totalViews),
      };
    }
    res.json({
      totalVisitors: cachedBaselineTotals.totalVisitors + pendingVisitorIds.size,
      totalViews: cachedBaselineTotals.totalViews + pendingViewCount,
    });
  });

  app.get('/api/system/info', requireAuth, (req: AuthRequest, res) => {
    const mapsKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    res.json({
      service: 'megamanager-api',
      runtime: 'node-express',
      firebase: {
        projectId: firebaseConfig.projectId,
        firestoreDatabaseId: FIRESTORE_DATABASE_ID,
        authDomain: firebaseConfig.authDomain,
        consoleDataUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${FIRESTORE_DATABASE_ID}/data`,
      },
      caller: {
        uid: req.user?.uid || null,
        email: req.user?.email || null,
        emailVerified: Boolean(req.user?.email_verified),
        role: isAuthorizedAdminEmail(req.user?.email) ? 'super_admin' : 'subscriber',
        isAdmin: isAuthorizedAdminEmail(req.user?.email),
      },
      optionalEnvFlags: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        mapsConfigured: Boolean(mapsKey),
        integrationsTabEnabled: isIntegrationsTabEnabled(),
      },
      integrationsTabEnabled: isIntegrationsTabEnabled(),
      integrations: getIntegrationsOverview(),
      endpoints: [
        'GET /api/health',
        'GET /api/system/info',
        'GET /api/accounts/samples',
        'POST /api/accounts/validate-csv',
        'GET /api/integrations',
        'GET /api/integrations/status',
        'POST /api/integrations/:category/toggle',
        'POST /api/integrations/:category/check',
        'POST /api/tokens/generate',
        'POST /api/tokens/verify',
        'POST /api/automation/evaluate',
        'GET /api/verifications/providers',
        'POST /api/verifications/phone/validate',
        'POST /api/verifications/phone/request-otp',
        'POST /api/verifications/phone/confirm-otp',
        'POST /api/verifications/agesmart/session',
        'POST /api/verifications/sync',
        'POST /api/verifications/demo/simulate',
        'GET /api/gmail/messages',
        'POST /api/gmail/messages',
        'POST /api/gmail/send',
        'POST /api/ai/ad-assistant',
      ],
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/accounts/samples', requireAuth, (_req: AuthRequest, res) => {
    res.json({
      count: SAMPLE_ACCOUNT_RECORDS.length,
      collection: 'advertiser_accounts',
      firestoreDatabaseId: FIRESTORE_DATABASE_ID,
      samples: SAMPLE_ACCOUNT_RECORDS,
    });
  });

  app.get('/api/integrations/status', requireAuth, (_req: AuthRequest, res) => {
    const mapsKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    res.json({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      mapsConfigured: Boolean(mapsKey),
      mapsBrowserKey: mapsKey,
      gmailOAuthSupported: true,
      integrationsTabEnabled: isIntegrationsTabEnabled(),
    });
  });

  app.get('/api/integrations', requireAuth, (_req: AuthRequest, res) => {
    res.json({
      integrationsTabEnabled: isIntegrationsTabEnabled(),
      integrations: getIntegrationsOverview(),
      checkedAt: new Date().toISOString(),
      optionalNotice:
        'All third-party verification credentials are optional during development. Unconfigured integrations safely remain NOT CONFIGURED.',
    });
  });

  app.post('/api/integrations/:category/toggle', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const rawCategory = String(req.params.category || '').toUpperCase();
    if (!isValidIntegrationCategory(rawCategory)) {
      res.status(400).json({ error: 'Unknown integration category.' });
      return;
    }
    const enabled = Boolean(req.body?.enabled);
    const updated = setIntegrationEnabled(rawCategory, enabled);
    res.json({
      integration: updated,
      updatedBy: req.user?.email || 'authenticated-user',
      updatedAt: new Date().toISOString(),
    });
  });

  app.post('/api/integrations/:category/check', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const rawCategory = String(req.params.category || '').toUpperCase();
    if (!isValidIntegrationCategory(rawCategory)) {
      res.status(400).json({ error: 'Unknown integration category.' });
      return;
    }
    const updated = await checkIntegrationConnection(rawCategory);
    res.json({
      integration: updated,
      checkedBy: req.user?.email || 'authenticated-user',
    });
  });

  app.post('/api/tokens/generate', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const ttlDays = typeof req.body?.ttlDays === 'number' ? req.body.ttlDays : 90;
    const generated = generateInternalToken(ttlDays);
    res.json(generated);
  });

  app.post('/api/tokens/verify', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const { candidate, expectedHash } = req.body ?? {};
    if (typeof candidate !== 'string' || typeof expectedHash !== 'string') {
      res.status(400).json({ error: 'candidate and expectedHash strings are required.' });
      return;
    }
    res.json({ valid: verifyInternalToken(candidate, expectedHash) });
  });

  app.post('/api/accounts/validate-csv', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const csvText = req.body?.csvText;
    const MAX_CSV_BYTES = 20 * 1024 * 1024;
    if (typeof csvText !== 'string' || Buffer.byteLength(csvText, 'utf-8') > MAX_CSV_BYTES) {
      res.status(400).json({ error: 'Invalid CSV payload (must be text under 20 MB).' });
      return;
    }
    const fillMissingDefaults =
      typeof req.body?.fillMissingDefaults === 'boolean' ? req.body.fillMissingDefaults : true;
    const defaultEnvironment =
      req.body?.defaultEnvironment === 'demo_sandbox'
        ? 'demo_sandbox'
        : req.body?.defaultEnvironment === 'production'
        ? 'production'
        : undefined;
    const emailColumnIndex =
      typeof req.body?.emailColumnIndex === 'number' &&
      Number.isInteger(req.body.emailColumnIndex) &&
      req.body.emailColumnIndex >= 0 &&
      req.body.emailColumnIndex < 500
        ? req.body.emailColumnIndex
        : undefined;
    const allowGeneratedEmail = Boolean(req.body?.allowGeneratedEmail);
    const parsed = parseAccountsCsv(csvText, {
      fillMissingDefaults,
      ...(defaultEnvironment ? { defaultEnvironment } : {}),
      ...(emailColumnIndex !== undefined ? { emailColumnIndex } : {}),
      allowGeneratedEmail,
    });
    res.json(parsed);
  });

  app.post('/api/automation/evaluate', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const { taskType, requiresManualApproval, isApproved, retryCount, maxRetries, simulateTechnicalError } =
      req.body ?? {};
    if (typeof taskType !== 'string') {
      res.status(400).json({ error: 'taskType is required.' });
      return;
    }
    const result = evaluateTaskCompliance({
      taskType: taskType as Parameters<typeof evaluateTaskCompliance>[0]['taskType'],
      requiresManualApproval: Boolean(requiresManualApproval),
      isApproved: Boolean(isApproved),
      retryCount: Number(retryCount || 0),
      maxRetries: Number(maxRetries || 3),
      simulateTechnicalError: Boolean(simulateTechnicalError),
    });
    res.json(result);
  });

  app.get('/api/verifications/providers', requireAuth, (_req: AuthRequest, res) => {
    res.json({
      providers: getVerificationProvidersStatus(),
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/verifications/phone/validate', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const result = validatePhoneNumber(phone);
    res.json({
      valid: result.valid,
      masked: result.masked,
      error: result.error || null,
    });
  });

  app.post('/api/verifications/phone/request-otp', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const phoneRaw = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const accountCode = typeof req.body?.accountCode === 'string' ? req.body.accountCode.slice(0, 40) : 'UNKNOWN';
    try {
      const result = await requestSmsOtp({ phoneRaw, accountCode });
      res.status(result.httpStatus).json(result);
    } catch (err) {
      res.status(502).json({
        configured: true,
        status: 'FAILED',
        message: err instanceof Error ? err.message : 'Unable to reach SMS verification provider.',
      });
    }
  });

  app.post('/api/verifications/phone/confirm-otp', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const phoneRaw = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    try {
      const result = await confirmSmsOtp({ phoneRaw, code });
      res.status(result.httpStatus).json(result);
    } catch (err) {
      res.status(502).json({
        configured: true,
        status: 'FAILED',
        message: err instanceof Error ? err.message : 'Unable to verify OTP with provider.',
      });
    }
  });

  app.post('/api/verifications/agesmart/session', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const accountCode = typeof req.body?.accountCode === 'string' ? req.body.accountCode.slice(0, 40) : '';
    const returnUrl = typeof req.body?.returnUrl === 'string' ? req.body.returnUrl : undefined;
    if (!accountCode) {
      res.status(400).json({ error: 'accountCode is required.' });
      return;
    }
    try {
      const result = await createAgeSmartSession({ accountCode, returnUrl });
      res.status(result.httpStatus).json(result);
    } catch (err) {
      res.status(502).json({
        configured: true,
        status: 'FAILED',
        officialPortalUrl: 'https://agesmart.eu',
        message: err instanceof Error ? err.message : 'Unable to reach AgeSmart.eu API.',
      });
    }
  });

  app.post('/api/verifications/sync', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const verificationType = req.body?.verificationType;
    const providerRefId = typeof req.body?.providerRefId === 'string' ? req.body.providerRefId : undefined;
    if (!['PHONE', 'AGE_18', 'AGESMART_EU', 'IDENTITY', 'KYC'].includes(verificationType)) {
      res.status(400).json({ error: 'Valid verificationType is required.' });
      return;
    }
    try {
      const result = await syncVerificationWithProvider({ verificationType, providerRefId });
      res.status(result.httpStatus).json(result);
    } catch (err) {
      res.status(502).json({
        configured: true,
        status: 'FAILED',
        checkedAt: new Date().toISOString(),
        message: err instanceof Error ? err.message : 'Provider status sync failed.',
      });
    }
  });

  app.post('/api/verifications/demo/simulate', requireAuth, requireAdmin, (req: AuthRequest, res) => {
    const environment = req.body?.environment;
    const verificationType = req.body?.verificationType;
    const accountCode = typeof req.body?.accountCode === 'string' ? req.body.accountCode.slice(0, 40) : 'DEMO-ACCOUNT';
    const phoneRaw = typeof req.body?.phone === 'string' ? req.body.phone : undefined;
    const outcome = req.body?.outcome;

    if (!['PHONE', 'AGE_18', 'AGESMART_EU', 'IDENTITY', 'KYC'].includes(verificationType)) {
      res.status(400).json({ error: 'Valid verificationType is required.' });
      return;
    }

    const result = runDemoVerificationSimulation({
      environment: environment === 'demo_sandbox' ? 'demo_sandbox' : 'production',
      verificationType,
      accountCode,
      phoneRaw,
      outcome: ['COMPLETED', 'APPROVED', 'PENDING', 'FAILED', 'EXPIRED'].includes(outcome) ? outcome : undefined,
    });
    res.status(result.httpStatus).json(result);
  });

  app.post('/api/verifications/agesmart/webhook', (req, res) => {
    if (!isIntegrationEnabled('AGE_VERIFICATION')) {
      res.status(200).json({
        received: false,
        configured: Boolean(process.env.AGESMART_WEBHOOK_SECRET),
        status: 'DISABLED',
        message: 'AgeSmart.eu integration is disabled by administrator.',
      });
      return;
    }

    const webhookSecret = process.env.AGESMART_WEBHOOK_SECRET || '';
    if (!webhookSecret) {
      res.status(200).json({
        received: false,
        configured: false,
        status: 'NOT_CONFIGURED',
        message: 'AGESMART_WEBHOOK_SECRET is not configured on the server; webhook processing skipped.',
      });
      return;
    }

    const sig = req.header('x-agesmart-signature') || '';
    const rawBody = JSON.stringify(req.body ?? {});
    if (!verifyAgeSmartWebhookSignature(rawBody, sig, webhookSecret)) {
      res.status(401).json({ error: 'Invalid AgeSmart.eu webhook signature.' });
      return;
    }

    const mappedStatus = mapProviderStatusToRecordStatus(String(req.body?.status || 'PENDING'));
    res.json({
      received: true,
      sessionId: String(req.body?.sessionId || ''),
      status: mappedStatus,
      processedAt: new Date().toISOString(),
    });
  });

  app.post('/api/ai/ad-assistant', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const { category, city, stateCode, tone, existingTitle, existingDescription } = req.body ?? {};
    const safeCategory = typeof category === 'string' ? category : 'WOMEN SEEK MEN';
    const safeCity = typeof city === 'string' ? city.slice(0, 80) : 'New York City';
    const safeState = typeof stateCode === 'string' ? stateCode.slice(0, 2).toUpperCase() : 'NY';
    const safeTone = typeof tone === 'string' ? tone.slice(0, 60) : 'professional, discreet, and clear';

    const localCheck = checkComplianceRules(
      typeof existingTitle === 'string' ? existingTitle : 'Draft Title',
      typeof existingDescription === 'string' ? existingDescription : 'Draft description content'
    );
    if (!localCheck.compliant) {
      res.status(400).json({ error: localCheck.issues.join(' ') });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const prompt = [
        `Draft or refine a tasteful, strictly compliant adult directory advertisement for category "${safeCategory}" targeting ${safeCity}, ${safeState}.`,
        `Tone: ${safeTone}.`,
        existingTitle ? `Current draft title: ${String(existingTitle).slice(0, 140)}` : '',
        existingDescription ? `Current draft description: ${String(existingDescription).slice(0, 1000)}` : '',
        'Rules: Keep copy respectful, clearly for consenting adults only, and include no prohibited claims, no verification bypasses, and no explicit slurs.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a compliance-focused ad copy assistant for verified adult advertisers. Always produce concise, tasteful copy and a compliance check note.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedTitle: { type: Type.STRING, description: 'Advertisement title under 100 characters.' },
              suggestedDescription: { type: Type.STRING, description: 'Advertisement description under 600 characters.' },
              complianceNotes: { type: Type.STRING, description: 'Brief compliance check summary.' },
            },
            required: ['suggestedTitle', 'suggestedDescription', 'complianceNotes'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      console.error('Gemini ad-assistant error:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to generate advertisement draft via Gemini.',
      });
    }
  });

  async function handleGmailMessages(req: AuthRequest, res: express.Response) {
    const bodyToken =
      req.body && typeof req.body === 'object' && typeof req.body.googleAccessToken === 'string'
        ? req.body.googleAccessToken
        : '';
    const googleAccessToken = req.header('x-google-access-token') || bodyToken;
    if (!googleAccessToken) {
      res.status(400).json({
        error: 'Missing Google OAuth access token. Connect Gmail using Sign in with Google first.',
      });
      return;
    }

    const bodyQuery = req.body && typeof req.body === 'object' && typeof req.body.q === 'string' ? req.body.q.trim() : '';
    const rawQuery = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : bodyQuery;
    const q = rawQuery || 'in:inbox';
    try {
      const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
      listUrl.searchParams.set('maxResults', '12');
      listUrl.searchParams.set('q', q);

      const listRes = await fetch(listUrl.toString(), {
        headers: { Authorization: `Bearer ${googleAccessToken}` },
      });

      if (!listRes.ok) {
        const errBody = await listRes.text();
        res.status(listRes.status).json({ error: `Gmail API error (${listRes.status}): ${errBody.slice(0, 300)}` });
        return;
      }

      const listJson = (await listRes.json()) as { messages?: { id: string; threadId: string }[] };
      const messages = listJson.messages || [];

      const details = await Promise.all(
        messages.slice(0, 10).map(async (m) => {
          const msgRes = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
            { headers: { Authorization: `Bearer ${googleAccessToken}` } }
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
          const isConfirmationCandidate =
            combined.includes('confirm') ||
            combined.includes('verify') ||
            combined.includes('megapersonals') ||
            combined.includes('registration');

          return {
            id: msgData.id,
            threadId: msgData.threadId,
            subject,
            from,
            date,
            snippet,
            isConfirmationCandidate,
          };
        })
      );

      res.json({ messages: details.filter(Boolean) });
    } catch (err) {
      console.error('Gmail list proxy failed:', err);
      res.status(502).json({ error: 'Failed to contact Gmail API.' });
    }
  }

  app.get('/api/gmail/messages', requireAuth, requireAdmin, handleGmailMessages);
  app.post('/api/gmail/messages', requireAuth, requireAdmin, handleGmailMessages);

  app.post('/api/gmail/send', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const bodyToken =
      req.body && typeof req.body === 'object' && typeof req.body.googleAccessToken === 'string'
        ? req.body.googleAccessToken
        : '';
    const googleAccessToken = req.header('x-google-access-token') || bodyToken;
    if (!googleAccessToken) {
      res.status(400).json({ error: 'Missing Google OAuth access token. Reconnect Gmail first.' });
      return;
    }

    const { to, subject, body } = req.body ?? {};
    if (
      typeof to !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim()) ||
      typeof subject !== 'string' ||
      typeof body !== 'string'
    ) {
      res.status(400).json({ error: 'Valid recipient email, subject, and body are required.' });
      return;
    }

    const cleanTo = to.trim().replace(/[\r\n]/g, '');
    const cleanSubject = subject.trim().replace(/[\r\n]/g, '').slice(0, 160);
    const cleanBody = body.trim().slice(0, 4000);

    const mimeMessage = [
      `To: ${cleanTo}`,
      `Subject: ${cleanSubject}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      cleanBody,
    ].join('\r\n');

    try {
      const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${googleAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw: encodeBase64Url(mimeMessage) }),
      });

      if (!sendRes.ok) {
        const errText = await sendRes.text();
        res.status(sendRes.status).json({ error: `Gmail send failed (${sendRes.status}): ${errText.slice(0, 300)}` });
        return;
      }

      const data = await sendRes.json();
      res.json({ sent: true, id: data.id });
    } catch (err) {
      console.error('Gmail send proxy failed:', err);
      res.status(502).json({ error: 'Failed to send email via Gmail API.' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const overview = getIntegrationsOverview();
    const summary = overview.map((i) => `${i.category}:${i.connectionStatus}`).join(', ');
    console.log(`MegaManager server running on http://0.0.0.0:${PORT} [Optional Integrations -> ${summary}]`);
  });
}

startServer();
