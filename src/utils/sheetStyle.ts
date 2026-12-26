/**
 * How neevv studio's sheets look: navy and blue, the practice's logo in the title block, the road at the bottom
 * as on the Layouts screen, and no line through a word. neevv.in never sets a style, so its sheets are untouched.
 */
import type { DrawItem, ImageItem, Pt, Seg, TextItem, VectorSheet, VItem } from './vectorCanvas';
import type { SheetVersion } from './versions';
import { BRAND_LOGO_BASE64 } from './brand';

export interface SheetStyle { practice?: string; /** the architect's logo, a small PNG or JPG data image */ logo?: string; /** the version these sheets belong to */ version?: SheetVersion | null }
const LOGO_RATIO = 200 / 69;
let style: SheetStyle | null = null, ratio = LOGO_RATIO, picture: HTMLImageElement | null = null;

export const sheetStyle = (): SheetStyle | null => style;
export const sheetLogo = () => ({ href: style?.logo || BRAND_LOGO_BASE64, ratio });

export const loadImage = (href: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('The logo could not be read.')); i.src = href; });

/** Settles once the logo is ready to draw. A logo that cannot be read gives way to the neevv one. */
export async function setSheetStyle(next: SheetStyle | null): Promise<void> {
  style = next; ratio = LOGO_RATIO; picture = null;
  if (!next) return;
  try {
    const img = await loadImage(next.logo || BRAND_LOGO_BASE64);
    if (style !== next) return;
    picture = img; ratio = img.naturalWidth / Math.max(1, img.naturalHeight) || LOGO_RATIO;
  } catch { if (style === next && next.logo) await setSheetStyle({ ...next, logo: undefined }); }
}

/* ── colour ── */
const NAVY = [0x17, 0x26, 0x3a];
const FIXED: Record<string, string> = {
  '#4f6f52': '#405f7f', '#2e7d32': '#2b6ca3', '#8d8d8d': '#33475f', '#b5651d': '#17263a', '#2f5d8a': '#3f7fbf', '#956f4f': '#405f7f',
  '#8e44ad': '#2b6ca3', '#6a4c93': '#2b6ca3', '#4b9eb3': '#3f7fbf', '#2e7d8f': '#2b6ca3', '#2b7a99': '#2b6ca3',
};
export function studioColour(colour: string): string {
  const c = colour.trim().toLowerCase();
  if (FIXED[c]) return FIXED[c];
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c); if (!m) return colour;
  const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, grey = Math.max(r, g, b) - Math.min(r, g, b) < 40, blue = b >= g && g >= r && b - r > 8;
  if (blue || (!grey && lum < 0.7 && !(g > r && g > b))) return colour; // blues, and the red and brown that carry meaning
  const t = Math.max(0, Math.min(1, (lum - 0.2) / 0.8));
  const ink = t > 0.6 ? [0x10, 0x4c, 0x88] : NAVY; // light fills read as pale blue, not grey
  return '#' + ink.map((n) => Math.round(n + (255 - n) * t).toString(16).padStart(2, '0')).join('');
}
const WORDS: [RegExp, string][] = [
  [/purple dashes/, 'blue dashes'], [/^▬ switch board/, 'Solid box: switch board'], [/^━ cold supply (.*?)\s+━ hot supply \(red\)/, 'Blue line: cold supply $1   Red line: hot supply'], [/SVP ↓/, 'SVP'],
];

/* ── no line through a word ── */
interface Box { cx: number; cy: number; cos: number; sin: number; hw: number; hh: number; r: number }
function textBox(t: TextItem): Box {
  const cos = Math.cos(t.angle), sin = Math.sin(t.angle), dx = t.align === 'center' ? 0 : t.align === 'right' || t.align === 'end' ? -t.width / 2 : t.width / 2;
  const hw = t.width / 2 + 2.5, hh = t.size * 0.42 + 1.5;
  return { cx: t.x + dx * cos, cy: t.y + dx * sin, cos, sin, hw, hh, r: Math.hypot(hw, hh) };
}
/** The part of a line (0 to 1) that lies inside a word's box. */
export function hidden(a: Pt, b: Pt, o: Box): [number, number] | null {
  const lx = (p: Pt) => (p.x - o.cx) * o.cos + (p.y - o.cy) * o.sin, ly = (p: Pt) => -(p.x - o.cx) * o.sin + (p.y - o.cy) * o.cos;
  let t0 = 0, t1 = 1;
  for (const [p, q, h] of [[lx(a), lx(b), o.hw], [ly(a), ly(b), o.hh]]) {
    const d = q - p;
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) >= h) return null; continue; }
    const u = (-h - p) / d, v = (h - p) / d;
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
  }
  return t1 - t0 > 1e-6 ? [t0, t1] : null;
}
export function strokeLines(segs: Seg[]): Pt[][] {
  const out: Pt[][] = []; let run: Pt[] = [], from: Pt | null = null;
  const end = () => { if (run.length > 1) out.push(run); run = []; };
  for (const s of segs) {
    if (s.t === 'M') { end(); run = [s.p]; from = s.p; }
    else if (s.t === 'L') run.push(s.p);
    else if (s.t === 'Z') { if (from) run.push(from); end(); if (from) run = [from]; }
    else {
      const a = run[run.length - 1] ?? s.c1, n = Math.max(6, Math.min(40, Math.ceil(Math.hypot(s.p.x - a.x, s.p.y - a.y) / 5)));
      for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; run.push({ x: u * u * u * a.x + 3 * u * u * t * s.c1.x + 3 * u * t * t * s.c2.x + t * t * t * s.p.x, y: u * u * u * a.y + 3 * u * u * t * s.c1.y + 3 * u * t * t * s.c2.y + t * t * t * s.p.y }); }
    }
  }
  end(); return out;
}
/** Cut walls stay whole: the words are placed clear of them instead. */
export const isWall = (d: DrawItem) => d.width >= 2.4 && !d.dash.length;
function breakAtWords(items: VItem[]): VItem[] {
  const words = items.filter((i): i is TextItem => i.kind === 'text' && !!i.text.trim()).map(textBox);
  return items.map((it) => {
    if (it.kind !== 'stroke' || isWall(it)) return it;
    const lines = strokeLines(it.segs);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const l of lines) for (const p of l) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const near = words.filter((o) => o.cx + o.r > x0 && o.cx - o.r < x1 && o.cy + o.r > y0 && o.cy - o.r < y1);
    if (!near.length) return it;
    const segs: Seg[] = []; let cut = false;
    for (const l of lines) for (let i = 1, joined = false; i < l.length; i++) {
      const a = l[i - 1], b = l[i], at = (t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      let t = 0;
      for (const [u, v] of near.map((o) => hidden(a, b, o)).filter((h): h is [number, number] => !!h).sort((p, q) => p[0] - q[0])) {
        cut = true;
        if (u > t + 1e-6) { if (!(joined && t === 0)) segs.push({ t: 'M', p: at(t) }); segs.push({ t: 'L', p: at(u) }); }
        t = Math.max(t, v); joined = false;
      }
      if (t < 1 - 1e-6) { if (!(joined && t === 0)) segs.push({ t: 'M', p: at(t) }); segs.push({ t: 'L', p: b }); joined = true; } else joined = false;
    }
    return cut ? { ...it, segs } : it;
  }).filter((it) => it.kind === 'text' || it.kind === 'image' || it.segs.length > 0);
}

export function finishSheet(sheet: VectorSheet): VectorSheet {
  const items = sheet.items.map((it): VItem => {
    // a see-through colour is kept as a colour and a transparency, which the PDF also understands
    const m = it.kind !== 'image' && /^rgba\((\d+), ?(\d+), ?(\d+), ?([\d.]+)\)$/.exec(it.color);
    return m ? { ...it, color: '#' + m.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, '0')).join(''), alpha: it.alpha * Number(m[4]) } as VItem : it;
  }).map((it): VItem => it.kind === 'image' ? it : it.kind === 'text'
    ? { ...it, color: studioColour(it.color), text: WORDS.reduce((t, [a, b]) => t.replace(a, b), it.text) } : { ...it, color: studioColour(it.color) });
  return { ...sheet, items: breakAtWords(items) };
}

/** The sheet as a picture for the screen: the same drawing that goes into the PDF. */
/** The part of a sheet that holds the drawing: without border, title strip and, on a plan, the notes at the right. */
export function drawingArea(sheet: VectorSheet, notesAtRight: boolean, x1 = notesAtRight ? 1405 : 2075): SheetArea {
  const box = (segs: Seg[]) => {
    const pts = segs.flatMap((s) => s.t === 'M' || s.t === 'L' ? [s.p] : s.t === 'C' ? [s.c1, s.c2, s.p] : []);
    return pts.length ? { l: Math.min(...pts.map((p) => p.x)), t: Math.min(...pts.map((p) => p.y)), r: Math.max(...pts.map((p) => p.x)), b: Math.max(...pts.map((p) => p.y)) } : null;
  };
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const it of sheet.items) {
    if (it.kind === 'image') continue;
    let q = it.kind === 'text' ? { l: it.x - it.size, t: it.y - it.size, r: it.x + it.size, b: it.y + it.size } : box(it.segs);
    if (it.kind === 'text' && Math.abs(it.angle) < 0.01) { const w = it.text.length * it.size * 0.64, from = it.align === 'center' ? it.x - w / 2 : it.align === 'right' ? it.x - w : it.x; q = { ...q!, l: from, r: from + w }; }
    for (const clip of it.clips) { const k = box(clip); if (q && k) q = { l: Math.max(q.l, k.l), t: Math.max(q.t, k.t), r: Math.min(q.r, k.r), b: Math.min(q.b, k.b) }; }
    if (!q || q.l > q.r || q.t > q.b || q.l < 30 || q.t < 112 || (it.kind === 'text' ? q.l > x1 || q.r > 2075 : q.r > x1) || q.b > (notesAtRight ? 1372 : 1455)) continue;
    if (q.l >= 1415 && q.t >= 1220) continue; // the title block
    l = Math.min(l, q.l); t = Math.min(t, q.t); r = Math.max(r, q.r); b = Math.max(b, q.b);
  }
  if (r <= l || b <= t) return { x: 0, y: 0, w: sheet.width, h: sheet.height };
  t = Math.max(108, t - 16);
  return { x: l - 16, y: t, w: r - l + 32, h: b + 16 - t };
}
export interface SheetArea { x: number; y: number; w: number; h: number }
export function paintSheet(sheet: VectorSheet, scale = 1, area: SheetArea = { x: 0, y: 0, w: sheet.width, h: sheet.height }): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = Math.round(area.w * scale); canvas.height = Math.round(area.h * scale);
  const c = canvas.getContext('2d'); if (!c) throw new Error('Unable to obtain Canvas 2D context.');
  c.scale(scale, scale); c.translate(-area.x, -area.y); c.lineJoin = 'round';
  const trace = (segs: Seg[]) => { c.beginPath(); for (const s of segs) { if (s.t === 'M') c.moveTo(s.p.x, s.p.y); else if (s.t === 'L') c.lineTo(s.p.x, s.p.y); else if (s.t === 'C') c.bezierCurveTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.p.x, s.p.y); else c.closePath(); } };
  for (const it of sheet.items) {
    c.save();
    if (it.kind === 'image') { if (picture && it.href === sheetLogo().href) c.drawImage(picture, it.x, it.y, it.w, it.h); c.restore(); continue; }
    for (const clip of it.clips) { trace(clip); c.clip(); }
    c.globalAlpha = it.alpha;
    if (it.kind === 'text') {
      c.translate(it.x, it.y); c.rotate(it.angle); c.fillStyle = it.color; c.font = `${it.bold ? '700 ' : ''}${it.size}px Arial, sans-serif`; c.textAlign = it.align; c.textBaseline = it.baseline; c.fillText(it.text, 0, 0);
    } else if (it.kind === 'fill') { trace(it.segs); c.fillStyle = it.color; c.fill(); }
    else { trace(it.segs); c.strokeStyle = it.color; c.lineWidth = it.width; c.lineCap = it.cap; c.setLineDash(it.dash); c.stroke(); }
    c.restore();
  }
  return canvas;
}
export type { ImageItem };
