import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { readPrivate } from '@/utils/renderStore';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';

export const dynamic = 'force-dynamic';

/** GET ?t=<token>&id=<picture>: a room picture that belongs to a live share link. Anything not on the link is refused. */
export async function GET(request: NextRequest) {
  const t = request.nextUrl.searchParams.get('t') ?? '';
  const id = request.nextUrl.searchParams.get('id') ?? '';
  if (!/^[A-Za-z0-9_-]{16,32}$/.test(t) || !/^[a-f0-9]{24}\.(png|jpg|webp)$/.test(id)) return new NextResponse('Not found', { status: 404 });
  if (!rateLimit(getRateLimitKey('share-image', request), 120, 60 * 1000).allowed) return new NextResponse('Too many requests', { status: 429 });
  try {
    const doc = await getAdminDb().collection('shares').doc(t).get();
    const d = doc.data();
    if (!doc.exists || !d || d.revoked) return new NextResponse('Not found', { status: 404 });
    const allowed = new Set<string>((d.snapshot?.pictures ?? []).flatMap((p: any) => [p.id, p.beforeId]));
    if (!allowed.has(id)) return new NextResponse('Not found', { status: 404 });
    const img = await readPrivate(String(d.ownerId), id);
    if (!img) return new NextResponse('Not found', { status: 404 });
    return new NextResponse(new Uint8Array(img.data), { headers: { 'Content-Type': img.mime, 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex' } });
  } catch (e: any) {
    console.error('Share image failed:', e?.message);
    return new NextResponse('Not found', { status: 404 });
  }
}
