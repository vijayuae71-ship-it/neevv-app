'use client';

import React, { useEffect, useRef, useState } from 'react';
import { cleanName, cleanSignature, NAME_MAX, PAD, strokesPath, type SealedSignoff } from '@/utils/signoff';

export const Signature = ({ path, className = '' }: { path: string; className?: string }) => (
  <svg viewBox={`0 0 ${PAD.w} ${PAD.h}`} className={className} aria-hidden="true"><path d={path} fill="none" stroke="#17263A" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** The client's name and signature for one version. */
export default function SignoffForm({ token, no, statement, main, second, onSigned, onCancel }: { token: string; no: number; statement: string; main: string; second: string; onSigned: (s: SealedSignoff) => void; onCancel: () => void }) {
  const [name, setName] = useState(''), [agreed, setAgreed] = useState(false), [strokes, setStrokes] = useState<[number, number][][]>([]);
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const drawing = useRef<number | null>(null), nameBox = useRef<HTMLInputElement>(null);
  useEffect(() => { nameBox.current?.focus(); }, []);

  const at = (e: { clientX: number; clientY: number }, box: DOMRect): [number, number] => [
    Math.round(Math.max(0, Math.min(PAD.w, ((e.clientX - box.left) / box.width) * PAD.w))), Math.round(Math.max(0, Math.min(PAD.h, ((e.clientY - box.top) / box.height) * PAD.h))),
  ];
  function down(e: React.PointerEvent<SVGSVGElement>) {
    if (drawing.current !== null || busy) return;
    drawing.current = e.pointerId; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const p = at(e, e.currentTarget.getBoundingClientRect()); setErr(''); setStrokes((s) => [...s, [p]]);
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    if (drawing.current !== e.pointerId) return;
    const box = e.currentTarget.getBoundingClientRect(), fine = e.nativeEvent.getCoalescedEvents?.() ?? [], pts = (fine.length ? fine : [e.nativeEvent]).map((x) => at(x, box));
    setStrokes((s) => {
      const line = [...s[s.length - 1]];
      for (const p of pts) { const q = line[line.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 3) line.push(p); }
      return [...s.slice(0, -1), line];
    });
  }
  const up = (e: React.PointerEvent) => { if (drawing.current === e.pointerId) drawing.current = null; };

  async function send() {
    const signature = cleanSignature(strokesPath(strokes));
    if (!cleanName(name)) { setErr('Please write your full name.'); nameBox.current?.focus(); return; }
    if (!signature) { setErr(strokes.length ? 'That is very short. Please clear the box and sign again.' : 'Please sign in the box.'); return; }
    if (!agreed) { setErr('Please tick the box to say that you approve this version.'); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/share-sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, name, signature, agreed }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.signoff) { onSigned(d.signoff); return; }
      setErr(d.error || 'Your signature could not be saved. Please try again.');
    } catch { setErr('Your signature could not be saved. Check your connection and try again.'); }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <label className="font-bold">Your full name
        <input ref={nameBox} type="text" autoComplete="name" maxLength={NAME_MAX} value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} className="mt-2 block min-h-[54px] w-full rounded-none border-[1.5px] border-studio-ink bg-white px-3.5 text-lg font-normal" />
      </label>
      <div>
        <div className="flex items-end justify-between gap-3">
          <p id="pad-name" className="font-bold">Sign with your finger</p>
          {strokes.length > 0 && <button type="button" disabled={busy} onClick={() => setStrokes([])} className="min-h-11 font-semibold underline underline-offset-4">Clear</button>}
        </div>
        <svg role="img" aria-labelledby="pad-name" viewBox={`0 0 ${PAD.w} ${PAD.h}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="mt-2 block w-full cursor-crosshair select-none border-[1.5px] border-studio-ink bg-white" style={{ touchAction: 'none' }}>
          <path d={`M40 ${PAD.h - 50}H${PAD.w - 40}`} stroke="#c3cad3" strokeWidth={2} />
          <path d={strokesPath(strokes)} fill="none" stroke="#17263A" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <label className="flex gap-3 leading-normal">
        <input type="checkbox" checked={agreed} onChange={(e) => { setAgreed(e.target.checked); setErr(''); }} className="mt-0.5 h-6 w-6 shrink-0" />
        <span className="min-w-0 break-words">{statement}</span>
      </label>
      {err && <p role="alert" className="font-semibold text-[#9E2F22]">{err}</p>}
      <button type="button" className={main} disabled={busy} onClick={send}>{busy ? 'Saving…' : `Sign version ${no}`}</button>
      <button type="button" className={second} disabled={busy} onClick={onCancel}>Cancel</button>
    </div>
  );
}
