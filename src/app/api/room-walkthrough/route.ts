import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';
import { readPrivate, requestKey, privateCached, setPrivateCache, storePrivate } from '@/utils/renderStore';
import { spend, refund, COSTS } from '@/utils/credits';
import { getProfile } from '@/utils/customerProfile';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** A short walkthrough clip (Veo 3.1) that starts from one restyled room picture. */
const MODELS = ['veo-3.1-generate-001', 'veo-3.1-fast-generate-001', 'veo-3.1-generate-preview']; // Google retired the -preview name (404); try the current ones in order
const MODEL = 'veo-3.1';
const PROMPT = 'A slow, steady camera move inside this room: a gentle push forward and a slight pan to the right. Keep every wall, window, door and piece of furniture in its place. Natural light. No people, no text.';
const OP = /^[A-Za-z0-9_\/.-]{1,300}$/;
const docId = (op: string) => op.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 300);
const walkRef = (uid: string, op: string) => getAdminDb().collection('customers').doc(uid).collection('walkthroughs').doc(docId(op));

/** POST: starts a clip, or returns the saved clip for this picture at no cost. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':walkthrough', 5, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  }
  let charged = false;
  let key = '';
  try {
    const { photoId } = await request.json();
    const photo = await readPrivate(auth.userId, String(photoId ?? ''));
    if (!photo) return NextResponse.json({ error: 'Picture not found. Please restyle the room again.' }, { status: 404 });

    // the same picture already has its clip: no new AI call, no credits
    key = requestKey({ model: `walkthrough-${MODEL}`, prompt: PROMPT, images: [photo.data.toString('base64')], ratio: '16:9' });
    const saved = await privateCached(auth.userId, key);
    if (saved) return NextResponse.json({ success: true, cached: true, id: saved });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Service configuration error' }, { status: 500 });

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

    const ai = new GoogleGenAI({ apiKey });
    let op: any = null;
    let lastErr: any = null;
    for (const model of MODELS) {
      try {
        op = await ai.models.generateVideos({
          model,
          prompt: PROMPT,
          image: { imageBytes: photo.data.toString('base64'), mimeType: photo.mime },
          config: { numberOfVideos: 1, durationSeconds: 8, aspectRatio: '16:9' },
        });
        break;
      } catch (e: any) {
        lastErr = e;
        if (!/NOT_FOUND|not found|404/i.test(String(e?.message))) throw e; // only a missing model name moves on to the next one
        console.error(`Walkthrough model ${model} not available:`, String(e?.message).slice(0, 200));
      }
    }
    if (!op) throw lastErr;
    if (!op.name) {
      console.error('Walkthrough start returned no operation name:', JSON.stringify(op).slice(0, 800));
      await refund(auth.userId, 'walkthrough', key);
      return NextResponse.json({ error: 'Could not start the clip. Please try again.' }, { status: 502 });
    }

    await walkRef(auth.userId, op.name).set({ opName: op.name, photoId: String(photoId), cacheKey: key, status: 'running', refunded: false, createdAt: new Date().toISOString() });
    return NextResponse.json({ success: true, operation: op.name, balance: charge.balance });
  } catch (e: any) {
    if (charged) await refund(auth.userId, 'walkthrough', key).catch(() => undefined);
    console.error('Walkthrough start failed:', e?.message);
    const busy = /RESOURCE_EXHAUSTED|429|quota|credits/i.test(String(e?.message));
    return NextResponse.json({ error: busy ? 'Video generation is busy right now. Please try again later.' : 'Could not start the clip. Please try again.' }, { status: busy ? 503 : 500 });
  }
}

/** GET ?op=<name>: { done:false } while it runs; the clip (video/mp4) once ready. Saved for the customer. */
export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':walkthroughpoll', 120, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }
  const name = request.nextUrl.searchParams.get('op') ?? '';
  if (!OP.test(name)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Service configuration error' }, { status: 500 });

  try {
    const ref = walkRef(auth.userId, name);
    const job = await ref.get();
    if (!job.exists) return NextResponse.json({ error: 'Clip not found.' }, { status: 404 });
    const j = job.data()!;
    if (j.status === 'done' && j.clipId) {
      const clip = await readPrivate(auth.userId, j.clipId);
      if (clip) return new NextResponse(new Uint8Array(clip.data), { headers: { 'Content-Type': 'video/mp4', 'Cache-Control': 'private, no-store' } });
    }
    if (j.status === 'failed') return NextResponse.json({ success: true, done: true, error: 'The clip could not be made. Please try another picture.' });

    const ai = new GoogleGenAI({ apiKey });
    const op: any = await ai.operations.getVideosOperation({ operation: { name } as any });
    if (!op.done) return NextResponse.json({ success: true, done: false });

    if (op.error || !op.response?.generatedVideos?.[0]?.video) {
      // give the credits back once, even if several polls see the failure
      const claimed = await getAdminDb().runTransaction(async (tx) => {
        const fresh = await tx.get(ref);
        if (fresh.data()?.refunded) return false;
        tx.set(ref, { status: 'failed', refunded: true }, { merge: true });
        return true;
      });
      if (claimed) await refund(auth.userId, 'walkthrough', j.cacheKey);
      return NextResponse.json({ success: true, done: true, error: 'The clip could not be made. Your credits have been returned.' });
    }

    const video: any = op.response.generatedVideos[0].video;
    let bytes: Buffer;
    if (video.videoBytes) bytes = Buffer.from(video.videoBytes, 'base64');
    else if (video.uri) {
      const res = await fetch(video.uri, { headers: { 'x-goog-api-key': apiKey } });
      if (!res.ok) return NextResponse.json({ success: true, done: true, error: 'The clip could not be downloaded. Please check again in a minute.' });
      bytes = Buffer.from(await res.arrayBuffer());
    } else return NextResponse.json({ success: true, done: true, error: 'No clip was made.' });

    // keep the clip for the customer's dashboard, so the same picture is never paid for twice
    const clipId = await storePrivate(auth.userId, bytes, 'video/mp4');
    await setPrivateCache(auth.userId, j.cacheKey, clipId);
    await ref.set({ status: 'done', clipId, doneAt: new Date().toISOString() }, { merge: true });
    return new NextResponse(new Uint8Array(bytes), { headers: { 'Content-Type': 'video/mp4', 'Cache-Control': 'private, no-store' } });
  } catch (e: any) {
    console.error('Walkthrough poll failed:', e?.message);
    return NextResponse.json({ error: 'Could not check the clip. Please try again.' }, { status: 500 });
  }
}
