import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { cleanProfile, getProfile, PROFESSIONS, USES, WILLINGNESS } from '@/utils/customerProfile';
import { ensureWallet, grantBetaTopup, PACKS } from '@/utils/credits';

export const dynamic = 'force-dynamic';

/** GET: the signed-in customer's profile and credit balance. */
export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  try {
    const [profile, wallet] = await Promise.all([getProfile(auth.userId), ensureWallet(auth.userId, !!auth.signedIn)]);
    const packs = Object.entries(PACKS).map(([id, p]) => ({ id, label: p.label, credits: p.credits, rupees: p.paise / 100 }));
    return NextResponse.json({ success: true, profile, balance: wallet.balance, signedIn: !!auth.signedIn, packs, options: { PROFESSIONS, USES, WILLINGNESS } });
  } catch (e: any) {
    console.error('Profile load failed:', e?.message);
    return NextResponse.json({ error: 'Could not load your profile.' }, { status: 500 });
  }
}

/** POST: saves the lead details. Required before more credits can be bought. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  try {
    if (!auth.signedIn) return NextResponse.json({ error: 'Please sign in with Google to continue.', code: 'signin_required' }, { status: 403 });
    const result = cleanProfile(await request.json());
    if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
    const now = new Date().toISOString();
    await getAdminDb().collection('customers').doc(auth.userId).set({ ...result.profile, userId: auth.userId, updatedAt: now }, { merge: true });
    const topup = await grantBetaTopup(auth.userId, true);
    return NextResponse.json({ success: true, added: topup.added, balance: topup.balance });
  } catch (e: any) {
    console.error('Profile save failed:', e?.message);
    return NextResponse.json({ error: 'Could not save your details. Please try again.' }, { status: 500 });
  }
}
