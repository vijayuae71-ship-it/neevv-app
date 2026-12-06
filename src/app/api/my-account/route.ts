import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { ensureWallet } from '@/utils/credits';
import { getProfile } from '@/utils/customerProfile';
import { isAdmin } from '@/utils/admin';

export const dynamic = 'force-dynamic';

/** Everything a customer has made, in one place: credits, restyled rooms, clips, projects. */
export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  try {
    const db = getAdminDb();
    const me = db.collection('customers').doc(auth.userId);
    const [wallet, profile, restyles, walks, ledger, projects] = await Promise.all([
      ensureWallet(auth.userId, !!auth.signedIn),
      getProfile(auth.userId),
      me.collection('restyles').orderBy('createdAt', 'desc').limit(100).get(),
      me.collection('walkthroughs').where('status', '==', 'done').limit(100).get(),
      db.collection('credit_ledger').where('userId', '==', auth.userId).get(),
      db.collection('projects').where('userId', '==', auth.userId).get(),
    ]);
    return NextResponse.json({
      success: true,
      signedIn: !!auth.signedIn,
      isAdmin: isAdmin(auth),
      balance: wallet.balance,
      profileComplete: !!profile,
      restyles: restyles.docs.map(d => ({ id: d.id, ...d.data() })),
      clips: walks.docs.map(d => ({ id: d.id, photoId: d.data().photoId, clipId: d.data().clipId, doneAt: d.data().doneAt })),
      ledger: ledger.docs.map(d => { const x = d.data(); return { delta: x.delta, reason: x.reason, balanceAfter: x.balanceAfter, at: x.at ?? '' }; })
        .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 30),
      projects: projects.docs.map(d => { const x = d.data(); return { id: d.id, name: x.name ?? 'Untitled project', mode: x.mode ?? '', updatedAt: x.updatedAt ?? '', createdAt: x.createdAt ?? '' }; })
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 50),
    });
  } catch (e: any) {
    console.error('My account failed:', e?.message);
    return NextResponse.json({ error: 'Could not load your account.' }, { status: 500 });
  }
}
