import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { logCost } from '@/utils/costLog';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';
import { readPrivate, requestKey, privateCached, setPrivateCache, storePrivate } from '@/utils/renderStore';
import { spend, refund, COSTS } from '@/utils/credits';
import { getProfile } from '@/utils/customerProfile';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * An AI walkthrough clip made from one restyled picture with Gemini Omni (the Veo models are shut down on the Gemini API).
 * Switched on with OMNI_ENABLED=true; the model name can be changed with OMNI_MODEL.
 * Written from Google's documented pattern (interactions.create with an image and a text prompt, a video comes back); not yet run against the live API.
 */
const MODEL = process.env.OMNI_MODEL || 'gemini-omni-1.2-flash';
const enabled = () => process.env.OMNI_ENABLED === 'true' && !!process.env.GEMINI_API_KEY;
const PROMPT = 'A slow, steady camera move inside this room: a gentle push forward and a slight pan to the right. Keep every wall, window, door and piece of furniture exactly as in the picture. Natural light. No people, no text. About 8 seconds.';
const ID = /^[A-Za-z0-9_\-/.]{1,300}$/;
const docId = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 300);
const jobRef = (uid: string, id: string) => getAdminDb().collection('customers').doc(uid).collection('omniClips').doc(docId(id));

/** The clip inside a finished interaction: base64 data, or a file address. */
async function clipBytes(interaction: any, apiKey: string): Promise<Buffer | null> {
  const outs: any[] = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
  const v = outs.find(o => o?.type === 'video') ?? interaction?.output_video;
  if (!v) return null;
  if (v.data) return Buffer.from(v.data, 'base64');
  if (v.uri) {
    const res = await fetch(v.uri, { headers: { 'x-goog-api-key': apiKey } });
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  }
  return null;
}

/** GET: no query says whether the AI walkthrough is switched on. GET ?id=<interaction>: not ready yet, or the clip (video/mp4). */
export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  const id = request.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ enabled: enabled() });
  if (!enabled() || !ID.test(id)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':omnipoll', 120, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }
  const apiKey = process.env.GEMINI_API_KEY!;
  try {
    const ref = jobRef(auth.userId, id);
    const job = await ref.get();
    if (!job.exists) return NextResponse.json({ error: 'Clip not found.' }, { status: 404 });
    const j = job.data()!;
    if (j.status === 'done' && j.clipId) {
      const clip = await readPrivate(auth.userId, j.clipId);
      if (clip) return new NextResponse(new Uint8Array(clip.data), { headers: { 'Content-Type': 'video/mp4', 'Cache-Control': 'private, no-store' } });
    }
    if (j.status === 'failed') return NextResponse.json({ success: true, done: true, error: 'The clip could not be made. Your credits have been returned.' });

    const ai: any = new GoogleGenAI({ apiKey });
    const it: any = await ai.interactions.get(id);
    if (it.status === 'in_progress' || it.status === 'requires_action') return NextResponse.json({ success: true, done: false });

    const bytes = it.status === 'completed' ? await clipBytes(it, apiKey) : null;
    if (!bytes) {
      console.error('Omni clip not made:', it.status, JSON.stringify(it).slice(0, 600));
      const claimed = await getAdminDb().runTransaction(async (tx) => {
        const fresh = await tx.get(ref);
        if (fresh.data()?.refunded) return false;
        tx.set(ref, { status: 'failed', refunded: true }, { merge: true });
        return true;
      });
      if (claimed) await refund(auth.userId, 'walkthrough', j.cacheKey);
      return NextResponse.json({ success: true, done: true, error: 'The clip could not be made. Your credits have been returned.' });
    }
    await logCost({ userId: auth.userId, action: 'walkthrough', step: 'clip', provider: 'google', model: MODEL, usage: { clips: 1 } });
    const clipId = await storePrivate(auth.userId, bytes, 'video/mp4');
    await setPrivateCache(auth.userId, j.cacheKey, clipId);
    await ref.set({ status: 'done', clipId, doneAt: new Date().toISOString() }, { merge: true });
    return new NextResponse(new Uint8Array(bytes), { headers: { 'Content-Type': 'video/mp4', 'Cache-Control': 'private, no-store' } });
  } catch (e: any) {
    console.error('Omni poll failed:', e?.message);
    return NextResponse.json({ error: 'Could not check the clip. Please try again.' }, { status: 500 });
  }
}

/** POST { photoId }: starts a clip (30 credits, returned if it fails), or returns the saved clip for this picture at no cost. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!enabled()) return NextResponse.json({ error: 'The AI walkthrough is not switched on yet.' }, { status: 503 });
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':omni', 5, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  }
  let charged = false;
  let key = '';
  try {
    const { photoId } = await request.json();
    const photo = await readPrivate(auth.userId, String(photoId ?? ''));
    if (!photo) return NextResponse.json({ error: 'Picture not found. Please restyle the room again.' }, { status: 404 });

    key = requestKey({ model: `omni-${MODEL}`, prompt: PROMPT, images: [photo.data.toString('base64')], ratio: '16:9' });
    const saved = await privateCached(auth.userId, key);
    if (saved) return NextResponse.json({ success: true, cached: true, id: saved });

    const charge = await spend(auth.userId, 'walkthrough', key, !!auth.signedIn);
    if (!charge.ok) {
      const profile = await getProfile(auth.userId);
      const code = !auth.signedIn ? 'signin_required' : profile ? 'buy_credits' : 'profile_required';
      return NextResponse.json({
        error: code === 'signin_required' ? 'Sign in with Google to get free credits for walkthroughs.' : code === 'profile_required' ? 'Add your details to get more credits.' : `You need ${COSTS.walkthrough} credits for a walkthrough. You have ${charge.balance}.`,
        code, balance: charge.balance, cost: COSTS.walkthrough,
      }, { status: 402 });
    }
    charged = true;

    const ai: any = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const input = [
      { type: 'image', data: photo.data.toString('base64'), mime_type: photo.mime },
      { type: 'text', text: PROMPT },
    ];
    let it: any;
    try {
      it = await ai.interactions.create({ model: MODEL, input, response_modalities: ['video'], background: true });
    } catch (e: any) {
      if (!/background/i.test(String(e?.message))) throw e;
      it = await ai.interactions.create({ model: MODEL, input, response_modalities: ['video'] }); // this model does not run in the background: wait for it
    }
    if (!it?.id) {
      console.error('Omni start returned no interaction id:', JSON.stringify(it).slice(0, 600));
      await refund(auth.userId, 'walkthrough', key);
      return NextResponse.json({ error: 'Could not start the clip. Please try again.' }, { status: 502 });
    }
    await jobRef(auth.userId, it.id).set({ interactionId: it.id, photoId: String(photoId), cacheKey: key, status: 'running', refunded: false, createdAt: new Date().toISOString() });
    return NextResponse.json({ success: true, operation: it.id, balance: charge.balance });
  } catch (e: any) {
    if (charged) await refund(auth.userId, 'walkthrough', key).catch(() => undefined);
    console.error('Omni start failed:', e?.message);
    const busy = /RESOURCE_EXHAUSTED|429|quota|credits/i.test(String(e?.message));
    return NextResponse.json({ error: busy ? 'Video generation is busy right now. Please try again later.' : 'Could not start the clip. Please try again.' }, { status: busy ? 503 : 500 });
  }
}
