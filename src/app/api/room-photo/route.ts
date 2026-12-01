import { NextRequest, NextResponse } from 'next/server';
import { verifyAuthOptional } from '@/lib/auth-middleware';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';
import { readPrivate, storePrivate } from '@/utils/renderStore';

export const dynamic = 'force-dynamic';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 4 * 1024 * 1024;

/** A customer's room photo: stored privately, returned by name. Location data is removed by the browser's re-encode. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuthOptional(request);
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':roomphoto', 30, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many uploads. Please wait a minute.' }, { status: 429 });
  }
  try {
    const { imageDataUri } = await request.json();
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(imageDataUri ?? ''));
    if (!m) return NextResponse.json({ error: 'Please choose a JPG, PNG or WebP photo.' }, { status: 400 });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_BYTES || !TYPES.includes(m[1])) return NextResponse.json({ error: 'Photo too large (max 4 MB).' }, { status: 400 });
    const name = await storePrivate(auth.userId, buf, m[1]);
    return NextResponse.json({ success: true, id: name, url: `/api/room-photo?id=${name}` });
  } catch (e) {
    console.error('Room photo save failed:', e);
    return NextResponse.json({ error: 'Could not save the photo' }, { status: 500 });
  }
}

/** The owner's own photo or restyled image. Anyone else gets nothing. */
export async function GET(request: NextRequest) {
  const auth = await verifyAuthOptional(request);
  const name = request.nextUrl.searchParams.get('id') ?? '';
  const img = await readPrivate(auth.userId, name);
  if (!img) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(img.data), { headers: { 'Content-Type': img.mime, 'Cache-Control': 'private, no-store' } });
}
