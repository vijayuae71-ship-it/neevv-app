import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import Anthropic from '@anthropic-ai/sdk';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { logCost } from '@/utils/costLog';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';
import { spend, getBalance, COSTS } from '@/utils/credits';
import { getProfile } from '@/utils/customerProfile';
import { getAdminDb } from '@/lib/firebase-admin';
import { privateCached, readPrivate, requestKey, setPrivateCache, storePrivate } from '@/utils/renderStore';
import { cleanParts, partLines } from '@/utils/restyleParts';

export const dynamic = 'force-dynamic';
export const maxDuration = 90;
const MAX_TRIES = 3;

const MODEL = 'gemini-3-pro-image';
const STYLE_NAMES: Record<string, string> = {
  modern_minimalist: 'modern minimalist (clean lines, neutral tones, concealed storage, warm wood and brass accents)',
  contemporary_indian: 'contemporary Indian (warm earth tones, wood accents, a jali or brass detail, layered textiles)',
  traditional: 'traditional (rich wood, carved details, warm colours, classic furniture)',
  industrial: 'industrial (exposed textures, concrete or brick feel, black metal, leather)',
  scandinavian: 'Scandinavian (light oak, white walls, soft textiles, simple forms)',
};
const ASPECTS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];

/** Matches the photo's view: the same camera position, framing and openings. */
const CHECK_SYSTEM = `You compare two photos of the same room: the ORIGINAL photo and a RESTYLED picture made from it.
- sameCamera: true only if the restyled picture is taken from the same spot, at the same height and angle, with the same framing (the same walls, corners and ceiling in view, not zoomed, cropped or panned).
- sameOpenings: true only if every window, door and wall opening in the original is in the same place in the restyled picture, and no new windows or doors appear.
- sameFurniture: true only if each piece of furniture is in the same place and the same size and shape in the restyled picture. Its style, material and colour may differ.
- Wall and floor finishes, curtains, lighting and decor may differ; that is expected.
Give a short note on what differs if either is false.`;

const CHECK_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['sameCamera', 'sameOpenings', 'sameFurniture', 'note'],
  properties: {
    sameCamera: { type: 'boolean' },
    sameOpenings: { type: 'boolean' },
    sameFurniture: { type: 'boolean' },
    note: { type: 'string' },
  },
};

type Img = { data: string; mime: string };
const MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** True when the restyled picture keeps the original camera view and openings. Errors count as a pass (logged). */
async function viewKept(uid: string, original: Img, restyled: Img): Promise<{ ok: boolean; note: string }> {
  if (!process.env.ANTHROPIC_API_KEY || !MIMES.includes(original.mime as any) || !MIMES.includes(restyled.mime as any)) return { ok: true, note: '' };
  try {
    const client = new Anthropic();
    const msg = await client.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 4000, // room for the model's own reasoning as well as the short answer; 600 cut the answer off mid-string
      system: CHECK_SYSTEM,
      output_config: { format: { type: 'json_schema', schema: CHECK_SCHEMA } },
      messages: [{ role: 'user', content: [
        { type: 'text', text: 'ORIGINAL photo:' },
        { type: 'image', source: { type: 'base64', media_type: original.mime as any, data: original.data } },
        { type: 'text', text: 'RESTYLED picture:' },
        { type: 'image', source: { type: 'base64', media_type: restyled.mime as any, data: restyled.data } },
        { type: 'text', text: 'Does the restyled picture keep the original camera view, openings and furniture positions?' },
      ] }],
    });
    await logCost({ userId: uid, action: 'restyle', step: 'view-check', provider: 'anthropic', model: 'claude-opus-5-5', usage: { inTok: msg.usage?.input_tokens, outTok: msg.usage?.output_tokens } });
    if (msg.stop_reason === 'refusal') return { ok: true, note: '' };
    if (msg.stop_reason === 'max_tokens') { console.error('Restyle view check ran out of tokens before answering'); return { ok: true, note: '' }; }
    const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    const v = JSON.parse(text);
    return { ok: v.sameCamera === true && v.sameOpenings === true && v.sameFurniture === true, note: String(v.note ?? '').slice(0, 300) };
  } catch (e: any) {
    console.error('Restyle view check failed:', e?.status, e?.message);
    return { ok: true, note: '' };
  }
}

const LAYOUT_SYSTEM = `You describe the fixed layout of a room photo, so that someone can redraw it in a new style without changing its structure. Give 6 to 10 short factual lines:
- the camera: how wide the lens looks, and which walls, corners and how much ceiling and floor are in view
- every window and door: which wall, where along it, and how big
- every counter, cabinet, shelf, appliance and furniture piece: where it is, and whether it is open (open shelf, open space under a counter) or closed (doors, drawers)
- which walls or areas are blank or empty, and whether the room has little or no furniture
Facts only. No style opinions, no suggestions.`;

/** A short written description of the photo's fixed layout, added to the prompt. Errors give an empty description. */
async function describeLayout(uid: string, original: Img): Promise<string> {
  if (!process.env.ANTHROPIC_API_KEY || !MIMES.includes(original.mime as any)) return '';
  try {
    const client = new Anthropic();
    const msg = await client.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: 700,
      system: LAYOUT_SYSTEM,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: original.mime as any, data: original.data } },
        { type: 'text', text: 'Describe the fixed layout of this room.' },
      ] }],
    });
    await logCost({ userId: uid, action: 'restyle', step: 'layout', provider: 'anthropic', model: 'claude-haiku-5-5', usage: { inTok: msg.usage?.input_tokens, outTok: msg.usage?.output_tokens } });
    if (msg.stop_reason === 'refusal') return '';
    return msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1500);
  } catch (e: any) {
    console.error('Restyle layout description failed:', e?.status, e?.message);
    return '';
  }
}

const OPENAI_MODEL = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1';

/** Edits the photo with OpenAI's image edit (high input fidelity keeps the original's details). Returns null if it cannot, so Gemini can try. */
async function openaiEdit(uid: string, original: Img, prompt: string, ratio: string | undefined): Promise<Img | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const [rw, rh] = (ratio ?? '').split(':').map(Number);
  const r = rw && rh ? rw / rh : 1;
  const size = r > 1.2 ? '1536x1024' : r < 0.83 ? '1024x1536' : '1024x1024';
  const form = new FormData();
  form.append('model', OPENAI_MODEL);
  form.append('prompt', prompt);
  form.append('size', size);
  form.append('quality', 'medium');
  form.append('input_fidelity', 'high');
  form.append('n', '1');
  form.append('image', new Blob([Buffer.from(original.data, 'base64')], { type: original.mime }), `room.${original.mime.split('/')[1] === 'jpeg' ? 'jpg' : original.mime.split('/')[1]}`);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45_000); // the web host cuts a request off near 60 s
  try {
    const res = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: ctl.signal });
    const body: any = await res.json().catch(() => ({}));
    const u = body?.usage;
    if (res.ok) await logCost({ userId: uid, action: 'restyle', step: 'image', provider: 'openai', model: OPENAI_MODEL, usage: { textInTok: u?.input_tokens_details?.text_tokens, imageInTok: u?.input_tokens_details?.image_tokens, outTok: u?.output_tokens }, ok: !!body?.data?.[0]?.b64_json });
    if (!res.ok) { console.error('OpenAI image edit failed:', res.status, JSON.stringify(body?.error ?? body).slice(0, 400)); return null; }
    const b64 = body?.data?.[0]?.b64_json;
    return b64 ? { data: b64, mime: 'image/png' } : null;
  } catch (e: any) {
    console.error('OpenAI image edit error:', e?.name === 'AbortError' ? 'timed out' : e?.message);
    return null;
  } finally { clearTimeout(timer); }
}

/** Saves a kept picture to the customer's list of restyles. */
async function saveRestyle(uid: string, name: string, f: { photoId: unknown; style: unknown; roomName: unknown; roomType: unknown; widthFt: unknown; depthFt: unknown }, ratio: string | undefined) {
  await getAdminDb().collection('customers').doc(uid).collection('restyles').doc(name.replace(/\..*$/, '')).set({
    photoId: String(f.photoId), style: String(f.style), roomName: String(f.roomName ?? '').slice(0, 40), roomType: String(f.roomType ?? '').slice(0, 30),
    widthFt: String(f.widthFt ?? ''), depthFt: String(f.depthFt ?? ''), imageId: name, aspect: ratio ?? null, createdAt: new Date().toISOString(),
  }, { merge: true });
}

/** Restyles one room from its customer photo. The room's shape, openings and camera stay as they are. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':restyle', 10, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  }
  try {
    const { photoId, style, roomName, roomType, widthFt, depthFt, aspectRatio, parts: rawParts, attempt: rawAttempt, retryNote: rawNote, layout: rawLayout, keepDraft: rawKeep } = await request.json();
    // each request makes ONE try (Hosting cuts a request off near 60 s); the page asks again, up to MAX_TRIES, passing the last note back
    const attempt = Math.min(MAX_TRIES, Math.max(1, Math.floor(Number(rawAttempt)) || 1));
    const retryNote = String(rawNote ?? '').replace(/\s+/g, ' ').slice(0, 300);
    const priorLayout = String(rawLayout ?? '').slice(0, 1500);
    const styleText = STYLE_NAMES[String(style)];
    if (!styleText) return NextResponse.json({ error: 'Choose a style.' }, { status: 400 });
    const changes = partLines(cleanParts(rawParts));
    const photo = await readPrivate(auth.userId, String(photoId ?? ''));
    if (!photo) return NextResponse.json({ error: 'Photo not found. Please upload it again.' }, { status: 404 });
    const w = Number(widthFt), d = Number(depthFt);
    const size = w > 3 && w < 60 && d > 3 && d < 60 ? `${w} ft × ${d} ft (inside the walls)` : 'as seen in the photo';
    const ratio = typeof aspectRatio === 'string' && ASPECTS.includes(aspectRatio) ? aspectRatio : undefined;

    const basePrompt = `This is a photo of an existing room${roomName ? ` (${String(roomName).slice(0, 40)})` : ''}${roomType ? `, a ${String(roomType).slice(0, 30)}` : ''}. Edit this exact photo; do not generate a new view.
Restyle the room as ${styleText}.${changes.length ? `\nChange these parts exactly as listed, in the same place and footprint: ${changes.join('; ')}. Every other part follows the style above.` : ''}
Fixed, do not change: the camera position, height and angle; the framing and crop (same walls, corners and ceiling visible in the same places, no zoom, no pan); the room's shape and proportions (${size}); every window, door and opening, in the same place and the same number; ceiling height and any built-in features.
The picture must show exactly the same field of view as the photo: the same camera distance, the same wall, corner and window positions. Do not pull back, widen or recentre.
Furniture keeps its position, size and footprint: each sofa, bed, table, chair, cabinet and unit stays exactly where it is in the photo. Only its style, material, colour and finish may change.
Changing a finish never changes structure: an open counter or open shelf stays open, a closed cabinet stays closed; do not add or remove doors, drawers, shelves, panels or cupboards. Hardware and drawer choices apply only to doors and drawers that already exist in the photo.
Allowed to change: the wall colour or finish, the floor finish, the curtains and soft furnishings, the lighting fixtures, and the style, material and colour of the furniture.
Do not add windows, doors, openings, a room, or furniture and decor that the photo does not show in that place. Keep realistic scale. Photorealistic, natural light. No text, labels, people or watermarks.`;

    // the same photo and request give the same picture: no new AI call, no credit
    const key = requestKey({ model: `restyle2-${MODEL}`, prompt: basePrompt, images: [photo.data.toString('base64')], ratio });
    const hit = await privateCached(auth.userId, key);
    if (hit) return NextResponse.json({ success: true, id: hit, url: `/api/room-photo?id=${hit}`, cached: true });

    // the customer chose to keep the closest picture from a rejected try: take the credits and save it
    const keepId = String(rawKeep ?? '');
    if (keepId) {
      if (!/^[a-f0-9]{24}\.(png|jpg|webp)$/.test(keepId) || !(await readPrivate(auth.userId, keepId))) return NextResponse.json({ error: 'That picture is no longer available. Please try again.' }, { status: 404 });
      const paid = await spend(auth.userId, 'restyle', key, !!auth.signedIn);
      if (!paid.ok) return NextResponse.json({ error: `You need ${COSTS.restyle} credits for a new picture. You have ${paid.balance}.`, code: 'buy_credits', balance: paid.balance, cost: COSTS.restyle }, { status: 402 });
      await setPrivateCache(auth.userId, key, keepId);
      await saveRestyle(auth.userId, keepId, { photoId, style, roomName, roomType, widthFt, depthFt }, ratio);
      return NextResponse.json({ success: true, id: keepId, url: `/api/room-photo?id=${keepId}`, cached: false, balance: paid.balance });
    }

    // a new picture costs credits, but they are taken only when a picture is kept; a saved one (above) was free
    const balance = await getBalance(auth.userId, !!auth.signedIn);
    if (balance < COSTS.restyle) {
      const profile = await getProfile(auth.userId);
      const code = !auth.signedIn ? 'signin_required' : profile ? 'buy_credits' : 'profile_required';
      return NextResponse.json({
        error: code === 'signin_required' ? 'Sign in with Google to get free credits for new pictures.' : code === 'profile_required' ? 'Add your details to get more credits.' : `You need ${COSTS.restyle} credits for a new picture. You have ${balance}.`,
        code, balance, cost: COSTS.restyle,
      }, { status: 402 });
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Service configuration error' }, { status: 500 });

    const original: Img = { data: photo.data.toString('base64'), mime: photo.mime };
    const ai = new GoogleGenAI({ apiKey });
    const generate = async (prompt: string): Promise<Img | null> => {
      const response = await ai.models.generateContent({
        model: MODEL,
        contents: [{ role: 'user', parts: [{ inlineData: { mimeType: photo.mime, data: original.data } }, { text: prompt }] }],
        config: { responseModalities: ['TEXT', 'IMAGE'], ...(ratio ? { imageConfig: { aspectRatio: ratio } } : {}) },
      });
      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const img = parts.find((p: any) => p.inlineData?.data);
      await logCost({ userId: auth.userId, action: 'restyle', step: 'image', provider: 'google', model: MODEL, usage: { inTok: response.usageMetadata?.promptTokenCount, images: img ? 1 : 0 }, ok: !!img });
      if (!img?.inlineData) return null;
      return { data: img.inlineData.data as string, mime: img.inlineData.mimeType || 'image/png' };
    };

    // the written layout (made once, passed back on retries) pins down the camera, openings and what is open or closed
    const layout = priorLayout || await describeLayout(auth.userId, original);
    const withLayout = layout ? `${basePrompt}\nThis is the room's fixed layout in the photo. Reproduce it exactly, with the same camera view, and add nothing that it does not list:\n${layout}` : basePrompt;
    const prompt = attempt === 1 || !retryNote ? withLayout
      : `${withLayout}\nThe previous attempt was rejected: ${retryNote}. Match the original photo's camera view, openings and furniture structure exactly.`;
    const t0 = Date.now();
    let made = await openaiEdit(auth.userId, original, prompt, ratio);
    if (!made && Date.now() - t0 < 12_000) made = await generate(prompt); // OpenAI missing or refused quickly: Gemini has time to try
    if (!made) {
      if (attempt < MAX_TRIES) return NextResponse.json({ success: false, retry: true, attempt, layout, note: 'the picture did not finish' });
      return NextResponse.json({ error: 'No image was made. Please try another photo or style.' }, { status: 502 });
    }
    const check = await viewKept(auth.userId, original, made);
    if (!check.ok) {
      console.error(`Restyle view changed (try ${attempt} of ${MAX_TRIES}):`, check.note, '| parts:', changes.join('; ') || 'none');
      if (attempt < MAX_TRIES) return NextResponse.json({ success: false, retry: true, attempt, layout, note: check.note || 'the view or furniture differed' });
      // last try: show the closest picture and let the customer decide; nothing is charged until they keep it
      const draft = await storePrivate(auth.userId, Buffer.from(made.data, 'base64'), made.mime);
      return NextResponse.json({ success: false, closest: true, id: draft, url: `/api/room-photo?id=${draft}`, note: check.note || 'the view or furniture differs from your photo' });
    }
    // the picture keeps the view: take the credits now
    const charge = await spend(auth.userId, 'restyle', key, !!auth.signedIn);
    if (!charge.ok) return NextResponse.json({ error: `You need ${COSTS.restyle} credits for a new picture. You have ${charge.balance}.`, code: 'buy_credits', balance: charge.balance, cost: COSTS.restyle }, { status: 402 });

    const name = await storePrivate(auth.userId, Buffer.from(made.data, 'base64'), made.mime);
    await setPrivateCache(auth.userId, key, name);
    await saveRestyle(auth.userId, name, { photoId, style, roomName, roomType, widthFt, depthFt }, ratio);
    return NextResponse.json({ success: true, id: name, url: `/api/room-photo?id=${name}`, cached: false, balance: charge.balance });
  } catch (e: any) {
    console.error('Room restyle failed:', e?.message);
    const busy = /RESOURCE_EXHAUSTED|429|quota|credits/i.test(String(e?.message));
    return NextResponse.json({ error: busy ? 'AI renders are busy right now. Please try again in a few minutes.' : 'Could not restyle this room. Please try again.' }, { status: busy ? 503 : 500 });
  }
}
