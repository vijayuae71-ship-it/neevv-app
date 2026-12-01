import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { verifyAuthOptional } from '@/lib/auth-middleware';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';
import { checkAndIncrementUsage } from '@/utils/usageTracker';
import { privateCached, readPrivate, requestKey, setPrivateCache, storePrivate } from '@/utils/renderStore';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const MODEL = 'gemini-3-pro-image';
const STYLE_NAMES: Record<string, string> = {
  modern_minimalist: 'modern minimalist (clean lines, neutral tones, concealed storage, warm wood and brass accents)',
  contemporary_indian: 'contemporary Indian (warm earth tones, wood accents, a jali or brass detail, layered textiles)',
  traditional: 'traditional (rich wood, carved details, warm colours, classic furniture)',
  industrial: 'industrial (exposed textures, concrete or brick feel, black metal, leather)',
  scandinavian: 'Scandinavian (light oak, white walls, soft textiles, simple forms)',
};
const ASPECTS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];

/** Restyles one room from its customer photo. The room's shape, openings and camera stay as they are. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuthOptional(request);
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':restyle', 10, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  }
  try {
    const { photoId, style, roomName, roomType, widthFt, depthFt, aspectRatio } = await request.json();
    const styleText = STYLE_NAMES[String(style)];
    if (!styleText) return NextResponse.json({ error: 'Choose a style.' }, { status: 400 });
    const photo = await readPrivate(auth.userId, String(photoId ?? ''));
    if (!photo) return NextResponse.json({ error: 'Photo not found. Please upload it again.' }, { status: 404 });
    const w = Number(widthFt), d = Number(depthFt);
    const size = w > 3 && w < 60 && d > 3 && d < 60 ? `${w} ft × ${d} ft (inside the walls)` : 'as seen in the photo';
    const ratio = typeof aspectRatio === 'string' && ASPECTS.includes(aspectRatio) ? aspectRatio : undefined;

    const prompt = `Edit this photo of an existing room${roomName ? ` (${String(roomName).slice(0, 40)})` : ''}${roomType ? `, a ${String(roomType).slice(0, 30)}` : ''}.
Restyle it as ${styleText}. Change the furniture, soft furnishings, wall colour or finish, floor finish and lighting to suit that style.
Keep exactly as in the photo: the camera angle and framing, the room's shape and proportions (room size ${size}), the walls, ceiling height, windows, doors and their positions, and any built-in features. Do not add or remove openings.
Keep realistic scale for all furniture and finishes. Photorealistic, natural light. No text, labels, people or watermarks.`;

    // the same photo and request give the same picture: no new AI call, no credit
    const key = requestKey({ model: `restyle-${MODEL}`, prompt, images: [photo.data.toString('base64')], ratio });
    const hit = await privateCached(auth.userId, key);
    if (hit) return NextResponse.json({ success: true, id: hit, url: `/api/room-photo?id=${hit}`, cached: true });

    const usage = await checkAndIncrementUsage(auth.userId, 'renders');
    if (!usage.allowed) return NextResponse.json({ error: `Daily render limit reached (${usage.limit}/day). Try again tomorrow.` }, { status: 429 });
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Service configuration error' }, { status: 500 });

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType: photo.mime, data: photo.data.toString('base64') } }, { text: prompt }] }],
      config: { responseModalities: ['TEXT', 'IMAGE'], ...(ratio ? { imageConfig: { aspectRatio: ratio } } : {}) },
    });
    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const img = parts.find((p: any) => p.inlineData?.data);
    if (!img?.inlineData) return NextResponse.json({ error: 'No image was made. Please try another photo or style.' }, { status: 502 });
    const mime = img.inlineData.mimeType || 'image/png';
    const name = await storePrivate(auth.userId, Buffer.from(img.inlineData.data as string, 'base64'), mime);
    await setPrivateCache(auth.userId, key, name);
    return NextResponse.json({ success: true, id: name, url: `/api/room-photo?id=${name}`, cached: false });
  } catch (e: any) {
    console.error('Room restyle failed:', e?.message);
    const busy = /RESOURCE_EXHAUSTED|429|quota|credits/i.test(String(e?.message));
    return NextResponse.json({ error: busy ? 'AI renders are busy right now. Please try again in a few minutes.' : 'Could not restyle this room. Please try again.' }, { status: busy ? 503 : 500 });
  }
}
