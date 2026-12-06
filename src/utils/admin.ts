import type { AuthenticatedRequest } from '@/lib/auth-middleware';

/**
 * The owners of the app. Set ADMIN_EMAILS on the service (comma separated Google account emails).
 * Only a real sign-in counts: an anonymous visitor is never an admin.
 */
export function isAdmin(auth: AuthenticatedRequest): boolean {
  const list = (process.env.ADMIN_EMAILS ?? '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
  return !!auth.signedIn && !!auth.email && list.includes(auth.email.toLowerCase());
}
