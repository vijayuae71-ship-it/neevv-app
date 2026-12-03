'use client';

import React, { useEffect, useState } from 'react';
import { Camera, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { authFetch } from '@/utils/authFetch';
import { shrinkImage, fileToDataUri } from '@/utils/imageShrink';
import { STYLE_TEMPLATES } from '@/utils/interiorTemplates';
import type { InteriorStyle } from '@/types';

/** Beta limits (also enforced on the server by the daily render limit). */
const MAX_ROOMS = 4, MAX_STYLES_PER_ROOM = 2;
const STYLES = Object.keys(STYLE_TEMPLATES) as InteriorStyle[];
const ROOM_TYPES = ['living', 'bedroom', 'master_bedroom', 'kitchen', 'dining', 'bathroom', 'study', 'puja', 'balcony', 'entrance'];

type Room = {
  id: string; name: string; type: string; widthFt: string; depthFt: string;
  photoDataUri?: string; photoId?: string; aspect?: string;
  style?: InteriorStyle; suggested?: { style: InteriorStyle; reason: string }[];
  afters: { style: InteriorStyle; id: string }[];
  busy?: string | null; error?: string | null;
};

const RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
/** Nearest supported ratio to the photo, so the restyled picture keeps the same framing. */
function nearestRatio(dataUri: string): Promise<string | undefined> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const r = img.naturalWidth / img.naturalHeight;
      let best = RATIOS[0], diff = Infinity;
      for (const x of RATIOS) { const [a, b] = x.split(':').map(Number); const d = Math.abs(Math.log(r) - Math.log(a / b)); if (d < diff) { diff = d; best = x; } }
      resolve(best);
    };
    img.onerror = () => resolve(undefined);
    img.src = dataUri;
  });
}

/** Downloads one of the owner's private images as a local blob URL (the browser sends the login with it). */
async function privateUrl(id: string): Promise<string | null> {
  try {
    const res = await authFetch(`/api/room-photo?id=${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    return URL.createObjectURL(await res.blob());
  } catch { return null; }
}

const Before: React.FC<{ before: string; after: string; aspect?: string }> = ({ before, after, aspect }) => {
  const [pos, setPos] = useState(50);
  const ratio = aspect ? aspect.replace(':', ' / ') : '4 / 3';
  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-base-300 select-none" style={{ aspectRatio: ratio }}>
      <img src={before} alt="Before" className="absolute inset-0 w-full h-full object-cover" />
      <img src={after} alt="After" className="absolute inset-0 w-full h-full object-cover" style={{ clipPath: `inset(0 0 0 ${pos}%)` }} />
      <span className="absolute left-2 top-2 text-[11px] bg-black/60 text-white rounded px-2 py-0.5">Before</span>
      <span className="absolute right-2 top-2 text-[11px] bg-black/60 text-white rounded px-2 py-0.5">After</span>
      <input type="range" min={0} max={100} value={pos} onChange={e => setPos(Number(e.target.value))} className="absolute bottom-2 left-4 right-4 w-[calc(100%-2rem)]" aria-label="Compare before and after" />
    </div>
  );
};

/** Test: a short walkthrough clip made from one restyled picture (Veo 3.1). */
const Walkthrough: React.FC<{ pictureId: string }> = ({ pictureId }) => {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clip, setClip] = useState<string | null>(null);
  const run = async () => {
    setClip(null); setBusy(true); setStatus('Starting the clip…');
    try {
      const res = await authFetch('/api/room-walkthrough', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photoId: pictureId }) });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || 'Could not start the clip');
      for (let i = 0; i < 60; i++) {
        setStatus(`Making the clip… (${i * 10}s)`);
        await new Promise(r => setTimeout(r, 10000));
        const pr = await authFetch(`/api/room-walkthrough?op=${encodeURIComponent(d.operation)}`);
        const ct = pr.headers.get('content-type') || '';
        if (ct.includes('video/mp4')) { setClip(URL.createObjectURL(await pr.blob())); setStatus(null); setBusy(false); return; }
        const pd = await pr.json();
        if (pd.error) throw new Error(pd.error);
        if (pd.done) throw new Error('No clip was made.');
      }
      throw new Error('The clip is taking too long. Please try again later.');
    } catch (e: any) { setStatus(e?.message || 'Could not make the clip'); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <button className="btn btn-xs btn-outline" disabled={busy} onClick={run}>Make a walkthrough clip (test)</button>
      {status && <p className="text-xs opacity-70">{status}</p>}
      {clip && <video src={clip} controls playsInline className="w-full rounded border border-base-300" />}
    </div>
  );
};

export const RoomRestyle: React.FC = () => {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});

  const update = (id: string, patch: Partial<Room>) => setRooms(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)));
  const remove = (id: string) => setRooms(prev => prev.filter(r => r.id !== id));
  const add = () => setRooms(prev => [...prev, { id: `r${Date.now()}`, name: '', type: 'living', widthFt: '', depthFt: '', afters: [] }]);

  /** load any private image that is on screen and not yet downloaded */
  useEffect(() => {
    const need: string[] = [];
    for (const r of rooms) { if (r.photoId && !urls[r.photoId]) need.push(r.photoId); for (const a of r.afters) if (!urls[a.id]) need.push(a.id); }
    need.forEach(async id => { const u = await privateUrl(id); if (u) setUrls(prev => ({ ...prev, [id]: u })); });
  }, [rooms, urls]);

  const pickPhoto = async (r: Room, file: File | undefined) => {
    if (!file) return;
    update(r.id, { busy: 'Saving photo…', error: null });
    try {
      const dataUri = await fileToDataUri(await shrinkImage(file, 1600));
      const res = await authFetch('/api/room-photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageDataUri: dataUri }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not save the photo');
      const aspect = await nearestRatio(dataUri);
      update(r.id, { photoDataUri: dataUri, photoId: d.id, aspect, suggested: undefined, busy: null });
    } catch (e: any) { update(r.id, { busy: null, error: e?.message || 'Could not save the photo' }); }
  };

  const suggest = async (r: Room) => {
    if (!r.photoDataUri) return;
    update(r.id, { busy: 'Looking at the room…', error: null });
    try {
      const res = await authFetch('/api/room-style', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageDataUri: r.photoDataUri }) });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || 'Could not read the photo');
      update(r.id, { suggested: d.suggestions.map((s: any) => ({ style: s.style, reason: s.reason })), type: d.roomType ?? r.type, busy: null });
    } catch (e: any) { update(r.id, { busy: null, error: e?.message || 'Could not read the photo' }); }
  };

  const restyle = async (r: Room) => {
    if (!r.photoId || !r.style) return;
    if (r.afters.filter(a => a.style !== r.style).length >= MAX_STYLES_PER_ROOM) { update(r.id, { error: `Beta limit: ${MAX_STYLES_PER_ROOM} styles per room.` }); return; }
    update(r.id, { busy: 'Making the new look…', error: null });
    try {
      const res = await authFetch('/api/room-restyle', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId: r.photoId, style: r.style, roomName: r.name, roomType: r.type, widthFt: r.widthFt, depthFt: r.depthFt, aspectRatio: r.aspect }) });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || 'Could not restyle this room');
      update(r.id, { busy: null, afters: [...r.afters.filter(a => a.style !== r.style), { style: r.style!, id: d.id }] });
    } catch (e: any) { update(r.id, { busy: null, error: e?.message || 'Could not restyle this room' }); }
  };

  return (
    <div className="space-y-4 p-2">
      <div>
        <h2 className="text-xl font-bold">Restyle my rooms</h2>
        <p className="text-sm opacity-70">Add a room, enter its size inside the walls, and upload one wide photo of it. We suggest styles, and you see a before and after. The layout, windows and doors stay the same. This is an AI picture for the look only; check sizes and prices with your builder.</p>
      </div>

      {rooms.map((r, idx) => (
        <div key={r.id} className="card bg-base-200">
          <div className="card-body p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Room {idx + 1}</h3>
              <button className="btn btn-xs btn-ghost text-red-600" onClick={() => remove(r.id)}><Trash2 size={14} /> Remove</button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="text-xs">Name<input className="input input-sm w-full" value={r.name} onChange={e => update(r.id, { name: e.target.value })} placeholder="e.g. Living" maxLength={40} /></label>
              <label className="text-xs">Type<select className="select select-sm w-full" value={r.type} onChange={e => update(r.id, { type: e.target.value })}>{ROOM_TYPES.map(t => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}</select></label>
              <label className="text-xs">Width (ft)<input type="number" min={4} max={40} className="input input-sm w-full" value={r.widthFt} onChange={e => update(r.id, { widthFt: e.target.value })} /></label>
              <label className="text-xs">Depth (ft)<input type="number" min={4} max={40} className="input input-sm w-full" value={r.depthFt} onChange={e => update(r.id, { depthFt: e.target.value })} /></label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="btn btn-sm btn-outline gap-2 cursor-pointer">
                <Camera size={14} /> {r.photoId ? 'Change photo' : 'Upload a wide photo'}
                <input type="file" accept="image/*" className="hidden" disabled={!!r.busy} onChange={e => { pickPhoto(r, e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {r.photoDataUri && <img src={r.photoDataUri} alt="Room" className="w-20 h-14 object-cover rounded border border-base-300" />}
              {r.photoId && <button className="btn btn-sm" disabled={!!r.busy} onClick={() => suggest(r)}><Sparkles size={14} /> Suggest styles</button>}
            </div>

            {r.suggested && (
              <div className="flex flex-wrap gap-2">
                {r.suggested.map((s, i) => (
                  <button key={s.style} className={`btn btn-xs ${r.style === s.style ? 'btn-primary' : 'btn-outline'}`} onClick={() => update(r.id, { style: s.style })} title={s.reason}>
                    {i === 0 ? 'Best fit: ' : ''}{STYLE_TEMPLATES[s.style].styleName}
                  </button>
                ))}
              </div>
            )}
            {r.photoId && (
              <div className="flex flex-wrap gap-2">
                {STYLES.map(s => (
                  <button key={s} className={`btn btn-xs ${r.style === s ? 'btn-primary' : 'btn-ghost border border-base-300'}`} onClick={() => update(r.id, { style: s })}>{STYLE_TEMPLATES[s].styleName}</button>
                ))}
              </div>
            )}
            {r.photoId && r.style && (
              <button className="btn btn-sm btn-accent" disabled={!!r.busy || !r.widthFt || !r.depthFt} onClick={() => restyle(r)}>
                <Sparkles size={14} /> Make the new look: {STYLE_TEMPLATES[r.style].styleName}
              </button>
            )}
            {!r.photoId || !r.style ? null : (!r.widthFt || !r.depthFt) && <p className="text-xs text-amber-800">Enter the room size first, so the picture keeps the real proportions.</p>}

            {r.busy && <div className="flex items-center gap-2 text-sm"><Loader2 size={14} className="animate-spin" /> {r.busy}</div>}
            {r.error && <p className="text-sm text-red-700">{r.error}</p>}

            {r.photoId && r.afters.length > 0 && (
              <div className="space-y-2">
                {r.afters.map(a => (
                  <div key={a.id} className="space-y-1">
                    <p className="text-xs font-semibold">{STYLE_TEMPLATES[a.style].styleName}</p>
                    {urls[r.photoId!] && urls[a.id] ? <Before before={urls[r.photoId!]} after={urls[a.id]} aspect={r.aspect} /> : <p className="text-xs opacity-60">Loading…</p>}
                  </div>
                ))}
                {r.afters.map(a => <Walkthrough key={`w-${a.id}`} pictureId={a.id} />)}
                <p className="text-[11px] opacity-60">{r.afters.length} of {MAX_STYLES_PER_ROOM} styles used for this room (beta).</p>
              </div>
            )}
          </div>
        </div>
      ))}

      <button className="btn btn-outline btn-sm" onClick={add} disabled={rooms.length >= MAX_ROOMS}>
        <Plus size={14} /> Add a room {rooms.length >= MAX_ROOMS ? `(beta limit: ${MAX_ROOMS} rooms)` : ''}
      </button>
    </div>
  );
};

export default RoomRestyle;
