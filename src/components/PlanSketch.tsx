'use client';

import React from 'react';
import type { Layout } from '../types';

/**
 * Computed floor plan — drawn directly from the locked planner geometry (no AI).
 * Every room size, opening position and offset shown here is the same data that feeds
 * the working drawings, structure, BBS and BOQ. Furniture and door swings are symbols only.
 */
const FT = 0.3048;
const FILL: Record<string, string> = {
  master_bedroom: '#e9f1fb', bedroom: '#f0f6fd', hall: '#fff6ea', dining: '#fbf1e4', kitchen: '#fbeee0',
  toilet: '#e3eef9', staircase: '#ececec', puja: '#fdf5d6', utility: '#e8f0f8', balcony: '#e8f3e8',
  store: '#f3f3f3', passage: '#fafafa', parking: '#f0f0f0', entrance: '#fff6ea', study: '#f2f0fb',
};
const LINE = '#6b7280';
const WHITE_TILE = '#ffffff';

interface Props { layout: Layout; facing: string; floorIndex?: number; compact?: boolean }
interface Box { x: number; y: number; w: number; h: number }

/** Furniture symbols, drawn in metres from the room's top-left corner (screen coordinates). */
function furniture(type: string, b: Box, s: number): React.ReactNode[] {
  const W = b.w / s, D = b.h / s;
  const at = (xm: number, ym: number) => ({ x: b.x + xm * s, y: b.y + ym * s });
  const box = (xm: number, ym: number, wm: number, hm: number, extra: Record<string, any> = {}, key?: string) => {
    const p = at(xm, ym);
    return <rect key={key ?? `${xm}-${ym}-${wm}-${hm}`} x={p.x} y={p.y} width={wm * s} height={hm * s} fill="none" stroke={LINE} strokeWidth={0.8} {...extra} />;
  };
  const dot = (xm: number, ym: number, rm: number, key: string, fill = 'none') => {
    const p = at(xm, ym);
    return <circle key={key} cx={p.x} cy={p.y} r={rm * s} fill={fill} stroke={LINE} strokeWidth={0.8} />;
  };
  const out: React.ReactNode[] = [];

  if (type === 'bedroom' || type === 'master_bedroom') {
    const bw = Math.min(type === 'master_bedroom' ? 1.8 : 1.5, W * 0.5);
    const bl = Math.min(2.0, D * 0.5);
    if (bw < 1 || bl < 1.4) return out;
    const bx = (W - bw) / 2;
    out.push(box(bx, 0.15, bw, bl, { fill: '#f7f4ee' }, 'bed'));
    out.push(box(bx, 0.15, bw, 0.14, { fill: '#9ca3af' }, 'head'));
    const pw = (bw - 0.36) / 2;
    out.push(box(bx + 0.12, 0.36, pw, 0.3, { fill: '#fff', rx: 4 }, 'p1'));
    out.push(box(bx + 0.24 + pw, 0.36, pw, 0.3, { fill: '#fff', rx: 4 }, 'p2'));
    if (bx > 0.55) {
      out.push(box(bx - 0.5, 0.15, 0.4, 0.4, {}, 'nt1'));
      out.push(box(bx + bw + 0.1, 0.15, 0.4, 0.4, {}, 'nt2'));
    }
  }

  if (type === 'hall') {
    if (W >= 2.8 && D >= 2.8) {
      const sw = Math.min(2.2, W * 0.55), sd = 0.9;
      const sx = W * 0.12, sy = D - sd - 0.15;
      out.push(box(sx, sy, sw, sd, { fill: '#ece7df' }, 'sofa'));
      out.push(box(sx, sy + sd - 0.22, sw, 0.22, { fill: '#d8d1c6' }, 'sofa-back'));
      out.push(box(W * 0.45, D * 0.42, 0.9, 0.6, {}, 'coffee'));
    }
    if (W >= 4.2 && D >= 3.6) {
      const tx = W - 1.9, ty = 0.9;
      out.push(box(tx, ty, 1.2, 0.9, { fill: '#f6f1e9' }, 'dtable'));
      out.push(box(tx + 0.35, ty - 0.5, 0.5, 0.42, {}, 'dc1'));
      out.push(box(tx + 0.35, ty + 0.98, 0.5, 0.42, {}, 'dc2'));
      out.push(box(tx - 0.5, ty + 0.24, 0.42, 0.42, {}, 'dc3'));
      out.push(box(tx + 1.28, ty + 0.24, 0.42, 0.42, {}, 'dc4'));
    }
  }

  if (type === 'dining') {
    if (W >= 2.2 && D >= 2.2) {
      const tw = Math.min(1.2, W * 0.6), td = 0.9;
      const tx = (W - tw) / 2, ty = (D - td) / 2;
      out.push(box(tx, ty, tw, td, { fill: '#f6f1e9' }, 'table'));
      out.push(box(tx + tw * 0.2, ty - 0.5, 0.45, 0.42, {}, 'c1'));
      out.push(box(tx + tw * 0.55, ty - 0.5, 0.45, 0.42, {}, 'c2'));
      out.push(box(tx + tw * 0.2, ty + td + 0.08, 0.45, 0.42, {}, 'c3'));
      out.push(box(tx + tw * 0.55, ty + td + 0.08, 0.45, 0.42, {}, 'c4'));
    }
  }

  if (type === 'kitchen') {
    if (W >= 1.8 && D >= 1.8) {
      out.push(box(0.08, 0.08, W - 0.16, 0.6, { fill: '#f3f4f6' }, 'counter'));
      out.push(dot(W * 0.35, 0.38, 0.14, 'sink'));
      for (let k = 0; k < 4; k++) out.push(dot(W * 0.65 + (k % 2) * 0.2, 0.3 + Math.floor(k / 2) * 0.2, 0.06, `hob${k}`, '#9ca3af'));
    }
  }

  if (type === 'toilet') {
    if (W >= 1.1 && D >= 1.5) {
      out.push(box(0.12, 0.12, 0.42, 0.3, { rx: 3 }, 'basin'));
      out.push(box(W - 0.5, D - 0.78, 0.42, 0.62, { rx: 6 }, 'wc'));
      out.push(box(W - 0.5, D - 0.82, 0.42, 0.14, { fill: '#e5e7eb' }, 'tank'));
    }
    if (W >= 1.5 && D >= 2.0) {
      out.push(box(W - 0.8, 0.1, 0.7, 0.7, {}, 'shower'));
      out.push(<line key="sh" x1={at(W - 0.8, 0.1).x} y1={at(W - 0.8, 0.1).y} x2={at(W - 0.1, 0.8).x} y2={at(W - 0.1, 0.8).y} stroke={LINE} strokeWidth={0.5} />);
    }
  }

  if (type === 'puja') {
    if (W >= 1.0 && D >= 1.0) {
      out.push(box(W / 2 - 0.3, D / 2 - 0.3, 0.6, 0.6, { fill: '#fff8df' }, 'platform'));
      out.push(dot(W / 2, D / 2, 0.08, 'diya', '#f59e0b'));
    }
  }

  if (type === 'balcony') {
    out.push(dot(0.25, 0.25, 0.18, 'pl1', '#86b58a'));
    out.push(dot(W - 0.25, 0.25, 0.18, 'pl2', '#86b58a'));
  }

  return out;
}

/** Door swing or window, drawn on the wall line. (x1,y1)-(x2,y2) is the opening on the wall. */
function openingSymbol(o: { id: string; type: string; main?: boolean; face: string }, x1: number, y1: number, x2: number, y2: number, s: number, roomBox: Box) {
  const isDoor = o.type === 'door';
  if (!isDoor) {
    return (
      <g key={o.id}>
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2563eb" strokeWidth={3} />
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff" strokeWidth={0.9} />
      </g>
    );
  }
  const len = Math.hypot(x2 - x1, y2 - y1);
  const leaf = o.main ? '#c2410c' : '#374151';
  const gap = <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={WHITE_TILE} strokeWidth={5} />;
  if (o.face === 'front' || o.face === 'rear') {
    // room lies above the front wall and below the rear wall
    const dir = o.face === 'front' ? -1 : 1;
    const hx = Math.min(x1, x2), hy = y1;
    const ex = hx, ey = hy + dir * len;
    const sweep = dir > 0 ? 1 : 0;
    return (
      <g key={o.id}>
        {gap}
        <line x1={hx} y1={hy} x2={ex} y2={ey} stroke={leaf} strokeWidth={o.main ? 2.2 : 1.4} />
        <path d={`M ${hx + len} ${hy} A ${len} ${len} 0 0 ${sweep} ${ex} ${ey}`} fill="none" stroke="#9ca3af" strokeWidth={0.7} strokeDasharray="2 2" />
      </g>
    );
  }
  // screen x runs opposite to app x, so the 'left' wall sits on the screen's right and its room lies to the left
  const dir = o.face === 'left' ? -1 : 1;
  const hy = Math.min(y1, y2), hx = x1;
  const ex = hx + dir * len, ey = hy;
  const sweep = dir > 0 ? 0 : 1;
  void roomBox; void s;
  return (
    <g key={o.id}>
      {gap}
      <line x1={hx} y1={hy} x2={ex} y2={ey} stroke={leaf} strokeWidth={o.main ? 2.2 : 1.4} />
      <path d={`M ${hx} ${hy + len} A ${len} ${len} 0 0 ${sweep} ${ex} ${ey}`} fill="none" stroke="#9ca3af" strokeWidth={0.7} strokeDasharray="2 2" />
    </g>
  );
}

export const PlanSketch: React.FC<Props> = ({ layout, facing, floorIndex, compact = false }) => {
  const floors = floorIndex === undefined ? layout.floors : layout.floors.filter((f) => f.floor === floorIndex);
  const pw = layout.plotWidthM, pd = layout.plotDepthM;
  const W = layout.buildableWidthM, D = layout.buildableDepthM;
  const off = layout.setbacks;
  const s = compact ? 22 : 36;
  const pad = 14, gap = 18, head = 18, road = 18, scaleBar = compact ? 0 : 22;
  const plotW = pw * s, plotD = pd * s;
  const totalW = pad * 2 + floors.length * plotW + (floors.length - 1) * gap;
  const totalH = pad * 2 + head + plotD + road + scaleBar + 4;
  const ops = layout.openingsSchedule?.openings ?? [];

  return (
    <svg viewBox={`0 0 ${totalW} ${totalH}`} width="100%" style={{ maxHeight: compact ? 340 : 620, background: '#fff' }} fontFamily="Helvetica, Arial, sans-serif" role="img" aria-label={`${layout.name} computed floor plan`}>
      {floors.map((f, i) => {
        const ox = pad + i * (plotW + gap), oy = pad + head;
        // Road at the bottom, viewed from outside: app x (left→right looking toward the road) is flipped on screen.
        const bx = (x: number, w: number) => ox + (off.right + (W - x - w)) * s;
        const by = (y: number, d: number) => oy + plotD - off.front * s - (y + d) * s;
        const byId = new Map(f.rooms.map((r) => [r.id, r]));
        return (
          <g key={f.floor}>
            <text x={ox} y={oy - 5} fontSize={11} fontWeight={700} fill="#c2410c">{f.floorLabel}</text>
            <rect x={ox} y={oy} width={plotW} height={plotD} fill="#f7f8f5" stroke="#9ca3af" />
            {f.rooms.map((r) => {
              const x = bx(r.x, r.width), y = by(r.y, r.depth), w = r.width * s, h = r.depth * s;
              const small = w < 2.7 * s || h < 2.2 * s;
              const fs0 = compact ? (small ? 5.5 : 7) : (small ? 8 : 10);
              const label = r.type === 'staircase' ? 'Stair' : r.name;
              const fs = Math.min(fs0, (w * 0.92) / Math.max(1, label.length * 0.58));
              // labels sit in a band at the top of each room; furniture and stair treads use the space below it
              const band = !compact && h > 3 * fs + 40 ? 3 * fs + 8 : 0;
              const ly = band ? y + fs + 3 : y + h / 2 - 1;
              const box: Box = { x, y: y + band, w, h: h - band };
              return (
                <g key={r.id}>
                  <rect x={x} y={y} width={w} height={h} fill={FILL[r.type] ?? '#ffffff'} stroke="#374151" strokeWidth={1.2} />
                  {r.type === 'staircase' && Array.from({ length: 7 }, (_, k) => (
                    <line key={k} x1={x + w * 0.25 + (k + 1) * (w * 0.7 / 8)} y1={box.y} x2={x + w * 0.25 + (k + 1) * (w * 0.7 / 8)} y2={box.y + box.h} stroke="#a3a3a3" strokeWidth={0.7} />
                  ))}
                  {!compact && r.type !== 'staircase' && furniture(r.type, box, s)}
                  <text x={x + w / 2} y={ly} textAnchor="middle" fontSize={fs} fontWeight={700} fill="#1f2937">{label}</text>
                  <text x={x + w / 2} y={ly + fs + 1} textAnchor="middle" fontSize={fs * 0.9} fill="#4b5563">
                    {small ? `${Math.round(r.width * 1000)}×${Math.round(r.depth * 1000)}` : `${Math.round(r.width * 1000)} × ${Math.round(r.depth * 1000)} mm`}
                  </text>
                  {!small && !compact && (
                    <text x={x + w / 2} y={ly + 2 * fs + 2} textAnchor="middle" fontSize={fs * 0.8} fill="#6b7280">{(r.width / FT).toFixed(1)}′ × {(r.depth / FT).toFixed(1)}′ · {(r.width * r.depth).toFixed(1)} m²</text>
                  )}
                </g>
              );
            })}
            {ops.filter((o) => (o.floor ?? 0) === f.floor && o.roomId && o.face && o.positionMm !== undefined).map((o) => {
              const r = byId.get(o.roomId!);
              if (!r) return null;
              const half = (o.widthMm / 1000) * s / 2;
              const p = o.positionMm! / 1000;
              let x1: number, y1: number, x2: number, y2: number;
              if (o.face === 'front' || o.face === 'rear') {
                const cx = bx(r.x + p, 0);
                const yy = o.face === 'front' ? by(r.y, 0) : by(r.y + r.depth, 0);
                x1 = cx - half; x2 = cx + half; y1 = y2 = yy;
              } else {
                const cy = by(r.y + p, 0);
                const xx = o.face === 'left' ? bx(r.x, 0) : bx(r.x + r.width, 0);
                y1 = cy - half; y2 = cy + half; x1 = x2 = xx;
              }
              if (compact) {
                const isDoor = o.type === 'door';
                return <line key={o.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke={isDoor ? (o.main ? '#c2410c' : '#ffffff') : o.type === 'window' ? '#2563eb' : '#60a5fa'} strokeWidth={isDoor ? 3.2 : 2.4} />;
              }
              return openingSymbol({ id: o.id, type: o.type, main: o.main, face: o.face! }, x1, y1, x2, y2, s, { x: 0, y: 0, w: 0, h: 0 });
            })}
            <rect x={bx(0, W)} y={by(0, D)} width={W * s} height={D * s} fill="none" stroke="#111827" strokeWidth={2.6} />
            <rect x={ox} y={oy + plotD + 3} width={plotW} height={road - 4} fill="#e5e7eb" />
            <text x={ox + plotW / 2} y={oy + plotD + road - 5} textAnchor="middle" fontSize={8} fill="#374151">ROAD ({facing.toUpperCase()})</text>
            {!compact && (
              <g>
                {[0, 1, 2, 3, 4].map((m) => (
                  <g key={m}>
                    <line x1={ox + m * s} y1={oy + plotD + road + 4} x2={ox + m * s} y2={oy + plotD + road + 9} stroke="#374151" strokeWidth={0.6} />
                    <text x={ox + m * s} y={oy + plotD + road + 18} textAnchor="middle" fontSize={7} fill="#4b5563">{m}</text>
                  </g>
                ))}
                <rect x={ox} y={oy + plotD + road + 4} width={s} height={3} fill="#374151" />
                <rect x={ox + 2 * s} y={oy + plotD + road + 4} width={s} height={3} fill="#374151" />
                <text x={ox + 5.4 * s} y={oy + plotD + road + 9} fontSize={7} fill="#4b5563">metres</text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
};
