import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { verifyAuthOptional } from '@/lib/auth-middleware';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';
import { checkAndIncrementUsage } from '@/utils/usageTracker';
import { readPrivate } from '@/utils/renderStore';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Test route: a short walkthrough clip (Veo 3.1) that starts from one restyled room picture. */
const MODEL = 'veo-3.1-generate-preview';
const PROMPT = 'A slow, steady camera move inside this room: a gentle push forward and a slight pan to the right. Keep every wall, window, door and piece of furniture in its place. Natural light. No people, no text.';
const OP = /^[A-Za-z0-9_\/.-]{1,300}$/;

/** POST: starts a clip. Returns the operation name to poll. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuthOptional(request);
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':walkthrough', 5, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  }
  try {
    const { photoId } = await request.json();
    const photo = await readPrivate(auth.userId, String(photoId ?? ''));
    if (!photo) return NextResponse.json({ error: 'Picture not found. Please restyle the room again.' }, { status: 404 });
    const usage = await checkAndIncrementUsage(auth.userId, 'renders');
    if (!usage.allowed) return NextResponse.json({ error: `Daily render limit reached (${usage.limit}/day). Try again tomorrow.` }, { status: 429 });
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Service configuration error' }, { status: 500 });

    const ai = new GoogleGenAI({ apiKey });
    const op = await ai.models.generateVideos({
      model: MODEL,
      prompt: PROMPT,
      image: { imageBytes: photo.data.toString('base64'), mimeType: photo.mime },
      config: { numberOfVideos: 1, durationSeconds: 8, aspectRatio: '16:9', generateAudio: false },
    });
    if (!op.name) return NextResponse.json({ error: 'Could not start the clip. Please try again.' }, { status: 502 });
    return NextResponse.json({ success: true, operation: op.name });
  } catch (e: any) {
    console.error('Walkthrough start failed:', e?.message);
    const busy = /RESOURCE_EXHAUSTED|429|quota|credits/i.test(String(e?.message));
    return NextResponse.json({ error: busy ? 'Video generation is busy right now. Please try again later.' : 'Could not start the clip. Please try again.' }, { status: busy ? 503 : 500 });
  }
}

/** GET ?op=<name>: { done:false } while it runs; the clip (video/mp4) once it is ready. */
export async function GET(request: NextRequest) {
  const auth = await verifyAuthOptional(request);
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':walkthroughpoll', 120, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  }
  const name = request.nextUrl.searchParams.get('op') ?? '';
  if (!OP.test(name)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Service configuration error' }, { status: 500 });
  try {
    const ai = new GoogleGenAI({ apiKey });
    const op: any = await ai.operations.getVideosOperation({ operation: { name } as any });
    if (!op.done) return NextResponse.json({ success: true, done: false });
    if (op.error) return NextResponse.json({ success: true, done: true, error: 'The clip could not be made. Please try another picture.' });
    const video = op.response?.generatedVideos?.[0]?.video;
    if (!video) return NextResponse.json({ success: true, done: true, error: 'No clip was made. Please try another picture.' });

    let bytes: Buffer;
    if (video.videoBytes) bytes = Buffer.from(video.videoBytes, 'base64');
    else if (video.uri) {
      const res = await fetch(video.uri, { headers: { 'x-goog-api-key': apiKey } });
      if (!res.ok) return NextResponse.json({ success: true, done: true, error: 'The clip could not be downloaded.' });
      bytes = Buffer.from(await res.arrayBuffer());
    } else return NextResponse.json({ success: true, done: true, error: 'No clip was made.' });

    return new NextResponse(new Uint8Array(bytes), { headers: { 'Content-Type': 'video/mp4', 'Cache-Control': 'private, no-store' } });
  } catch (e: any) {
    console.error('Walkthrough poll failed:', e?.message);
    return NextResponse.json({ error: 'Could not check the clip. Please try again.' }, { status: 500 });
  }
}
