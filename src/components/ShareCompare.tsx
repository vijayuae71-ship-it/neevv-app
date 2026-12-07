'use client';

import React, { useRef, useState } from 'react';

/** Draggable before / after picture for the client page. */
export default function ShareCompare({ before, after, label }: { before: string; after: string; label: string }) {
  const [pos, setPos] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const move = (x: number) => { const r = box.current?.getBoundingClientRect(); if (r) setPos(Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100))); };
  return (
    <div ref={box} className="relative w-full overflow-hidden rounded-2xl select-none touch-pan-y cursor-ew-resize bg-gray-100" style={{ aspectRatio: '4 / 3' }}
      onPointerDown={e => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); move(e.clientX); }}
      onPointerMove={e => { if (e.buttons || e.pointerType === 'touch') move(e.clientX); }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={before} alt={`${label} before`} draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={after} alt={`${label} after`} draggable={false} className="absolute inset-0 h-full w-full object-cover" style={{ clipPath: `inset(0 0 0 ${pos}%)` }} />
      <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white">Before</span>
      <span className="absolute right-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white">After</span>
      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }}>
        <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-sm text-gray-700 shadow-lg">⇆</div>
      </div>
      <input type="range" min={0} max={100} value={Math.round(pos)} onChange={e => setPos(Number(e.target.value))} className="sr-only" aria-label={`Compare ${label} before and after`} />
    </div>
  );
}
