import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { cleanPro, getPro, savePro, PRO_ROLES, PRO_COLOURS } from '@/utils/proProfile';

export const dynamic = 'force-dynamic';

/** GET: the signed-in professional's business details (null if not set yet). */
export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  try {
    return NextResponse.json({ success: true, signedIn: !!auth.signedIn, pro: auth.signedIn ? await getPro(auth.userId) : null, options: { roles: PRO_ROLES, colours: PRO_COLOURS } });
  } catch (e: any) {
    console.error('Pro profile load failed:', e?.message);
    return NextResponse.json({ error: 'Could not load your business details.' }, { status: 500 });
  }
}

/** POST: saves the business details shown to clients on share links. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!auth.signedIn) return NextResponse.json({ error: 'Please sign in to save your business details.', code: 'signin_required' }, { status: 403 });
  try {
    const r = cleanPro(await request.json());
    if ('error' in r) return NextResponse.json({ error: r.error }, { status: 400 });
    await savePro(auth.userId, r.pro);
    return NextResponse.json({ success: true });
  } catch (e: any) {
    console.error('Pro profile save failed:', e?.message);
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 });
  }
}
