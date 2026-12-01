import { NextRequest, NextResponse } from 'next/server';
import { verifyAuthOptional } from '@/lib/auth-middleware';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';
import { renderUrl, storeRender } from '@/utils/renderStore';

export const dynamic = 'force-dynamic';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 2 * 1024 * 1024;

/** Keeps a customer's sample photo (tile, fitting…) and returns its address, for use as a 3D texture. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuthOptional(request);
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':sampleimg', 30, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many uploads. Please wait a minute.' }, { status: 429 });
  }
  try {
    const { imageDataUri } = await request.json();
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(imageDataUri ?? ''));
    if (!m) return NextResponse.json({ error: 'Please choose a JPG, PNG or WebP photo.' }, { status: 400 });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_BYTES || !TYPES.includes(m[1])) return NextResponse.json({ error: 'Photo too large (max 2 MB).' }, { status: 400 });
    const img = await storeRender(buf, m[1], null, { userId: String(auth.userId), kind: 'sample-photo' });
    return NextResponse.json({ success: true, url: renderUrl(img) });
  } catch (e) {
    console.error('Sample photo save failed:', e);
    return NextResponse.json({ error: 'Could not save the photo' }, { status: 500 });
  }
}
