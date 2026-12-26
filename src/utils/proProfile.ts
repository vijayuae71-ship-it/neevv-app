import { getAdminDb } from '@/lib/firebase-admin';

/** A professional's business details. They brand the pages a client sees (the share link), nothing else. */
export const PRO_ROLES = ['Interior designer', 'Architect', 'Contractor', 'Builder or developer', 'Other'] as const;
export const PRO_COLOURS = ['#3f6a4c', '#1f4e79', '#8a3b2a', '#5b3a82', '#b36b00', '#222222'] as const;

export type ProProfile = {
  businessName: string;
  personName?: string; // the professional's own name, shown with a note to the client
  role: (typeof PRO_ROLES)[number];
  city: string;
  tagline: string;
  phone: string;    // 10-digit Indian mobile
  email: string;
  logo: string;     // small data: image, or ''
  colour: (typeof PRO_COLOURS)[number];
  updatedAt?: string;
};

const LOGO_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function cleanPro(input: any): { error: string } | { pro: ProProfile } {
  const businessName = clean(input?.businessName, 60);
  if (businessName.length < 2) return { error: 'Please enter your business name.' };
  const role = clean(input?.role, 40);
  if (!(PRO_ROLES as readonly string[]).includes(role)) return { error: 'Please choose what you do.' };
  const phone = String(input?.phone ?? '').replace(/[\s()-]/g, '').replace(/^\+?91/, '');
  if (!/^[6-9]\d{9}$/.test(phone)) return { error: 'Please enter a valid 10-digit mobile number.' };
  const email = clean(input?.email, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: 'Please enter a valid email address, or leave it empty.' };
  const logo = String(input?.logo ?? '');
  if (logo && (!LOGO_RE.test(logo) || logo.length > 160_000)) return { error: 'The logo is too large. Please use a small PNG or JPG.' };
  const colour = (PRO_COLOURS as readonly string[]).includes(String(input?.colour)) ? String(input.colour) : PRO_COLOURS[0];
  return { pro: { businessName, personName: clean(input?.personName, 60), role: role as ProProfile['role'], city: clean(input?.city, 40), tagline: clean(input?.tagline, 90), phone, email, logo, colour: colour as ProProfile['colour'] } };
}

export async function getPro(userId: string): Promise<ProProfile | null> {
  const snap = await getAdminDb().collection('proProfiles').doc(userId).get();
  return snap.exists ? (snap.data() as ProProfile) : null;
}

export async function savePro(userId: string, pro: ProProfile): Promise<void> {
  await getAdminDb().collection('proProfiles').doc(userId).set({ ...pro, userId, updatedAt: new Date().toISOString() });
}
