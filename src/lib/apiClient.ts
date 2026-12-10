import { auth, getCachedGoogleAccessToken } from './firebase.ts';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export class BackendUnavailableError extends Error {
  readonly status?: number;
  readonly isHtmlResponse: boolean;
  readonly isUnavailable = true;

  constructor(message: string, options?: { status?: number; isHtmlResponse?: boolean }) {
    super(message);
    this.name = 'BackendUnavailableError';
    this.status = options?.status;
    this.isHtmlResponse = Boolean(options?.isHtmlResponse);
  }
}

export function isApiBackendConfigured(): boolean {
  if (API_BASE_URL) return true;
  const hostname = typeof window === 'undefined' ? '' : window.location.hostname;
  return !hostname.endsWith('.github.io');
}

function resolveApiUrl(url: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(url)) return url;
  return new URL(url, `${API_BASE_URL}/`).toString();
}

function unavailableBackendError(httpStatus?: number): string {
  const hostname = typeof window === 'undefined' ? '' : window.location.hostname;
  if (hostname.endsWith('.github.io')) {
    return 'The Express API is not configured for this GitHub Pages site. Deploy the backend and set the VITE_API_BASE_URL repository variable.';
  }
  if (httpStatus) {
    return `The Express API endpoint returned an HTML page instead of JSON (HTTP ${httpStatus}).`;
  }
  return 'The Express API backend is currently unreachable from this host.';
}

export function isBackendUnavailableError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof BackendUnavailableError) return true;
  if (typeof err === 'object' && 'isUnavailable' in err && (err as { isUnavailable?: unknown }).isUnavailable === true) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('The API returned an HTML page instead of JSON') ||
    msg.includes('The Express API is not configured for this GitHub Pages site') ||
    msg.includes('The Express API endpoint returned an HTML page') ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('Load failed')
  );
}

async function fetchWithAuth(
  url: string,
  options: RequestInit & { includeGoogleAccessToken?: boolean; googleAccessToken?: string | null }
): Promise<Response> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in first.');
  }
  if (!isApiBackendConfigured()) {
    throw new BackendUnavailableError(unavailableBackendError());
  }

  const idToken = await user.getIdToken();
  const { includeGoogleAccessToken, googleAccessToken: explicitGoogleToken, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});
  headers.set('Authorization', `Bearer ${idToken}`);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (fetchOptions.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (includeGoogleAccessToken) {
    const googleToken = explicitGoogleToken || getCachedGoogleAccessToken();
    if (googleToken) {
      headers.set('x-google-access-token', googleToken);
    }
  }

  try {
    return await fetch(resolveApiUrl(url), {
      ...fetchOptions,
      headers,
    });
  } catch (err) {
    throw new BackendUnavailableError(
      err instanceof Error ? err.message : 'Network error reaching the Express API.'
    );
  }
}

async function readApiResponse(response: Response): Promise<{
  data: unknown;
  htmlResponse: boolean;
}> {
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();
  if (/\bjson\b/i.test(contentType)) {
    if (!text.trim()) return { data: null, htmlResponse: false };
    try {
      return { data: JSON.parse(text), htmlResponse: false };
    } catch {
      return {
        data: { error: `The API returned invalid JSON (HTTP ${response.status}).` },
        htmlResponse: false,
      };
    }
  }

  if (/\bhtml\b/i.test(contentType) || /^\s*<!doctype\s+html|^\s*<html\b/i.test(text)) {
    return {
      data: {
        error: unavailableBackendError(response.status),
        message: unavailableBackendError(response.status),
        htmlResponse: true,
      },
      htmlResponse: true,
    };
  }

  return {
    data: text ? { error: text, message: text } : null,
    htmlResponse: false,
  };
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit & { includeGoogleAccessToken?: boolean; googleAccessToken?: string | null } = {}
): Promise<T> {
  const response = await fetchWithAuth(url, options);
  const { data, htmlResponse } = await readApiResponse(response);

  if (htmlResponse) {
    const error = data && typeof data === 'object' && 'error' in data ? data.error : undefined;
    throw new BackendUnavailableError(
      typeof error === 'string' ? error : unavailableBackendError(response.status),
      { status: response.status, isHtmlResponse: true }
    );
  }

  if (!response.ok) {
    const error = data && typeof data === 'object' && 'error' in data ? data.error : undefined;
    const message = typeof error === 'string' ? error : `Request failed with status ${response.status}`;
    if (response.status === 404 || response.status === 405 || response.status === 502 || response.status === 503 || response.status === 504) {
      throw new BackendUnavailableError(message, { status: response.status, isHtmlResponse: false });
    }
    throw new Error(message);
  }

  return data as T;
}

export async function apiFetchRaw<T = unknown>(
  url: string,
  options: RequestInit & { includeGoogleAccessToken?: boolean; googleAccessToken?: string | null } = {}
): Promise<{ httpStatus: number; ok: boolean; isUnavailable?: boolean; data: T }> {
  try {
    const response = await fetchWithAuth(url, options);
    const { data, htmlResponse } = await readApiResponse(response);

    return {
      httpStatus: response.status,
      ok: response.ok && !htmlResponse,
      isUnavailable: htmlResponse || response.status === 502 || response.status === 503 || response.status === 504,
      data: data as T,
    };
  } catch (err) {
    if (isBackendUnavailableError(err)) {
      return {
        httpStatus: err instanceof BackendUnavailableError && err.status ? err.status : 0,
        ok: false,
        isUnavailable: true,
        data: { error: err instanceof Error ? err.message : unavailableBackendError() } as T,
      };
    }
    throw err;
  }
}
