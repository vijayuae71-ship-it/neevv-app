'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Layout } from '../types';
import { useEdition } from '@/hooks/useEdition';
import { planFloor, textWidth, type Box } from '@/utils/planSketch';

/**
 * Computed floor plan, drawn from the locked planner geometry (no AI). The room sizes, doors and windows are the same data
 * that feeds the working drawings, structure, BBS and BOQ. compact: names only. bare: no floor name above it. sheet: dimensions, scale bar, north and road.
 */
interface Props { layout: Layout; facing: string; floorIndex?: number; compact?: boolean; sheet?: boolean; bare?: boolean }

const INK = '#17263A', SOFT = '#5B6B7D', FURN = '#8292A3';
const ROOM = { dry: '#FFFFFF', wet: '#E6EFF5', deck: '#F3F0E8' };
const FONT = 'Inter Variable, Inter, system-ui, sans-serif';
/** Which way north points on the page (degrees clockwise from up), when the road side is at the bottom. */
const NORTH: Record<string, number> = { north: 180, 'north-east': 135, east: 90, 'south-east': 45, south: 0, 'south-west': 315, west: 270, 'north-west': 225 };
const path = (list: Box[]) => list.map((b) => `M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}z`).join('');
/** The hole an opening leaves in its wall, a touch deeper than the wall so that no line is left. */
const cut = (list: { gap: Box }[]) => path(list.map(({ gap: g }) => (g.w > g.h ? { ...g, y: g.y - 6, h: g.h + 12 } : { ...g, x: g.x - 6, w: g.w + 12 })));
const inner = ({ gap: g }: { gap: Box }) => Math.min(g.w, g.h) < 200;

function Floor({ layout, facing, floor, label, bare, mode }: { layout: Layout; facing: string; floor: number; label: string; bare: boolean; mode: 'full' | 'compact' | 'sheet' }) {
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(mode === 'compact' ? 160 : 330);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width / 5) * 5; if (w > 0) setWidth(w); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sheet = mode === 'sheet';
  const W0 = layout.buildableWidthM * 1000, H0 = layout.buildableDepthM * 1000;
  // the margin for dimensions is a fixed share of the picture, so the text in it stays readable at any size
  const m = sheet ? Math.max(1300, W0 * 0.2) : 60, e = 60, foot = sheet ? m * 1.25 : e;
  const vw = W0 + m + e, vh = H0 + m + foot, px = width / vw;
  const studio = useEdition() === 'architect' || bare; // the client's page has no edition of its own
  const p = useMemo(() => planFloor(layout, floor, px, mode !== 'compact', studio), [layout, floor, px, mode, studio]);
  const { W, H } = p, f = (n: number) => n / px, small = Math.min(f(10), m * 0.2);
  const names = p.rooms.map((r) => `${r.name} ${r.clear.w} by ${r.clear.h}`).join(', ');

  const dims = (list: number[], across: boolean) => {
    const tiers = list.length > 2 ? [list, [0, across ? W : H]] : [list];
    return tiers.map((t, n) => {
      const d = -m * (0.36 + 0.36 * n), text = (a: number, b: number) => (textWidth(String(b - a)) * small < b - a ? b - a : '');
      return (
        <g key={n}>
          <path d={across ? `M${t[0]} ${d}H${t[t.length - 1]}` : `M${d} ${t[0]}V${t[t.length - 1]}`} stroke={SOFT} strokeWidth={14} />
          <path d={t.map((a) => (across ? `M${a} ${d + 110}V${d - 110}` : `M${d + 110} ${a}H${d - 110}`)).join('')} stroke={SOFT} strokeWidth={14} />
          <path d={t.map((a) => (across ? `M${a - 65} ${d + 65}l130 -130` : `M${d - 65} ${a + 65}l130 -130`)).join('')} stroke={INK} strokeWidth={34} />
          {t.slice(1).map((b, i) => { const c = (t[i] + b) / 2, q = d - 60 - small * 0.25; return <text key={b} x={across ? c : q} y={across ? q : c} transform={across ? undefined : `rotate(-90 ${q} ${c})`} textAnchor="middle" fontSize={small} fontWeight={500} fill={INK}>{text(t[i], b)}</text>; })}
        </g>
      );
    });
  };

  return (
    <figure className="m-0 min-w-0" style={{ flex: `1 1 ${mode === 'compact' ? 130 : 270}px`, maxWidth: Math.round((mode === 'compact' ? 340 : 600) * (vw / vh)) }}>
      {!bare && <figcaption className="mb-1 text-sm font-semibold" style={{ color: INK }}>{label}</figcaption>}
      <svg ref={ref} viewBox={`${-m} ${-m} ${vw} ${vh}`} className="block h-auto w-full" fill="none" fontFamily={FONT} role="img" aria-label={`${label} plan, sizes in mm. ${names}`}>
        {p.rooms.map((r) => <rect key={r.id} x={r.box.x} y={r.box.y} width={r.box.w} height={r.box.h} fill={ROOM[r.tone]} />)}
        <path d={p.planks} stroke="#D5CDBC" strokeWidth={16} />
        {p.furniture.map((q, i) => <path key={i} data-piece={q.kind} d={q.path} stroke={FURN} strokeWidth={24} fill="#fff" strokeLinejoin="round" />)}
        <path d={p.stairs} stroke={SOFT} strokeWidth={22} />
        <path d={path(p.niches)} stroke={FURN} strokeWidth={24} />
        {[[100, INK], [52, '#fff']].map(([w, c]) => <path key={c} d={p.parapet.map(([a, b, x, y]) => `M${a} ${b}L${x} ${y}`).join('')} stroke={c as string} strokeWidth={w} strokeLinecap="square" />)}
        <path d={path(p.inner)} fill={INK} />
        <path d={cut(p.doors.filter(inner))} fill="#fff" />
        <path d={path(p.outer)} fill={INK} />
        <path d={cut([...p.doors.filter((d) => !inner(d)), ...p.windows])} fill="#fff" />
        <path stroke={INK} strokeWidth={20} d={p.windows.map(({ gap: g, across }) => [0.06, 0.5, 0.94].map((k) => (across === 'h' ? `M${g.x} ${g.y + g.h * k}h${g.w}` : `M${g.x + g.w * k} ${g.y}v${g.h}`)).join('')).join('')} />
        <path stroke={INK} strokeWidth={26} d={p.doors.filter((d) => d.sliding).map(({ gap: g }) => (g.w > g.h
          ? `M${g.x} ${g.y + g.h / 2 - 24}h${g.w / 2 + 60}M${g.x + g.w / 2 - 60} ${g.y + g.h / 2 + 24}h${g.w / 2 + 60}`
          : `M${g.x + g.w / 2 - 24} ${g.y}v${g.h / 2 + 60}M${g.x + g.w / 2 + 24} ${g.y + g.h / 2 - 60}v${g.h / 2 + 60}`)).join('')} />
        {p.doors.filter((d) => d.swing).map((d) => (
          <g key={d.id}>
            <path d={`M${d.hinge.join(' ')}L${d.tip.join(' ')}`} stroke={INK} strokeWidth={42} />
            <path d={`M${d.tip.join(' ')}A${d.swing!.w > d.swing!.h ? d.swing!.w : d.swing!.h} ${Math.max(d.swing!.w, d.swing!.h)} 0 0 ${d.sweep} ${d.free.join(' ')}`} stroke={SOFT} strokeWidth={16} />
          </g>
        ))}
        {p.labels.map((l) => {
          const top = (l.turn ? l.y - l.box.w / 2 : l.box.y) + l.font * 0.92;
          return (
            <g key={l.roomId} data-room-label="" transform={l.turn ? `rotate(-90 ${l.x} ${l.y})` : undefined} textAnchor="middle" fill={INK}>
              {l.lines.map((t, i) => <text key={i} x={l.x} y={top + i * l.font * 1.15} fontSize={l.font} fontWeight={600}>{t}</text>)}
              {l.size && <text x={l.x} y={top + (l.lines.length * 1.15 - 0.05) * l.font} fontSize={l.font * 0.88} fill="#465567">{l.size}</text>}
            </g>
          );
        })}
        {sheet && (
          <g fill={INK}>
            {dims(p.dimX, true)}{dims(p.dimY, false)}
            <rect x={0} y={H + m * 0.16} width={W} height={m * 0.34} fill="#E8E3D8" />
            <text x={W / 2} y={H + m * 0.33 + small * 0.35} textAnchor="middle" fontSize={small} fontWeight={600}>Road ({facing.toLowerCase()})</text>
            <path d={path([0, 2000].map((x) => ({ x, y: H + m * 0.72, w: 1000, h: 100 })))} />
            <path d={path([{ x: 0, y: H + m * 0.72, w: 4000, h: 100 }])} fill="none" stroke={INK} strokeWidth={14} />
            {[0, 1, 2, 3, 4].map((n) => <text key={n} x={n * 1000} y={H + m * 0.72 + 140 + small} textAnchor={n ? 'middle' : 'start'} fontSize={small}>{n === 4 ? '4 m' : n}</text>)}
            {NORTH[facing.toLowerCase()] !== undefined && (() => {
              const a = NORTH[facing.toLowerCase()], r = m * 0.2, cx = W - m * 0.5, cy = H + m * 0.88, t = (a * Math.PI) / 180;
              return (<>
                <path d={`M0 ${-r}L${r * 0.55} ${r * 0.8}L0 ${r * 0.4}L${-r * 0.55} ${r * 0.8}z`} transform={`translate(${cx} ${cy}) rotate(${a})`} />
                <text x={cx + Math.sin(t) * (r + small * 0.7) - (a % 180 ? 0 : small * 1.3)} y={cy - (a % 180 ? Math.cos(t) * (r + small * 0.7) : 0) + small * 0.36} textAnchor="middle" fontSize={small} fontWeight={700}>N</text>
              </>);
            })()}
          </g>
        )}
      </svg>
    </figure>
  );
}

export const PlanSketch: React.FC<Props> = ({ layout, facing, floorIndex, compact = false, sheet = false, bare = false }) => (
  <div className="flex w-full flex-wrap items-start justify-center gap-x-5 gap-y-4 bg-white" data-plan="">
    {layout.floors.filter((f) => floorIndex === undefined || f.floor === floorIndex).map((f) => (
      <Floor key={f.floor} layout={layout} facing={facing} floor={f.floor} label={f.floorLabel} bare={bare} mode={sheet ? 'sheet' : compact ? 'compact' : 'full'} />
    ))}
  </div>
);
