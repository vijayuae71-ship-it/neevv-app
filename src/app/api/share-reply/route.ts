import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { addReply, cleanReply } from '@/utils/clientReply';
import { rateLimit, getClientIP } from '@/utils/rateLimit';

export const dynamic = 'force-dynamic';

/** POST { token, kind: 'yes' | 'change', text? }: the client's answer. The link itself is the permission; no account is needed. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const token = String(body?.token ?? '');
  const gone = () => NextResponse.json({ error: 'This link is no longer available. Ask for a new one.' }, { status: 404 });
  if (!/^[A-Za-z0-9_-]{16,32}$/.test(token)) return gone();
  const hour = 60 * 60 * 1000;
  if (!rateLimit(`reply-ip:${getClientIP(request)}`, 60, hour).allowed || !rateLimit(`reply:${token}`, 20, hour).allowed) return NextResponse.json({ error: 'Too many answers for now. Please try again later.' }, { status: 429 });
  const answer = cleanReply(body?.kind, body?.text);
  if ('error' in answer) return NextResponse.json({ error: answer.error }, { status: 400 });
  try {
    const ref = getAdminDb().collection('shares').doc(token);
    const reply = { ...answer, at: new Date().toISOString() };
    const saved = await getAdminDb().runTransaction(async (t) => { // two answers close together must both be kept
      const d = (await t.get(ref)).data();
      if (!d || d.revoked || !d.snapshot?.studio) return false;
      t.update(ref, { reply, replies: addReply({ reply: d.reply, replies: d.replies }, reply) });
      return true;
    });
    return saved ? NextResponse.json({ success: true, reply }) : gone();
  } catch (e: any) {
    console.error('Share reply failed:', e?.message);
    return NextResponse.json({ error: 'Your answer could not be sent. Please try again.' }, { status: 500 });
  }
}
