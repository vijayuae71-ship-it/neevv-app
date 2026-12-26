/** Line art for neevv studio's sheets: furniture outlines, people, trees and material marks. Drawing only; no sizes are decided here. */
type C = CanvasRenderingContext2D;
interface P { x: number; y: number }
export const ART = { line: '#5f7488', soft: '#9fb3c6', faint: '#cfdbe6', leaf: '#e6edf4', glass: '#dbe8f3', shade: 'rgba(44, 79, 120, 0.2)', deep: 'rgba(44, 79, 120, 0.34)', tint: '#f3f6f9' };

/** Traces an outline from the Layouts plan (M, L, h, v, a, z in millimetres) through `to`, which turns or scales it by `s`. */
export function tracePath(c: C, path: string, to: (x: number, y: number) => P, s: number): void {
  let x = 0, y = 0;
  c.beginPath();
  for (const [, op, rest] of path.matchAll(/([MLhvaz])([^MLhvaz]*)/g)) {
    const n = (rest.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (op === 'M' || op === 'L') { [x, y] = n; const p = to(x, y); if (op === 'M') c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); }
    else if (op === 'h' || op === 'v') { if (op === 'h') x += n[0]; else y += n[0]; const p = to(x, y); c.lineTo(p.x, p.y); }
    else if (op === 'a') { // half an ellipse; the first half draws the whole one
      if (n[5] > 0) { const m = to(x + n[5] / 2, y); c.moveTo(m.x + n[0] * s, m.y); c.ellipse(m.x, m.y, n[0] * s, n[1] * s, 0, 0, Math.PI * 2); }
      x += n[5]; y += n[6];
    } else c.closePath();
  }
}
/** A steady sequence of numbers from 0 to 1: the same drawing every time. */
const steady = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** A standing person, `h` px tall, feet at (x, y). */
export function person(c: C, x: number, y: number, h: number, flip = 1, fill = '#8fa5ba'): void {
  const X = (u: number) => x + flip * u * h, Y = (v: number) => y - v * h;
  c.save(); c.fillStyle = fill;
  c.beginPath(); c.ellipse(X(0.005), Y(0.935), h * 0.05, h * 0.063, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.moveTo(X(-0.03), Y(0.865));
  c.bezierCurveTo(X(-0.12), Y(0.85), X(-0.125), Y(0.8), X(-0.13), Y(0.7)); c.bezierCurveTo(X(-0.135), Y(0.6), X(-0.15), Y(0.54), X(-0.125), Y(0.47));
  c.lineTo(X(-0.095), Y(0.48)); c.lineTo(X(-0.085), Y(0.66)); c.lineTo(X(-0.09), Y(0.45));
  c.bezierCurveTo(X(-0.1), Y(0.3), X(-0.075), Y(0.15), X(-0.07), Y(0.03)); c.lineTo(X(-0.1), Y(0)); c.lineTo(X(-0.015), Y(0)); c.lineTo(X(-0.005), Y(0.4));
  c.lineTo(X(0.03), Y(0.03)); c.lineTo(X(0.03), Y(0)); c.lineTo(X(0.12), Y(0)); c.lineTo(X(0.085), Y(0.035));
  c.bezierCurveTo(X(0.09), Y(0.2), X(0.105), Y(0.32), X(0.09), Y(0.46)); c.lineTo(X(0.085), Y(0.66)); c.lineTo(X(0.1), Y(0.5)); c.lineTo(X(0.13), Y(0.49));
  c.bezierCurveTo(X(0.14), Y(0.6), X(0.135), Y(0.72), X(0.125), Y(0.79)); c.bezierCurveTo(X(0.115), Y(0.85), X(0.08), Y(0.855), X(0.035), Y(0.87));
  c.closePath(); c.fill(); c.restore();
}
/** A tree in outline, `h` px tall, foot at (x, y). */
export function tree(c: C, x: number, y: number, h: number, seed = 7): void {
  const r = steady(seed), cy = y - h * 0.64, rx = h * 0.27, ry = h * 0.35;
  c.save(); c.strokeStyle = ART.soft; c.fillStyle = ART.leaf; c.lineWidth = 0.7;
  // crown: leaf clusters of different sizes, the back ones first
  for (const [u, v, q] of [[-0.62, 0.35, 0.44], [0.6, 0.4, 0.46], [-0.36, -0.42, 0.5], [0.42, -0.36, 0.5], [0, -0.7, 0.42], [-0.08, 0.12, 0.66]]) {
    const cx = x + u * rx, my = cy + v * ry, n = 11, R0 = rx * q * 1.12, pts: P[] = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + r() * 0.3, k = 0.88 + r() * 0.22; return { x: cx + Math.cos(a) * R0 * k, y: my + Math.sin(a) * R0 * k * 0.92 }; });
    c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
    pts.forEach((p, i) => { const e = pts[(i + 1) % n], k = 1.3; c.quadraticCurveTo(cx + ((p.x + e.x) / 2 - cx) * k, my + ((p.y + e.y) / 2 - my) * k, e.x, e.y); });
    c.closePath(); c.fill(); c.stroke();
  }
  // trunk and branches
  c.beginPath(); for (const d of [-1, 1]) { c.moveTo(x + d * h * 0.017, y); c.quadraticCurveTo(x + d * h * 0.01, y - h * 0.2, x + d * h * 0.009, y - h * 0.4); }
  for (const [u, v] of [[-0.13, 0.62], [0.14, 0.6], [-0.07, 0.78], [0.08, 0.8], [0, 0.86]]) { c.moveTo(x, y - h * (v - 0.24)); c.quadraticCurveTo(x + u * h * 0.3, y - h * (v - 0.12), x + u * h, y - h * v); }
  c.stroke();
  c.lineWidth = 0.5; c.beginPath();
  for (let i = 0; i < 34; i++) { const a = r() * Math.PI * 2, k = Math.sqrt(r()) * 0.92, px = x + Math.cos(a) * rx * k, py = cy + Math.sin(a) * ry * k, q = h * (0.014 + r() * 0.014); c.moveTo(px - q, py); c.quadraticCurveTo(px, py - q * 1.5, px + q, py); }
  c.stroke(); c.restore();
}
/** A low planted row from x0 to x1 standing on y. */
export function shrubs(c: C, x0: number, x1: number, y: number, h: number, seed = 3): void {
  const r = steady(seed); c.save(); c.strokeStyle = ART.soft; c.fillStyle = ART.leaf; c.lineWidth = 0.7;
  for (let x = x0; x < x1 - h * 0.4;) { const w = Math.min(x1 - x, h * (0.8 + r() * 0.6)), t = h * (0.7 + r() * 0.3); c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x - w * 0.1, y - t * 1.2, x + w * 1.1, y - t * 1.2, x + w, y); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); for (const u of [0.3, 0.5, 0.7]) { c.moveTo(x + w * 0.5, y); c.quadraticCurveTo(x + w * (u * 0.6 + 0.2), y - t * 0.4, x + w * u, y - t * 0.68); } c.stroke(); x += w * 0.8; }
  c.restore();
}
/** Fine dots, for plain concrete and sand filling. */
export function dots(c: C, x: number, y: number, w: number, h: number, gap = 6, size = 0.7): void {
  if (w < 2 || h < 2) return;
  const r = steady(Math.round(x * 7 + y * 13 + w) % 9973 + 1); c.save(); c.fillStyle = ART.line; c.beginPath();
  for (let i = 0, n = Math.min(900, (w * h) / (gap * gap)); i < n; i++) { const px = x + 1 + r() * (w - 2), py = y + 1 + r() * (h - 2); c.moveTo(px + size, py); c.arc(px, py, size, 0, Math.PI * 2); }
  c.fill(); c.restore();
}
/** Groups of three strokes under a ground line: earth. */
export function earthMarks(c: C, x0: number, x1: number, y: number): void {
  c.save(); c.strokeStyle = ART.line; c.lineWidth = 0.7; c.beginPath();
  for (let x = x0 + 16; x < x1 - 4; x += 46) for (let i = 0; i < 3; i++) { c.moveTo(x + i * 6, y + 3); c.lineTo(x + i * 6 - 11, y + 14); }
  c.stroke(); c.restore();
}
