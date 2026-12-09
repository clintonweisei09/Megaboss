/**
 * Single-administrator access control helpers.
 * Only the verified `AUTHORIZED_ADMIN_EMAIL` account may upload, create, edit,
 * delete, or modify data anywhere in the application. All other verified Google
 * accounts are read-only Subscribers.
 */
export const AUTHORIZED_ADMIN_EMAIL = 'adminmegaproads@gmail.com';

export const ADMIN_ONLY_ERROR_MESSAGE =
  'Read-only Subscriber access. Only adminmegaproads@gmail.com can upload, edit, delete, or make changes.';

export const ADMIN_RULES_PUBLISH_MESSAGE =
  'Firebase rejected this change because the live Firestore security rules on project admo-b8fbb still need to be updated. Click "Copy Rules", paste into Firebase Console → Firestore → Rules, click Publish, then retry.';

export function isFirestorePermissionError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
    if (code === 'permission-denied' || code === 'firestore/permission-denied') {
      return true;
    }
  }
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
    return true;
  }
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    return Boolean(
      parsed.error &&
        (parsed.error.includes('Missing or insufficient permissions') ||
          parsed.error.toLowerCase().includes('permission-denied'))
    );
  } catch {
    return false;
  }
}

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === AUTHORIZED_ADMIN_EMAIL;
}

export function normalizeUserRole(email?: string | null): 'super_admin' | 'subscriber' {
  return isAuthorizedAdminEmail(email) ? 'super_admin' : 'subscriber';
}

export function formatUserRoleLabel(role?: string | null, email?: string | null): string {
  if (email !== undefined) {
    return isAuthorizedAdminEmail(email) ? 'Super Admin' : 'Subscriber';
  }
  if (role === 'super_admin') {
    return 'Super Admin';
  }
  return 'Subscriber';
}

export function formatFriendlyAppError(
  err: unknown,
  isAdmin: boolean,
  fallback = 'An unexpected error occurred.'
): string {
  if (isFirestorePermissionError(err)) {
    return isAdmin ? ADMIN_RULES_PUBLISH_MESSAGE : ADMIN_ONLY_ERROR_MESSAGE;
  }
  const raw =
    typeof err === 'string'
      ? err
      : err instanceof Error
      ? err.message
      : fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        if (
          parsed.error.includes('Missing or insufficient permissions') ||
          parsed.error.toLowerCase().includes('permission-denied')
        ) {
          return isAdmin ? ADMIN_RULES_PUBLISH_MESSAGE : ADMIN_ONLY_ERROR_MESSAGE;
        }
        return parsed.error.trim();
      }
    } catch {
      // Fall through to raw message
    }
  }
  return raw;
}

