import { getAdminDb } from '@/lib/firebase-admin';

/**
 * What each AI call costs us (server only). One row per call in `api_costs`, with the raw usage and an estimated cost.
 * The price table below is an ESTIMATE from public list prices: check it against the real bills and edit it here.
 * Rupee rate: set USD_INR on the service to change it.
 */
export const USD_INR = Number(process.env.USD_INR) || 88;

/** US dollars per million tokens (input, output). */
const TOKEN_USD: Record<string, [number, number]> = {
  'claude-opus-5-5': [5, 25],
  'claude-haiku-5-5': [1, 5],
};
/** gpt-image-1: text input, image input and image output, per million tokens. */
const OPENAI_USD = { text: 5, image: 10, out: 40 };
/** US dollars per picture made (list price, about 1K to 2K size). */
const IMAGE_USD: Record<string, number> = {
  'gemini-3-pro-image': 0.134,
  'gemini-3.1-flash-image': 0.04,
};
/** One AI clip. Not published yet: replace once the first bill shows the real figure. */
const CLIP_USD = Number(process.env.OMNI_CLIP_USD) || 0.5;

export type CostAction = 'restyle' | 'room-style' | 'plan-read' | 'drawing' | 'render' | 'walkthrough';
export type CostUsage = { inTok?: number; outTok?: number; textInTok?: number; imageInTok?: number; images?: number; clips?: number };

export function estimateUsd(model: string, u: CostUsage): number {
  if (TOKEN_USD[model]) return ((u.inTok ?? 0) * TOKEN_USD[model][0] + (u.outTok ?? 0) * TOKEN_USD[model][1]) / 1e6;
  if (model.startsWith('gpt-image')) return ((u.textInTok ?? 0) * OPENAI_USD.text + (u.imageInTok ?? 0) * OPENAI_USD.image + (u.outTok ?? 0) * OPENAI_USD.out) / 1e6;
  if (u.clips) return u.clips * CLIP_USD;
  if (IMAGE_USD[model] != null) return (u.images ?? 0) * IMAGE_USD[model] + ((u.inTok ?? 0) * 2) / 1e6;
  return 0;
}

/**
 * Records one call. Never throws and is not awaited by callers that are in a hurry: a logging failure must not break the customer's request.
 * `step` names the part of the action (e.g. "image", "view-check"); `ok` is false when the call gave nothing useful.
 */
export async function logCost(e: { userId: string; action: CostAction; step: string; provider: 'openai' | 'anthropic' | 'google'; model: string; usage: CostUsage; ok?: boolean }): Promise<void> {
  try {
    const usd = estimateUsd(e.model, e.usage);
    await getAdminDb().collection('api_costs').add({
      userId: e.userId, action: e.action, step: e.step, provider: e.provider, model: e.model,
      usage: e.usage, usd: Math.round(usd * 1e5) / 1e5, inr: Math.round(usd * USD_INR * 100) / 100,
      ok: e.ok !== false, at: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('Cost log failed:', err?.message);
  }
}
