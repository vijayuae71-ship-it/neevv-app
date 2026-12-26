import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { rateLimit, getClientIP } from '@/utils/rateLimit';
import { cleanName, cleanSignature, signStatement, type Signoff } from '@/utils/signoff';
import { seal, sealedSignoff, sharesOf, versionsFrom } from '@/utils/versionStore';

export const dynamic = 'force-dynamic';

/** POST { token, name, signature, agreed: true }: the client signs this version. It can be signed once, and only while it is the latest one. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const token = String(body?.token ?? ''), no = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!/^[A-Za-z0-9_-]{16,32}$/.test(token)) return no('This link is no longer available. Ask for a new one.', 404);
  const hour = 60 * 60 * 1000;
  if (!rateLimit(`sign-ip:${getClientIP(request)}`, 60, hour).allowed || !rateLimit(`sign:${token}`, 20, hour).allowed) return no('Too many tries for now. Please try again later.', 429);
  const name = cleanName(body?.name), signature = cleanSignature(body?.signature);
  if (!name) return no('Please write your full name.', 400);
  if (!signature) return no('Please sign in the box.', 400);
  if (body?.agreed !== true) return no('Please tick the box to say that you approve this version.', 400);
  try {
    const db = getAdminDb(), ref = db.collection('shares').doc(token);
    const out = await db.runTransaction(async (t): Promise<{ error: string; status: number } | { signoff: Signoff & { code: string } }> => {
      const d = (await t.get(ref)).data();
      if (!d || d.revoked || !d.snapshot?.studio) return { error: 'This link is no longer available. Ask for a new one.', status: 404 };
      const all = versionsFrom((await t.get(sharesOf(d.ownerId, d.projectId))).docs), own = all.find((v) => v.token === token)!;
      if (d.signoff) {
        const kept = sealedSignoff(d)!; // the same signature sent again after a lost connection
        return kept.name === name && kept.signature === signature ? { signoff: kept } : { error: `Version ${own.no} is already signed. Open this page again to see it.`, status: 409 };
      }
      const newer = all.find((v) => v.live && v.no > own.no);
      if (newer) return { error: `Version ${newer.no} is ready now. Open this page again to see it, and sign that one.`, status: 409 };
      const signoff: Signoff = { no: own.no, name, signature, statement: signStatement(own.no, own.at, d.snapshot.title, d.snapshot.cost?.total ?? null), at: new Date().toISOString() };
      const code = seal(d, signoff);
      t.update(ref, { signoff: { ...signoff, code } });
      return { signoff: { ...signoff, code } };
    });
    return 'error' in out ? no(out.error, out.status) : NextResponse.json({ success: true, signoff: out.signoff });
  } catch (e: any) {
    console.error('Sign-off failed:', e?.message);
    return no('Your signature could not be saved. Please try again.', 500);
  }
}
