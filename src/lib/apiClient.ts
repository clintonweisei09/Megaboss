import { auth, getCachedGoogleAccessToken } from './firebase.ts';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function isApiBackendConfigured(): boolean {
  if (API_BASE_URL) return true;
  const hostname = typeof window === 'undefined' ? '' : window.location.hostname;
  return !hostname.endsWith('.github.io');
}

function resolveApiUrl(url: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(url)) return url;
  return new URL(url, `${API_BASE_URL}/`).toString();
}

function unavailableBackendError(): string {
  return 'The Express API is not configured for this GitHub Pages site. Deploy the backend and set the VITE_API_BASE_URL repository variable.';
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
    throw new Error(unavailableBackendError());
  }

  const idToken = await user.getIdToken();
  const { includeGoogleAccessToken, googleAccessToken: explicitGoogleToken, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});
  headers.set('Authorization', `Bearer ${idToken}`);
  if (fetchOptions.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (includeGoogleAccessToken) {
    const googleToken = explicitGoogleToken || getCachedGoogleAccessToken();
    if (googleToken) {
      headers.set('x-google-access-token', googleToken);
    }
  }

  return fetch(resolveApiUrl(url), {
    ...fetchOptions,
    headers,
  });
}

async function readApiResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();
  if (/\bjson\b/i.test(contentType)) {
    if (!text.trim()) return null;
    try {
      return JSON.parse(text);
    } catch {
      return { error: `The API returned invalid JSON (HTTP ${response.status}).` };
    }
  }

  if (/\bhtml\b/i.test(contentType) || /^\s*<!doctype\s+html|^\s*<html\b/i.test(text)) {
    return {
      error: `The API returned an HTML page instead of JSON (HTTP ${response.status}). ${unavailableBackendError()}`,
      message: `The API returned an HTML page instead of JSON (HTTP ${response.status}). ${unavailableBackendError()}`,
      htmlResponse: true,
    };
  }

  return text ? { error: text, message: text } : null;
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit & { includeGoogleAccessToken?: boolean; googleAccessToken?: string | null } = {}
): Promise<T> {
  const response = await fetchWithAuth(url, options);
  const data = await readApiResponse(response);

  if (!response.ok) {
    const error = data && typeof data === 'object' && 'error' in data ? data.error : undefined;
    throw new Error(typeof error === 'string' ? error : `Request failed with status ${response.status}`);
  }
  if (data && typeof data === 'object' && 'htmlResponse' in data) {
    const error = 'error' in data ? data.error : undefined;
    throw new Error(typeof error === 'string' ? error : `The API returned an HTML page (HTTP ${response.status}).`);
  }

  return data as T;
}

export async function apiFetchRaw<T = unknown>(
  url: string,
  options: RequestInit & { includeGoogleAccessToken?: boolean; googleAccessToken?: string | null } = {}
): Promise<{ httpStatus: number; ok: boolean; data: T }> {
  const response = await fetchWithAuth(url, options);
  const data = (await readApiResponse(response)) as T;
  const htmlResponse = Boolean(data && typeof data === 'object' && 'htmlResponse' in data);

  return {
    httpStatus: response.status,
    ok: response.ok && !htmlResponse,
    data,
  };
}
