import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { buildSnapshot } from '@/utils/shareSnapshot';
import { allReplies, latestReplies } from '@/utils/clientReply';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';

export const dynamic = 'force-dynamic';

const MAX_LINKS_PER_PROJECT = 10;

/** POST { projectId, restyleIds?, look? }: makes a view-only link for a client. The link shows a frozen copy; make a new one to update it. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!auth.signedIn) return NextResponse.json({ error: 'Please sign in to share a project.', code: 'signin_required' }, { status: 403 });
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':share', 10, 60 * 1000).allowed) return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  try {
    const body = await request.json().catch(() => ({}));
    const projectId = String(body?.projectId ?? '');
    const restyleIds: string[] = Array.isArray(body?.restyleIds) ? body.restyleIds.map(String) : [];
    const db = getAdminDb();
    const live = await db.collection('shares').where('ownerId', '==', auth.userId).where('projectId', '==', projectId).where('revoked', '==', false).get();
    if (live.size >= MAX_LINKS_PER_PROJECT) return NextResponse.json({ error: `You already have ${MAX_LINKS_PER_PROJECT} live links for this project. Stop sharing one first.` }, { status: 400 });
    const r = await buildSnapshot(auth.userId, projectId, restyleIds, body?.look === 'studio');
    if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
    const token = randomBytes(16).toString('base64url');
    const now = new Date().toISOString();
    await db.collection('shares').doc(token).set({ token, ownerId: auth.userId, projectId, snapshot: r.snap, revoked: false, views: 0, createdAt: now });
    return NextResponse.json({ success: true, token, url: `/s/${token}` });
  } catch (e: any) {
    console.error('Share create failed:', e?.message);
    return NextResponse.json({ error: 'Could not make the link. Please try again.' }, { status: 500 });
  }
}

/** GET ?projectId=: this project's live links and how many times each was opened. GET ?replies=1: the client's answers on each of my projects. */
export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!auth.signedIn) return NextResponse.json({ success: true, links: [] });
  try {
    if (request.nextUrl.searchParams.get('replies')) {
      const all = await getAdminDb().collection('shares').where('ownerId', '==', auth.userId).select('projectId', 'createdAt', 'reply', 'replies').get();
      return NextResponse.json({ success: true, replies: latestReplies(all.docs.map(d => d.data())) });
    }
    const projectId = request.nextUrl.searchParams.get('projectId') ?? '';
    const snap = await getAdminDb().collection('shares').where('ownerId', '==', auth.userId).where('projectId', '==', projectId).where('revoked', '==', false).get();
    const links = snap.docs.map(d => ({ token: d.id, views: d.data().views ?? 0, createdAt: d.data().createdAt, url: `/s/${d.id}`, reply: d.data().reply ?? null, replies: allReplies(d.data()), pictures: d.data().snapshot?.pictures?.length ?? 0 }))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return NextResponse.json({ success: true, links });
  } catch (e: any) {
    console.error('Share list failed:', e?.message);
    return NextResponse.json({ error: 'Could not load your links.' }, { status: 500 });
  }
}

/** DELETE { token }: stops sharing. The link stops working at once. */
export async function DELETE(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  try {
    const { token } = await request.json().catch(() => ({}));
    if (!/^[A-Za-z0-9_-]{16,32}$/.test(String(token ?? ''))) return NextResponse.json({ error: 'Link not found.' }, { status: 404 });
    const ref = getAdminDb().collection('shares').doc(String(token));
    const doc = await ref.get();
    if (!doc.exists || doc.data()?.ownerId !== auth.userId) return NextResponse.json({ error: 'Link not found.' }, { status: 404 });
    await ref.set({ revoked: true, revokedAt: new Date().toISOString() }, { merge: true });
    return NextResponse.json({ success: true });
  } catch (e: any) {
    console.error('Share revoke failed:', e?.message);
    return NextResponse.json({ error: 'Could not stop sharing. Please try again.' }, { status: 500 });
  }
}
