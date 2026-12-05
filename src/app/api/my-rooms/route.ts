import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { cleanParts } from '@/utils/restyleParts';

export const dynamic = 'force-dynamic';

const STYLES = ['modern_minimalist', 'contemporary_indian', 'traditional', 'industrial', 'scandinavian'];
const ratioOk = (v: unknown) => typeof v === 'string' && /^\d{1,2}:\d{1,2}$/.test(v);
const pic = (v: any) => (typeof v === 'string' && /^[a-f0-9]{24}\.(png|jpg|webp)$/.test(v) ? v : undefined);

/** Keeps the room list in the shape the restyle page uses. Photos are stored by id, never as data. */
function clean(input: any) {
  if (!Array.isArray(input)) return null;
  return input.slice(0, 4).map((r: any) => ({
    id: String(r?.id ?? '').slice(0, 40),
    name: String(r?.name ?? '').slice(0, 40),
    type: String(r?.type ?? 'living').slice(0, 30),
    widthFt: String(r?.widthFt ?? '').slice(0, 6),
    depthFt: String(r?.depthFt ?? '').slice(0, 6),
    step: ['details', 'photo', 'style', 'result'].includes(r?.step) ? r.step : 'details',
    photoId: pic(r?.photoId),
    aspect: ratioOk(r?.aspect) ? r.aspect : undefined,
    parts: cleanParts(r?.parts),
    afters: (Array.isArray(r?.afters) ? r.afters : []).slice(0, 2)
      .map((a: any) => ({ style: STYLES.includes(a?.style) ? a.style : null, id: pic(a?.id) }))
      .filter((a: any) => a.style && a.id),
  }));
}

export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  const snap = await getAdminDb().collection('customers').doc(auth.userId).collection('state').doc('rooms').get();
  return NextResponse.json({ success: true, rooms: snap.exists ? (snap.data()?.rooms ?? []) : [] });
}

export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  const rooms = clean((await request.json())?.rooms);
  if (!rooms) return NextResponse.json({ error: 'Invalid rooms' }, { status: 400 });
  await getAdminDb().collection('customers').doc(auth.userId).collection('state').doc('rooms').set({ rooms: JSON.parse(JSON.stringify(rooms)), updatedAt: new Date().toISOString() }); // JSON round trip drops undefined fields (a room with no photo yet), which Firestore rejects
  return NextResponse.json({ success: true });
}
