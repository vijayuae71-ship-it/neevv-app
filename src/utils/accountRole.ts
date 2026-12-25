/**
 * The sign-up role question. Each answer belongs to one section:
 * professional (the architect site) or personal (the homeowner site).
 */
export const ACCOUNT_ROLES = [
  { id: 'Architect', label: 'Architect', section: 'professional' },
  { id: 'Interior designer', label: 'Interior designer', section: 'professional' },
  { id: 'Homeowner', label: 'Homeowner', section: 'personal' },
  { id: 'Builder / contractor', label: 'Builder / contractor', section: 'personal' },
] as const;

export type AccountRole = (typeof ACCOUNT_ROLES)[number]['id'];
export type AccountSection = 'professional' | 'personal';

export function isAccountRole(value: unknown): value is AccountRole {
  return ACCOUNT_ROLES.some(r => r.id === value);
}

export function sectionFor(role: AccountRole): AccountSection {
  return ACCOUNT_ROLES.find(r => r.id === role)!.section;
}
