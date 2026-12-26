import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { buildSnapshot } from '@/utils/shareSnapshot';
import { allReplies, latestReplies } from '@/utils/clientReply';
import { cleanRequest, designKey, MAX_VERSIONS, openRequest, whatChanged, type NextVersion } from '@/utils/versions';
import { comparedOf, designRef, forScreen, packDesign, readDesign, sealedSignoff, sharesOf, versionsFrom } from '@/utils/versionStore';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';

export const dynamic = 'force-dynamic';

const MAX_LINKS_PER_PROJECT = 10;

/** POST { projectId, restyleIds?, look? }: makes a view-only link for a client. The link shows a frozen copy; make a new one to update it.
 * look 'studio' makes the next version of the project: numbered, timed, with what the client asked for (request) and its locked design. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!auth.signedIn) return NextResponse.json({ error: 'Please sign in to share a project.', code: 'signin_required' }, { status: 403 });
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':share', 10, 60 * 1000).allowed) return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  try {
    const body = await request.json().catch(() => ({}));
    const projectId = String(body?.projectId ?? '');
    const restyleIds: string[] = Array.isArray(body?.restyleIds) ? body.restyleIds.map(String) : [];
    if (body?.look === 'studio') return await sendVersion(auth.userId, projectId, restyleIds, cleanRequest(body?.request));
    const db = getAdminDb();
    const live = await db.collection('shares').where('ownerId', '==', auth.userId).where('projectId', '==', projectId).where('revoked', '==', false).get();
    if (live.size >= MAX_LINKS_PER_PROJECT) return NextResponse.json({ error: `You already have ${MAX_LINKS_PER_PROJECT} live links for this project. Stop sharing one first.` }, { status: 400 });
    const r = await buildSnapshot(auth.userId, projectId, restyleIds);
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

async function sendVersion(ownerId: string, projectId: string, restyleIds: string[], request: string) {
  const r = await buildSnapshot(ownerId, projectId, restyleIds, true);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const db = getAdminDb(), { snap, project } = r, key = designKey(project.layout, project.requirements), token = randomBytes(16).toString('base64url');
  const out = await db.runTransaction(async (t) => { // two sends at once must not get one number
    const sent = versionsFrom((await t.get(sharesOf(ownerId, projectId))).docs), last = sent[0];
    if (last && last.live && last.key === key && last.total === (snap.cost?.total ?? null) && last.note === (snap.note ?? '') && !restyleIds.length) return { token: last.token, no: last.no };
    if (sent.filter((v) => v.live).length >= MAX_VERSIONS) return null;
    const stamp = { no: (last?.no ?? 0) + 1, at: new Date().toISOString(), request };
    t.set(db.collection('shares').doc(token), { token, ownerId, projectId, snapshot: snap, revoked: false, views: 0, createdAt: stamp.at, version: { no: stamp.no, request, key, design: true, changes: last ? whatChanged(last.compared, comparedOf(snap)) : [] } });
    t.set(designRef(token), packDesign(ownerId, { ...project, pro: { practice: snap.pro?.businessName ?? '', ...(snap.pro?.logo ? { logo: snap.pro.logo } : {}) }, stamp, projectId }));
    return { token, no: stamp.no };
  });
  if (!out) return NextResponse.json({ error: `This project already has ${MAX_VERSIONS} versions your client can open. Stop sharing one first.` }, { status: 400 });
  return NextResponse.json({ success: true, token: out.token, no: out.no, url: `/s/${out.token}` });
}

/** GET ?projectId=&versions=1: every version sent from neevv studio, and what the next one would be. GET ?signoff=: what a client signed, for the sign-off sheet. GET ?design=: the locked design of one version, for its drawings.
 * GET ?projectId=: this project's live links and how many times each was opened. GET ?replies=1: the client's answers on each of my projects. */
export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!auth.signedIn) return NextResponse.json({ success: true, links: [] });
  try {
    const design = request.nextUrl.searchParams.get('design');
    if (design) {
      const d = /^[A-Za-z0-9_-]{16,32}$/.test(design) ? await readDesign(auth.userId, design) : null;
      if (d) { const at = (await getAdminDb().collection('shares').doc(design).get()).data()?.signoff?.at; if (at) d.stamp.signedAt = at; }
      return d ? NextResponse.json({ success: true, design: d }) : NextResponse.json({ error: 'The drawings of this version were not found.' }, { status: 404 });
    }
    const signed = request.nextUrl.searchParams.get('signoff');
    if (signed) {
      const d = /^[A-Za-z0-9_-]{16,32}$/.test(signed) ? (await getAdminDb().collection('shares').doc(signed).get()).data() : null, signoff = d && d.ownerId === auth.userId ? sealedSignoff(d) : null;
      return signoff ? NextResponse.json({ success: true, sheet: { snapshot: { ...d!.snapshot, planSvg: '', rooms: [] }, no: signoff.no, at: d!.createdAt, request: d!.version?.request ?? '', changes: d!.version?.changes ?? [], signoff } }) : NextResponse.json({ error: 'The sign-off was not found.' }, { status: 404 });
    }
    if (request.nextUrl.searchParams.get('versions')) {
      const id = request.nextUrl.searchParams.get('projectId') ?? '';
      const sent = versionsFrom((await sharesOf(auth.userId, id).get()).docs), last = sent[0];
      let next: NextVersion | null = null;
      if (request.nextUrl.searchParams.get('next')) {
        const r = await buildSnapshot(auth.userId, id, [], true);
        if (!('error' in r)) next = {
          no: (last?.no ?? 0) + 1, request: openRequest(sent), changes: last ? whatChanged(last.compared, comparedOf(r.snap)) : [],
          same: !!last && last.live && last.key === designKey(r.project.layout, r.project.requirements) && last.total === (r.snap.cost?.total ?? null) && last.note === (r.snap.note ?? ''),
        };
      }
      return NextResponse.json({ success: true, versions: sent.map(forScreen), next });
    }
    if (request.nextUrl.searchParams.get('replies')) {
      const all = await getAdminDb().collection('shares').where('ownerId', '==', auth.userId).select('projectId', 'createdAt', 'reply', 'replies', 'version.no', 'signoff.name', 'signoff.at', 'snapshot.studio.sqft').get();
      return NextResponse.json({ success: true, replies: latestReplies(all.docs.map(d => ({ ...d.data(), token: d.id, studio: !!d.data().snapshot?.studio }))) });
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
