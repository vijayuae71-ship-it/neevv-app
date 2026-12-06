import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { verifyAuthOptional } from '@/lib/auth-middleware';
import { logCost } from '@/utils/costLog';
import { rateLimit, getRateLimitKey } from '@/utils/rateLimit';
import { checkAndIncrementUsage } from '@/utils/usageTracker';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  // 1. Authenticate (optional during beta — anonymous users get IP-based identity)
  const auth = await verifyAuthOptional(request);

  // 2. Rate limit (keyed on userId or anon IP hash)
  const rateLimitKey = getRateLimitKey(auth.userId, request);
  const limiter = rateLimit(rateLimitKey, 10, 60 * 1000); // 10 drawings per minute
  if (!limiter.allowed) {
    return NextResponse.json(
      { success: false, error: 'Rate limit exceeded. Please wait before generating more drawings.', resetIn: limiter.resetIn },
      { status: 429 }
    );
  }

  // 3. Usage quota check
  const usage = await checkAndIncrementUsage(auth.userId, 'drawings');
  if (!usage.allowed) {
    return NextResponse.json(
      { success: false, error: `Daily drawing limit reached (${usage.limit}/day). Try again tomorrow.`, remaining: 0 },
      { status: 429 }
    );
  }

  try {
    const { prompt, drawingType } = await request.json();

    if (!prompt) {
      return NextResponse.json({ success: false, error: 'Prompt is required' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error('GEMINI_API_KEY not configured');
      return NextResponse.json({ success: false, error: 'Service configuration error' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-image',
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        responseModalities: ['TEXT', 'IMAGE'],
      },
    });

    await logCost({ userId: auth.userId, action: 'drawing', step: 'image', provider: 'google', model: 'gemini-3.1-flash-image', usage: { inTok: response.usageMetadata?.promptTokenCount, images: response.candidates?.[0]?.content?.parts?.some((p: any) => p.inlineData) ? 1 : 0 } });
    if (!response.candidates?.[0]?.content?.parts) {
      return NextResponse.json({ success: false, error: 'No response from AI' }, { status: 500 });
    }

    const parts = response.candidates[0].content.parts;
    let imageDataUri = '';
    let textResponse = '';

    for (const part of parts) {
      if (part.inlineData) {
        const mimeType = part.inlineData.mimeType || 'image/png';
        imageDataUri = `data:${mimeType};base64,${part.inlineData.data}`;
      }
      if (part.text) {
        textResponse += part.text;
      }
    }

    if (!imageDataUri) {
      return NextResponse.json({ success: false, error: 'No image generated' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      imageDataUri,
      textResponse,
      drawingType,
      remaining: usage.remaining,
    });
  } catch (error: any) {
    console.error('Drawing generation error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to generate drawing', details: error.message },
      { status: 500 }
    );
  }
}
