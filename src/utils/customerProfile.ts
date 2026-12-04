import { getAdminDb } from '@/lib/firebase-admin';

/** Who the beta customer is. Captured before they can buy more credits. */
import { PROFESSIONS, USES, WILLINGNESS } from './customerOptions';
export { PROFESSIONS, USES, WILLINGNESS };

export type Profile = {
  email: string;
  mobile: string; // 10-digit Indian mobile, no +91
  profession: (typeof PROFESSIONS)[number];
  usage: (typeof USES)[number];
  willingToPay: (typeof WILLINGNESS)[number];
  updatedAt?: string;
};

/** Checks and tidies a profile sent by the browser. Returns an error text or the clean profile. */
export function cleanProfile(input: any): { error: string } | { profile: Profile } {
  const email = String(input?.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return { error: 'Please enter a valid email address.' };
  const mobile = String(input?.mobile ?? '').replace(/[\s()-]/g, '').replace(/^\+?91/, '');
  if (!/^[6-9]\d{9}$/.test(mobile)) return { error: 'Please enter a valid 10-digit Indian mobile number.' };
  const profession = String(input?.profession ?? '');
  if (!(PROFESSIONS as readonly string[]).includes(profession)) return { error: 'Please choose your profession.' };
  const usage = String(input?.usage ?? '');
  if (!(USES as readonly string[]).includes(usage)) return { error: 'Please choose how you will use neevv.' };
  const willingToPay = String(input?.willingToPay ?? '');
  if (!(WILLINGNESS as readonly string[]).includes(willingToPay)) return { error: 'Please choose how much you are willing to pay.' };
  return { profile: { email, mobile, profession: profession as Profile['profession'], usage: usage as Profile['usage'], willingToPay: willingToPay as Profile['willingToPay'] } };
}

export async function getProfile(userId: string): Promise<Profile | null> {
  const snap = await getAdminDb().collection('customers').doc(userId).get();
  return snap.exists ? (snap.data() as Profile) : null;
}
