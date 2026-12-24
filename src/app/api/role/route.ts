import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { ACCOUNT_ROLES, isAccountRole, sectionFor } from '@/utils/accountRole';

export const dynamic = 'force-dynamic';

/** GET: the signed-in person's role and section (both null until they answer). */
export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!auth.signedIn) return NextResponse.json({ success: true, signedIn: false, role: null, section: null, options: ACCOUNT_ROLES });
  try {
    const snap = await getAdminDb().collection('customers').doc(auth.userId).get();
    const data = snap.exists ? snap.data() : undefined;
    return NextResponse.json({ success: true, signedIn: true, role: data?.role ?? null, section: data?.section ?? null, options: ACCOUNT_ROLES });
  } catch (e: any) {
    console.error('Role load failed:', e?.message);
    return NextResponse.json({ error: 'Could not load your account.' }, { status: 500 });
  }
}

/** POST: saves the answer to the sign-up question. Only signed-in people can answer. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!auth.signedIn) return NextResponse.json({ error: 'Please sign in to continue.', code: 'signin_required' }, { status: 403 });
  try {
    const body = await request.json().catch(() => null);
    const role = body?.role;
    if (!isAccountRole(role)) return NextResponse.json({ error: 'Please choose one of the options.' }, { status: 400 });
    const section = sectionFor(role);
    await getAdminDb().collection('customers').doc(auth.userId).set(
      { role, section, roleUpdatedAt: new Date().toISOString(), userId: auth.userId },
      { merge: true }
    );
    return NextResponse.json({ success: true, role, section });
  } catch (e: any) {
    console.error('Role save failed:', e?.message);
    return NextResponse.json({ error: 'Could not save your answer. Please try again.' }, { status: 500 });
  }
}
