import { formatCostRange } from './projectEstimate';
import { planFloor } from './planSketch';
import { versionTime } from './versions';
import type { Layout } from '../types';
import type { ShareSnapshot } from './shareSnapshot';

/**
 * neevv studio: a client signs one version of a plan. The record keeps the name, the signature, the time and the exact words agreed to.
 * It is written once and never changed: a change to the plan is a new version, which needs its own signature.
 */
export interface Signoff { no: number; name: string; /** pen strokes, as an SVG path on the pad */ signature: string; statement: string; at: string }
/** code: short fingerprint of everything that was signed. Empty when the record no longer matches it. */
export type SealedSignoff = Signoff & { code: string };
/** What the sign-off sheet is made from: the version as the client saw it, and the signature. */
export interface SignedVersion { snapshot: ShareSnapshot; no: number; at: string; request: string; changes: string[]; signoff: SealedSignoff }

export const PAD = { w: 600, h: 260 };
export const NAME_MAX = 80;
const INK_MAX = 30000;

export function cleanName(v: unknown): string {
  const name = (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  return (name.match(/\p{L}/gu) ?? []).length >= 2 ? name : '';
}
/** The strokes as they may be kept: whole numbers inside the pad, and long enough to be a signature and not a stray touch. */
export function cleanSignature(v: unknown): string {
  if (typeof v !== 'string' || v.length > INK_MAX || !/^(M\d{1,3} \d{1,3}(L\d{1,3} \d{1,3})+)+$/.test(v)) return '';
  let length = 0;
  for (const stroke of v.split('M').slice(1)) {
    const p = stroke.split('L').map((s) => s.split(' ').map(Number));
    if (p.some(([x, y]) => x > PAD.w || y > PAD.h)) return '';
    for (let i = 1; i < p.length; i++) length += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  }
  return length >= 80 ? v : '';
}
export const strokesPath = (strokes: [number, number][][]) => strokes.map((s) => 'M' + (s.length > 1 ? s : [s[0], s[0]]).map(([x, y]) => `${x} ${y}`).join('L')).join('');

/** The words the client agrees to. The page shows them and the server keeps them, both from here. */
export const signStatement = (no: number, at: string, title: string, cost: number | null) =>
  `I approve version ${no} of ${title}, sent on ${versionTime(at)}: the plan${cost ? `, the room sizes and the cost range of ${formatCostRange(cost)}` : ' and the room sizes'}. I understand that this is an early plan${cost ? ' and the cost is an estimate' : ''}, and that any change after this needs a new version and a new signature.`;

/** Every room with its clear size, floor by floor. On the plan a small room has no space for its size. */
export const roomSizes = (layout: Layout) => layout.floors.map((f) => ({ floor: f.floor, label: f.floorLabel, rooms: planFloor(layout, f.floor, 0.06).rooms.map((r) => ({ id: r.id, name: r.name, size: `${r.clear.w} × ${r.clear.h}` })) }));
