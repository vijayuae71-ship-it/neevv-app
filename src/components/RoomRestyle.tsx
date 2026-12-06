'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { authFetch } from '@/utils/authFetch';
import { shrinkImage, fileToDataUri } from '@/utils/imageShrink';
import { STYLE_TEMPLATES } from '@/utils/interiorTemplates';
import { useAuth } from '@/hooks/useAuth';
import type { InteriorStyle } from '@/types';
import RazorpayPayment, { type Pack } from './RazorpayPayment';
import LeadForm from './LeadForm';
import SignInOptions from './SignInOptions';
import { RESTYLE_PARTS, partGroups, partsForRoom, type RestylePartKey, type RestyleParts } from '@/utils/restyleParts';

/** Beta limits. */
const MAX_ROOMS = 4, MAX_STYLES_PER_ROOM = 2;
const STYLES = Object.keys(STYLE_TEMPLATES) as InteriorStyle[];
const ROOM_TYPES = ['living', 'bedroom', 'master_bedroom', 'kitchen', 'dining', 'bathroom', 'study', 'puja', 'balcony', 'entrance'];
const RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9'];
const STEPS = ['Room', 'Photo', 'Style', 'Result'] as const;
const COST = { restyle: 15, walkthrough: 30 };
const MAX_PARTS = 5; // changes per picture: more than this keeps failing the view check

type Step = 'details' | 'photo' | 'style' | 'result';
const STEP_INDEX: Record<Step, number> = { details: 0, photo: 1, style: 2, result: 3 };

type Room = {
  id: string; name: string; type: string; widthFt: string; depthFt: string;
  step: Step;
  photoId?: string; aspect?: string;
  style?: InteriorStyle; suggested?: { style: InteriorStyle; reason: string }[];
  afters: { style: InteriorStyle; id: string }[];
  busy?: string | null; error?: string | null;
  /** the closest picture from a rejected try, shown for the customer to keep or discard (not charged until kept) */
  draft?: { id: string; note: string } | null;
  /** the parts the customer chose to change (countertop, cabinets, drawers, backsplash, floor) */
  parts?: RestyleParts;
};

type Wallet = { balance: number; signedIn: boolean; profileComplete: boolean; packs: Pack[] };
type Gate = 'signin_required' | 'profile_required' | 'buy_credits' | null;

const sizeOk = (v: string) => { const n = Number(v); return n >= 4 && n <= 40; };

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

/** Downloads one of the owner's private files as a local blob URL (the browser sends the login with it). */
async function privateBlob(id: string): Promise<Blob | null> {
  try {
    const res = await authFetch(`/api/room-photo?id=${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    return await res.blob();
  } catch { return null; }
}
async function privateUrl(id: string): Promise<string | null> {
  const b = await privateBlob(id);
  return b ? URL.createObjectURL(b) : null;
}

const Before: React.FC<{ before: string; after: string; aspect?: string }> = ({ before, after, aspect }) => {
  const [pos, setPos] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const ratio = aspect ? aspect.replace(':', ' / ') : '4 / 3';
  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect(); if (!r) return;
    setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <div
      ref={box}
      className="relative w-full overflow-hidden rounded-2xl border border-base-300 select-none touch-pan-y cursor-ew-resize"
      style={{ aspectRatio: ratio }}
      onPointerDown={e => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); move(e.clientX); }}
      onPointerMove={e => { if (e.buttons || e.pointerType === 'touch') move(e.clientX); }}
    >
      <img src={before} alt="Before" draggable={false} className="absolute inset-0 w-full h-full object-cover" />
      <img src={after} alt="After" draggable={false} className="absolute inset-0 w-full h-full object-cover" style={{ clipPath: `inset(0 0 0 ${pos}%)` }} />
      <span className="absolute left-3 top-3 text-[11px] font-semibold bg-black/55 backdrop-blur text-white rounded-full px-2.5 py-1">Before</span>
      <span className="absolute right-3 top-3 text-[11px] font-semibold bg-black/55 backdrop-blur text-white rounded-full px-2.5 py-1">After</span>
      <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.5)] pointer-events-none" style={{ left: `${pos}%` }}>
        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 left-1/2 h-9 w-9 rounded-full bg-white shadow-lg flex items-center justify-center text-gray-700 text-sm">⇆</div>
      </div>
      <input type="range" min={0} max={100} value={Math.round(pos)} onChange={e => setPos(Number(e.target.value))} className="sr-only" aria-label="Compare before and after" />
    </div>
  );
};

/** Shares the finished picture: the phone's share sheet (WhatsApp, Instagram...) where there is one, else a download. */
async function sharePicture(url: string, name: string): Promise<void> {
  const blob = await (await fetch(url)).blob();
  const file = new File([blob], `${name || 'my-room'}-neevv.${blob.type.includes('png') ? 'png' : 'jpg'}`, { type: blob.type });
  const text = 'My room, redesigned with neevv.in';
  const nav: any = navigator;
  if (nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file], title: 'My room on neevv', text }); return; } catch { return; } }
  const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
}

/** Records a slow push-in and pan over the picture, in the browser (no AI call, no credits). 8 seconds, 16:9. */
async function makeTourClip(picture: Blob, onProgress: (pct: number) => void): Promise<{ url: string; ext: string }> {
  if (typeof MediaRecorder === 'undefined') throw new Error('This browser cannot record the clip. Please try Chrome.');
  const bmp = await createImageBitmap(picture);
  const W = 1280, H = 720, SECONDS = 8, FPS = 30;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('This browser cannot record the clip.');
  const mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error('This browser cannot record the clip. Please try Chrome.');
  const rec = new MediaRecorder(canvas.captureStream(FPS), { mimeType: mime, videoBitsPerSecond: 4_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<void>(res => { rec.onstop = () => res(); });
  // "cover" fit: the picture fills the frame; a zoom from 1.0 to 1.18 and a slow drift to the right
  const cover = Math.max(W / bmp.width, H / bmp.height);
  const draw = (t: number) => {
    const e = t * t * (3 - 2 * t); // ease in and out
    const zoom = 1 + 0.18 * e;
    const dw = bmp.width * cover * zoom, dh = bmp.height * cover * zoom;
    const spareX = dw - W, spareY = dh - H;
    const x = -(spareX * (0.5 + 0.35 * (e - 0.5)));
    const y = -(spareY * 0.5);
    ctx.drawImage(bmp, x, y, dw, dh);
  };
  draw(0);
  rec.start();
  const start = performance.now();
  await new Promise<void>(resolve => {
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / (SECONDS * 1000));
      draw(t); onProgress(Math.round(t * 100));
      if (t < 1) requestAnimationFrame(tick); else resolve();
    };
    requestAnimationFrame(tick);
  });
  rec.stop();
  await done;
  bmp.close?.();
  const type = mime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
  return { url: URL.createObjectURL(new Blob(chunks, { type })), ext: type === 'video/mp4' ? 'mp4' : 'webm' };
}

/** A free room tour: a slow camera move over one restyled picture, made in the browser. */
const Walkthrough: React.FC<{ pictureId: string }> = ({ pictureId }) => {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clip, setClip] = useState<{ url: string; ext: string } | null>(null);
  const run = async () => {
    setClip(null); setBusy(true); setStatus('Loading the picture…');
    try {
      const pic = await privateBlob(pictureId);
      if (!pic) throw new Error('Could not load the picture. Please restyle the room again.');
      setStatus('Making the tour… 0%');
      setClip(await makeTourClip(pic, pct => setStatus(`Making the tour… ${pct}%`)));
      setStatus(null);
    } catch (e: any) { setStatus(e?.message || 'Could not make the tour'); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <button className="btn btn-xs btn-outline" disabled={busy} onClick={run}>Room tour clip (free preview)</button>
      {status && <p className="text-xs opacity-70">{status}</p>}
      {clip && (
        <>
          <video src={clip.url} controls playsInline loop className="w-full rounded border border-base-300" />
          <a className="link text-xs" href={clip.url} download={`room-tour.${clip.ext}`}>Download the clip</a>
          <p className="text-xs opacity-60">A slow camera move over your picture. A full AI walkthrough is coming.</p>
        </>
      )}
    </div>
  );
};

/** The AI walkthrough (Gemini Omni), shown only when the server has it switched on. Credits are returned if the clip fails. */
const AiWalkthrough: React.FC<{ pictureId: string; onGate: (code: Gate, balance?: number) => void; onBalance: (b: number) => void }> = ({ pictureId, onGate, onBalance }) => {
  const [on, setOn] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clip, setClip] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    authFetch('/api/room-omni').then(r => r.json()).then(d => { if (live) setOn(!!d.enabled); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!on) return null;
  const run = async () => {
    setClip(null); setBusy(true); setStatus('Starting the clip…');
    try {
      const res = await authFetch('/api/room-omni', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photoId: pictureId }) });
      const d = await res.json();
      if (res.status === 402) { onGate(d.code, d.balance); throw new Error(d.error); }
      if (!res.ok || !d.success) throw new Error(d.error || 'Could not start the clip');
      if (d.cached) { const b = await privateBlob(d.id); if (!b) throw new Error('Could not load the clip'); setClip(URL.createObjectURL(b)); setStatus(null); return; }
      if (typeof d.balance === 'number') onBalance(d.balance);
      for (let i = 0; i < 40; i++) {
        setStatus(`Making the AI walkthrough… (${i * 10}s)`);
        await new Promise(r => setTimeout(r, 10000));
        const pr = await authFetch(`/api/room-omni?id=${encodeURIComponent(d.operation)}`);
        if ((pr.headers.get('content-type') || '').includes('video/mp4')) { setClip(URL.createObjectURL(await pr.blob())); setStatus(null); return; }
        const pd = await pr.json();
        if (pd.error) throw new Error(pd.error);
      }
      throw new Error('The clip is taking too long. Please check again later.');
    } catch (e: any) { setStatus(e?.message || 'Could not make the clip'); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      <button className="btn btn-xs btn-outline" disabled={busy} onClick={run}>AI walkthrough ({COST.walkthrough} credits, beta)</button>
      {status && <p className="text-xs opacity-70">{status}</p>}
      {clip && <video src={clip} controls playsInline className="w-full rounded border border-base-300" />}
    </div>
  );
};

export const RoomRestyle: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [gate, setGate] = useState<Gate>(null);
  const [gateBalance, setGateBalance] = useState<number | null>(null);
  const [loadedRooms, setLoadedRooms] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const signedIn = !!user && !user.isAnonymous;

  const refreshWallet = useCallback(async () => {
    try {
      const res = await authFetch('/api/profile');
      const d = await res.json();
      if (res.ok && d.success) setWallet({ balance: d.balance, signedIn: d.signedIn, profileComplete: !!d.profile, packs: d.packs });
    } catch { /* keep the last known balance */ }
  }, []);

  /** Loads the saved rooms once the customer is signed in, so a reload keeps their work. */
  useEffect(() => {
    if (authLoading) return;
    if (!signedIn) { setLoadedRooms(true); return; }
    refreshWallet();
    authFetch('/api/my-rooms').then(r => r.json()).then(d => {
      if (Array.isArray(d.rooms) && d.rooms.length) setRooms(d.rooms.map((r: any) => ({ ...r, afters: r.afters ?? [], busy: null, error: null, suggested: undefined })));
    }).catch(() => undefined).finally(() => setLoadedRooms(true));
  }, [authLoading, signedIn, refreshWallet]);

  /** Saves the room list after changes (photos are kept by id, never as data). */
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!loadedRooms || !signedIn) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const clean = rooms.map(({ busy, error, suggested, ...keep }) => keep);
      authFetch('/api/my-rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rooms: clean }) }).catch(() => undefined);
    }, 1200);
  }, [rooms, loadedRooms, signedIn]);

  const update = (id: string, patch: Partial<Room>) => setRooms(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)));
  const remove = (id: string) => setRooms(prev => prev.filter(r => r.id !== id));
  const add = () => setRooms(prev => [...prev, { id: `r${Date.now()}`, name: '', type: 'living', widthFt: '', depthFt: '', step: 'details', afters: [] }]);

  /** load any private image that is on screen and not yet downloaded */
  useEffect(() => {
    const need: string[] = [];
    for (const r of rooms) { if (r.photoId && !urls[r.photoId]) need.push(r.photoId); for (const a of r.afters) if (!urls[a.id]) need.push(a.id); if (r.draft && !urls[r.draft.id]) need.push(r.draft.id); }
    need.forEach(async id => { const u = await privateUrl(id); if (u) setUrls(prev => ({ ...prev, [id]: u })); });
  }, [rooms, urls]);

  /** the room photo as a data address, for the style check (after a reload it is read back from storage) */
  const photoDataUri = async (r: Room): Promise<string | null> => {
    if (!r.photoId) return null;
    const b = await privateBlob(r.photoId);
    return b ? fileToDataUri(b) : null;
  };

  const handleGate = (code: Gate, balance?: number) => { setGate(code); if (typeof balance === 'number') setGateBalance(balance); };
  const onBalance = (b: number) => setWallet(w => (w ? { ...w, balance: b } : w));

  const pickPhoto = async (r: Room, file: File | undefined) => {
    if (!file) return;
    update(r.id, { busy: 'Saving photo…', error: null });
    try {
      const dataUri = await fileToDataUri(await shrinkImage(file, 1600));
      const res = await authFetch('/api/room-photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageDataUri: dataUri }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not save the photo');
      const aspect = await nearestRatio(dataUri);
      update(r.id, { photoId: d.id, aspect, suggested: undefined, busy: null, step: 'style' });
    } catch (e: any) { update(r.id, { busy: null, error: e?.message || 'Could not save the photo' }); }
  };

  const suggest = async (r: Room) => {
    update(r.id, { busy: 'Looking at the room…', error: null });
    try {
      const uri = await photoDataUri(r);
      if (!uri) throw new Error('Please add the photo again.');
      const res = await authFetch('/api/room-style', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageDataUri: uri }) });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || 'Could not read the photo');
      update(r.id, { suggested: d.suggestions.map((s: any) => ({ style: s.style, reason: s.reason })), type: d.roomType ?? r.type, busy: null });
    } catch (e: any) { update(r.id, { busy: null, error: e?.message || 'Could not read the photo' }); }
  };

  const restyle = async (r: Room) => {
    if (!r.photoId || !r.style) return;
    if (r.afters.filter(a => a.style !== r.style).length >= MAX_STYLES_PER_ROOM) { update(r.id, { error: `Beta limit: ${MAX_STYLES_PER_ROOM} styles per room.` }); return; }
    update(r.id, { busy: 'Making the new look. This takes one to two minutes…', error: null, draft: null });
    try {
      // one try per request (the web host cuts a long request off); the server says "retry" with what was wrong
      const MAX_TRIES = 3;
      let note = '';
      let layout = '';
      let d: any = null;
      for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
        if (attempt > 1) update(r.id, { busy: `Checking the view and trying again (${attempt} of ${MAX_TRIES})…` });
        const res = await authFetch('/api/room-restyle', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photoId: r.photoId, style: r.style, roomName: r.name, roomType: r.type, widthFt: r.widthFt, depthFt: r.depthFt, aspectRatio: r.aspect, parts: partsForRoom(r.type, r.parts), attempt, retryNote: note, layout }) });
        const raw = await res.text();
        try { d = JSON.parse(raw); } catch { throw new Error('The server took too long to answer. Please try again.'); }
        if (res.status === 402) { handleGate(d.code, d.balance); throw new Error(d.error); }
        if (d.retry) { note = String(d.note ?? ''); layout = String(d.layout ?? layout); continue; }
        if (d.closest) { update(r.id, { busy: null, draft: { id: String(d.id), note: String(d.note ?? '') } }); return; }
        if (!res.ok || !d.success) throw new Error(d.error || 'Could not restyle this room');
        break;
      }
      if (!d?.success) throw new Error('The picture changed the room view, so it was not kept. You were not charged. Please try again, or try another style.');
      if (typeof d.balance === 'number') onBalance(d.balance);
      update(r.id, { busy: null, step: 'result', afters: [...r.afters.filter(a => a.style !== r.style), { style: r.style!, id: d.id }] });
    } catch (e: any) { update(r.id, { busy: null, error: e?.message || 'Could not restyle this room' }); }
  };

  /** the customer keeps the closest picture: this is when the credits are taken */
  const keepDraft = async (r: Room) => {
    if (!r.draft || !r.photoId || !r.style) return;
    update(r.id, { busy: 'Saving the picture…', error: null });
    try {
      const res = await authFetch('/api/room-restyle', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ photoId: r.photoId, style: r.style, roomName: r.name, roomType: r.type, widthFt: r.widthFt, depthFt: r.depthFt, aspectRatio: r.aspect, parts: partsForRoom(r.type, r.parts), keepDraft: r.draft.id }) });
      const d = await res.json();
      if (res.status === 402) { handleGate(d.code, d.balance); throw new Error(d.error); }
      if (!res.ok || !d.success) throw new Error(d.error || 'Could not save the picture');
      if (typeof d.balance === 'number') onBalance(d.balance);
      update(r.id, { busy: null, draft: null, step: 'result', afters: [...r.afters.filter(a => a.style !== r.style), { style: r.style, id: d.id }] });
    } catch (e: any) { update(r.id, { busy: null, error: e?.message || 'Could not save the picture' }); }
  };

  const StepBar: React.FC<{ step: Step }> = ({ step }) => (
    <ol className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {STEPS.map((label, i) => (
        <li key={label} className={i === STEP_INDEX[step] ? 'font-semibold text-blue-700' : i < STEP_INDEX[step] ? 'text-gray-500' : 'text-gray-400'}>
          {i + 1}. {label}
        </li>
      ))}
    </ol>
  );



  return (
    <div className="space-y-4 p-2 pr-14 md:pr-2 pb-28">
      <div>
        <h2 className="text-xl font-bold">Restyle my rooms</h2>
        <p className="text-sm opacity-70">Add a room, upload one wide photo, choose a style and see a before and after. The layout, windows and doors stay the same. This is an AI picture for the look only; check sizes and prices with your builder.</p>
      </div>

      {/* credits and sign-in */}
      {!signedIn ? (
        <div className="card bg-base-200"><div className="card-body p-4 space-y-2">
          <SignInOptions />
          <p className="text-xs opacity-70">Your rooms are saved to your account, so they stay after you reload.</p>
        </div></div>
      ) : wallet && (
        <div className="flex items-center justify-between text-sm">
          <span>Credits: <strong>{wallet.balance}</strong> <span className="opacity-60 text-xs">(picture {COST.restyle}, tour clip free)</span></span>
          {wallet.profileComplete && <button className="link text-xs" onClick={() => setGate(gate === 'buy_credits' ? null : 'buy_credits')}>Buy credits</button>}
        </div>
      )}

      {notice && <p className="text-sm text-green-800 bg-green-50 border border-green-200 rounded p-2">{notice}</p>}

      {gate && (
        <div className="card border border-amber-300 bg-amber-50"><div className="card-body p-4 space-y-3">
          {gate === 'signin_required' && <SignInOptions label="Sign in to get your free credits" onSignedIn={() => setGate(null)} />}
          {gate === 'profile_required' && (<>
            <p className="text-sm">You have used your free credits{gateBalance !== null ? ` (${gateBalance} left)` : ''}. Add your details to get more.</p>
            <LeadForm defaultEmail={user?.email} defaultMobile={user?.phoneNumber?.replace('+91', '')} onSaved={({ added, balance }) => {
              refreshWallet();
              if (added > 0) { setGate(null); setGateBalance(null); setNotice(`Thanks. ${added} beta credits have been added to your account.`); }
              else setGate('buy_credits');
              if (balance) onBalance(balance);
            }} />
          </>)}
          {gate === 'buy_credits' && (<>
            <p className="text-sm">Buy credits to make more pictures{gateBalance !== null ? ` (you have ${gateBalance})` : ''}.</p>
            {wallet?.packs?.length ? <RazorpayPayment packs={wallet.packs} onPaid={(b) => { onBalance(b); setGate(null); }} /> : <p className="text-xs">Loading…</p>}
          </>)}
        </div></div>
      )}

      {!loadedRooms && signedIn && <p className="text-xs opacity-60">Loading your rooms…</p>}

      {rooms.map((r, idx) => {
        const set = (step: Step) => update(r.id, { step, error: null });
        const used = r.afters.map(a => a.style);
        const styleFull = r.afters.length >= MAX_STYLES_PER_ROOM;
        return (
          <div key={r.id} className="card bg-base-200">
            <div className="card-body p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold">{r.name || `Room ${idx + 1}`}</h3>
                <button className="btn btn-xs btn-ghost text-red-600" onClick={() => remove(r.id)}><Trash2 size={14} /> Remove</button>
              </div>
              <StepBar step={r.step} />

              {r.step === 'details' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs col-span-2">Name<input className="input input-sm w-full" value={r.name} onChange={e => update(r.id, { name: e.target.value })} placeholder="e.g. Living" maxLength={40} /></label>
                    <label className="text-xs">Type<select className="select select-sm w-full" value={r.type} onChange={e => update(r.id, { type: e.target.value })}>{ROOM_TYPES.map(t => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}</select></label>
                    <div />
                    <label className="text-xs">Width (ft)<input type="number" min={4} max={40} className="input input-sm w-full" value={r.widthFt} onChange={e => update(r.id, { widthFt: e.target.value })} /></label>
                    <label className="text-xs">Depth (ft)<input type="number" min={4} max={40} className="input input-sm w-full" value={r.depthFt} onChange={e => update(r.id, { depthFt: e.target.value })} /></label>
                  </div>
                  <p className="text-xs opacity-70">Enter the size inside the walls, so the picture keeps the real proportions.</p>
                  <button className="btn btn-sm btn-primary w-full" disabled={!sizeOk(r.widthFt) || !sizeOk(r.depthFt)} onClick={() => set('photo')}>Next: add a photo</button>
                  {(!sizeOk(r.widthFt) || !sizeOk(r.depthFt)) && (r.widthFt || r.depthFt) && <p className="text-xs text-amber-800">Width and depth must be between 4 and 40 ft.</p>}
                </div>
              )}

              {r.step === 'photo' && (
                <div className="space-y-3">
                  <p className="text-sm font-medium">Add one wide photo of the room</p>
                  <ul className="list-disc pl-5 text-xs opacity-80 space-y-1">
                    <li>Stand in a corner so the whole room is in view.</li>
                    <li>Use daylight or the room lights on, not a dark photo.</li>
                    <li>Keep the ceiling in view and the windows and doors visible.</li>
                    <li>Take the photo with no people in it.</li>
                  </ul>
                  <label className="btn btn-sm btn-outline gap-2 cursor-pointer w-full">
                    <Camera size={14} /> {r.photoId ? 'Choose another photo' : 'Choose a photo'}
                    <input type="file" accept="image/*" className="hidden" disabled={!!r.busy} onChange={e => { pickPhoto(r, e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                  <div className="flex gap-2">
                    <button className="btn btn-sm btn-ghost" onClick={() => set('details')}>Back</button>
                    {r.photoId && <button className="btn btn-sm btn-primary flex-1" onClick={() => set('style')}>Next: choose a style</button>}
                  </div>
                </div>
              )}

              {r.step === 'style' && r.photoId && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    {urls[r.photoId] && <img src={urls[r.photoId]} alt="Room" className="w-24 h-16 object-cover rounded border border-base-300" />}
                    <div className="text-xs space-y-1">
                      <button className="link" onClick={() => set('photo')}>Change photo</button>
                      <div><button className="link" onClick={() => set('details')}>Edit room size</button></div>
                    </div>
                  </div>
                  <button className="btn btn-sm w-full" disabled={!!r.busy || styleFull} onClick={() => suggest(r)}><Sparkles size={14} /> Suggest styles</button>

                  {r.suggested && (
                    <div className="flex flex-wrap gap-2">
                      {r.suggested.map((s, i) => (
                        <button key={s.style} disabled={used.includes(s.style)} className={`btn btn-xs ${r.style === s.style ? 'btn-primary' : 'btn-outline'}`} onClick={() => update(r.id, { style: s.style })} title={s.reason}>
                          {i === 0 ? 'Best fit: ' : ''}{STYLE_TEMPLATES[s.style].styleName}
                        </button>
                      ))}
                    </div>
                  )}

                  <div>
                    <p className="text-xs font-semibold mb-1">All styles</p>
                    <div className="flex flex-wrap gap-2">
                      {STYLES.map(s => (
                        <button key={s} disabled={used.includes(s)} className={`btn btn-xs ${r.style === s ? 'btn-primary' : 'btn-ghost border border-base-300'}`} onClick={() => update(r.id, { style: s })}>{STYLE_TEMPLATES[s].styleName}</button>
                      ))}
                    </div>
                  </div>

                  <p className="text-xs opacity-70">{r.afters.length} of {MAX_STYLES_PER_ROOM} styles used for this room (beta).</p>
                  {styleFull && <p className="text-xs text-red-700">Both styles are used for this room. Start another room to try more.</p>}

                  {r.style && !styleFull && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold">Change parts (optional)</p>
                      <p className="text-xs opacity-70">Choose up to {MAX_PARTS} changes ({Object.values(partsForRoom(r.type, r.parts)).length} chosen). Fewer changes follow your photo more closely.</p>
                      {partGroups(r.type).map(g => {
                        const chosen = g.keys.filter(k => r.parts?.[k]).length;
                        return (
                          <details key={g.title} className="rounded border border-base-300 bg-base-100" open={chosen > 0}>
                            <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium flex justify-between">
                              <span>{g.title}</span><span className="text-xs opacity-60">{chosen ? `${chosen} chosen` : 'optional'}</span>
                            </summary>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 pt-1">
                              {g.keys.map(k => (
                                <label key={k} className="text-xs">{RESTYLE_PARTS[k].label}
                                  <select className="select select-sm w-full" value={r.parts?.[k] ?? ''}
                                    onChange={e => {
                                      const chosenNow = Object.keys(partsForRoom(r.type, r.parts)).filter(x => x !== k).length;
                                      if (e.target.value && chosenNow >= MAX_PARTS) { update(r.id, { error: `Choose up to ${MAX_PARTS} changes. Set one back to "Keep as in photo" first.` }); return; }
                                      update(r.id, { error: null, parts: { ...(r.parts ?? {}), [k]: e.target.value || undefined } });
                                    }}>
                                    <option value="">Keep as in photo</option>
                                    {RESTYLE_PARTS[k].options.map(o => <option key={o} value={o}>{o}</option>)}
                                  </select>
                                </label>
                              ))}
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  )}
                  {r.style && !styleFull && (
                    <button className="btn btn-sm btn-accent w-full" disabled={!!r.busy} onClick={() => restyle(r)}>
                      <Sparkles size={14} /> Make the new look: {STYLE_TEMPLATES[r.style].styleName} ({COST.restyle} credits)
                    </button>
                  )}
                  {r.afters.length > 0 && <button className="btn btn-sm btn-ghost w-full" onClick={() => set('result')}>Back to results</button>}
                </div>
              )}

              {r.busy && <div className="flex items-center gap-2 text-sm"><Loader2 size={14} className="animate-spin" /> {r.busy}</div>}
              {r.error && <p className="text-sm text-red-700">{r.error}</p>}

              {r.draft && r.photoId && (
                <div className="space-y-2 rounded border border-amber-300 bg-amber-50 p-2">
                  <p className="text-sm font-semibold">This is the closest picture we could make.</p>
                  <p className="text-xs">It may differ from your photo: {r.draft.note}</p>
                  {urls[r.photoId] && urls[r.draft.id] ? <Before before={urls[r.photoId]} after={urls[r.draft.id]} aspect={r.aspect} /> : <p className="text-xs opacity-60">Loading…</p>}
                  <div className="flex flex-wrap gap-2">
                    <button className="btn btn-sm btn-accent" disabled={!!r.busy} onClick={() => keepDraft(r)}>Keep it ({COST.restyle} credits)</button>
                    <button className="btn btn-sm btn-ghost" disabled={!!r.busy} onClick={() => update(r.id, { draft: null })}>Not this one, try again (free)</button>
                  </div>
                </div>
              )}

              {r.step === 'result' && r.photoId && (
                <div className="space-y-4">
                  {r.afters.length === 0 && <p className="text-xs opacity-70">No picture yet. Choose a style first.</p>}
                  {r.afters.map(a => (
                    <div key={a.id} className="space-y-2">
                      <p className="text-xs font-semibold">{STYLE_TEMPLATES[a.style].styleName}</p>
                      {urls[r.photoId!] && urls[a.id] ? <Before before={urls[r.photoId!]} after={urls[a.id]} aspect={r.aspect} /> : <p className="text-xs opacity-60">Loading…</p>}
                      {urls[a.id] && <button className="btn btn-sm btn-outline press" onClick={() => sharePicture(urls[a.id], r.name)}>Share this picture</button>}
                      <Walkthrough pictureId={a.id} />
                      <AiWalkthrough pictureId={a.id} onGate={handleGate} onBalance={onBalance} />
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    {!styleFull && <button className="btn btn-sm btn-outline" onClick={() => set('style')}>Try another style</button>}
                    <button className="btn btn-sm btn-ghost" onClick={() => set('details')}>Edit room size</button>
                  </div>
                  <p className="text-[11px] opacity-60">{r.afters.length} of {MAX_STYLES_PER_ROOM} styles used for this room (beta).</p>
                </div>
              )}
            </div>
          </div>
        );
      })}

      <button className="btn btn-outline btn-sm" onClick={add} disabled={rooms.length >= MAX_ROOMS}>
        <Plus size={14} /> Add a room {rooms.length >= MAX_ROOMS ? `(beta limit: ${MAX_ROOMS} rooms)` : ''}
      </button>
    </div>
  );
};

export default RoomRestyle;
