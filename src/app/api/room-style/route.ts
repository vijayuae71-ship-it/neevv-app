import { NextRequest, NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { verifyAuthOptional } from '@/lib/auth-middleware';
import { logCost } from '@/utils/costLog';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const STYLES = ['modern_minimalist', 'contemporary_indian', 'traditional', 'industrial', 'scandinavian'] as const;
const ROOMS = ['bedroom', 'master_bedroom', 'living', 'kitchen', 'dining', 'bathroom', 'puja', 'balcony', 'entrance', 'study'] as const;

const SYSTEM = `You look at a photo of an existing room in an Indian home and suggest which interior style suits it best.
- Judge the room as it is: its size, light, window and wall positions, and what is already there.
- Suggest up to three of the listed styles, best first, each with a score 0-100 and a short reason tied to what you can see.
- List practical changes for that style (flooring, ceiling, lighting, wardrobes, paint). Do not name brands or prices.
- If the photo is too dark, too close, or not a room, say so in notes and give low scores.`;

const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['roomType', 'roomDescription', 'photoQuality', 'suggestions', 'notes'],
  properties: {
    roomType: { type: 'string', enum: [...ROOMS] },
    roomDescription: { type: 'string' },
    photoQuality: { type: 'string', enum: ['good', 'usable', 'poor'] },
    suggestions: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['style', 'score', 'reason', 'changes'],
        properties: {
          style: { type: 'string', enum: [...STYLES] },
          score: { type: 'number' },
          reason: { type: 'string' },
          changes: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    notes: { type: 'array', items: { type: 'string' } },
  },
};

export async function POST(request: NextRequest) {
  const auth = await verifyAuthOptional(request);
  if (!rateLimit(getRateLimitKey(auth.userId, request) + ':roomstyle', 10, 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests. Please wait a minute.' }, { status: 429 });
  }
  try {
    const { imageDataUri } = await request.json();
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(imageDataUri ?? ''));
    if (!m) return NextResponse.json({ error: 'Please choose a JPG, PNG or WebP photo.' }, { status: 400 });
    if (m[2].length * 0.75 > 5 * 1024 * 1024) return NextResponse.json({ error: 'Photo too large (max 5 MB).' }, { status: 400 });
    if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'Service configuration error' }, { status: 500 });

    const client = new Anthropic();
    const msg = await client.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 2000,
      system: SYSTEM,
      output_config: { format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: m[1] as 'image/jpeg' | 'image/png' | 'image/webp', data: m[2] } },
        { type: 'text', text: 'Suggest the best interior styles for this room.' },
      ] }],
    });
    await logCost({ userId: auth.userId, action: 'room-style', step: 'suggest', provider: 'anthropic', model: 'claude-opus-5-5', usage: { inTok: msg.usage?.input_tokens, outTok: msg.usage?.output_tokens } });
    if (msg.stop_reason === 'refusal') return NextResponse.json({ error: 'This photo could not be read. Please try another photo of the room.' }, { status: 422 });
    const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    const data = JSON.parse(text);
    // limits the schema cannot state are applied here
    const suggestions = (Array.isArray(data.suggestions) ? data.suggestions : []).slice(0, 3)
      .map((s: any) => ({ ...s, changes: (Array.isArray(s.changes) ? s.changes : []).slice(0, 6) }));
    return NextResponse.json({ success: true, ...data, suggestions });
  } catch (e: any) {
    console.error('Room style failed:', e?.status, e?.message);
    return NextResponse.json({ error: 'Could not read this photo. Please try again.' }, { status: 500 });
  }
}
