'use client';

import React, { useState } from 'react';
import { Camera, Loader2, Sparkles } from 'lucide-react';
import type { InteriorStyle } from '../types';
import { STYLE_TEMPLATES } from '../utils/interiorTemplates';
import { shrinkImage, fileToDataUri } from '@/utils/imageShrink';
import { useEdition } from '@/hooks/useEdition';
import { authFetch } from '@/utils/authFetch';

type Suggestion = { style: InteriorStyle; score: number; reason: string; changes: string[] };
type Result = { roomType: string; roomDescription: string; photoQuality: 'good' | 'usable' | 'poor'; suggestions: Suggestion[]; notes: string[] };

/** Upload a photo of an existing room; the app suggests the styles that suit it and the changes they need. */
export const RoomPhotoStyle: React.FC<{ onChoose: (style: InteriorStyle) => void; chosen: InteriorStyle | null }> = ({ onChoose, chosen }) => {
  const studio = useEdition() === 'architect';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const analyse = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Please choose a photo (JPG or PNG).'); return; }
    setBusy(true); setError(null); setResult(null);
    try {
      const imageDataUri = await fileToDataUri(await shrinkImage(file, 1600));
      const res = await authFetch('/api/room-style', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageDataUri }) });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not read this photo');
      setResult(data as Result);
    } catch (e: any) { setError(e?.message || 'Could not read this photo'); }
    finally { setBusy(false); }
  };

  return (
    <div className="card bg-base-200 mb-6">
      <div className="card-body p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {!studio && <Sparkles size={18} className="text-amber-600" />}
          <div className={studio ? 'hidden' : 'flex-1 min-w-[200px]'}>
            <h3 className="font-semibold">Have a photo of your room?</h3>
            <p className="text-xs opacity-70">Upload it and we will suggest the styles that suit this room, and what to change for each.</p>
          </div>
          <label className="btn btn-sm btn-outline gap-2 cursor-pointer">
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
            {busy ? 'Looking at your room…' : 'Upload room photo'}
            <input type="file" accept="image/*" className="hidden" disabled={busy} onChange={e => { analyse(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>

        {error && <p className="text-sm text-red-700">{error}</p>}

        {result && (
          <div className="space-y-3">
            <p className="text-sm"><span className="font-semibold">We see:</span> {result.roomDescription}</p>
            {result.photoQuality === 'poor' && (
              <p className="text-xs text-amber-800 bg-amber-50 rounded p-2">This photo is hard to read (dark, close-up or cropped). Suggestions may be less reliable. For best results, take a wide photo of the whole room in good light.</p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {result.suggestions.map((s, i) => (
                <div key={s.style} className={`rounded-lg border p-3 bg-base-100 ${chosen === s.style ? 'border-primary ring-2 ring-primary' : 'border-base-300'}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{i === 0 ? 'Best fit: ' : ''}{STYLE_TEMPLATES[s.style].styleName}</span>
                    <span className="badge badge-sm">{Math.round(s.score)}/100</span>
                  </div>
                  <p className="text-xs mt-1 opacity-80">{s.reason}</p>
                  <ul className="text-xs list-disc pl-4 mt-2 space-y-0.5">
                    {s.changes.map((c, ci) => <li key={ci}>{c}</li>)}
                  </ul>
                  <button className="btn btn-xs btn-primary mt-3" onClick={() => onChoose(s.style)}>Use this style</button>
                </div>
              ))}
            </div>
            {result.notes.length > 0 && <ul className="text-[11px] opacity-70 list-disc pl-4">{result.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            <p className="text-[11px] opacity-60">Suggestions are a starting point. Products, sizes and prices are chosen in the next steps.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default RoomPhotoStyle;
