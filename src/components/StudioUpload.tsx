'use client';

import React, { useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ROOM_TYPES, type ExtractedPlan, type ExtractedRoom } from '@/utils/uploadedPlan';
import StudioFrame, { FrameAction, type MenuLink } from './StudioFrame';
import { LineField, ScreenTitle } from './StudioFields';

export interface UploadFrame { links: MenuLink[]; onHome: () => void }
interface Props {
  frame: UploadFrame;
  step: 'upload' | 'analyzing' | 'review' | 'error';
  previewUrl: string | null;
  plan: ExtractedPlan | null;
  issues: string[];
  error: string;
  city: string;
  onCity: (v: string) => void;
  onFile: (f: File) => void;
  onRoom: (fi: number, ri: number, field: keyof ExtractedRoom, value: string | number) => void;
  onAdd: (fi: number) => void;
  onDelete: (fi: number, ri: number) => void;
  onRestart: () => void;
  onDone: () => void;
  /** the plan as it was read, to scale */
  picture: (fi: number) => React.ReactNode;
}
const SURE = { high: 'Sizes were written on the drawing.', medium: 'Some sizes were scaled from the drawing. Check them against your plan.', low: 'Many sizes were scaled from the drawing. Check all of them against your plan.' } as const;
const NUMBERS: [keyof ExtractedRoom, string][] = [['xFt', 'From left'], ['yFt', 'From road'], ['widthFt', 'Width'], ['depthFt', 'Depth']];
const CELL = 'h-11 w-full min-w-0 rounded-none border-0 border-b border-studio-line bg-transparent px-1 text-base text-studio-ink focus:border-studio-ink';

/** neevv studio: upload a drawing, check what was read, carry on. */
export default function StudioUpload({ frame, step, previewUrl, plan, issues, error, city, onCity, onFile, onRoom, onAdd, onDelete, onRestart, onDone, picture }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const checking = step === 'review' && !!plan;
  const pick = () => input.current?.click();
  const facts = plan ? [['Plot', `${plan.plotWidthFt} × ${plan.plotDepthFt} ft`], ['Road side', plan.facing], ['Floors', String(plan.floors.length)], ['Rooms', String(plan.floors.reduce((n, f) => n + f.rooms.length, 0))]] : [];
  return (
    <StudioFrame title="Upload a drawing" menu="Upload steps" links={frame.links} onHome={frame.onHome}
      items={[{ id: 'file', label: 'Your drawing', state: checking ? 'done' : 'current' }, { id: 'check', label: 'Check what was read', state: checking ? 'current' : 'locked' }]}
      onSelect={(id) => { if (id === 'file' && checking && window.confirm('Upload another drawing? Your corrections to this one will be lost.')) onRestart(); }}
      back={{ label: 'Home', go: frame.onHome }}>
      <div className="flex-1 overflow-y-auto">
        <input ref={input} type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
        {(step === 'upload' || step === 'error') && (<>
          <ScreenTitle title="Upload a drawing">Start from a plan you already have. You check every room before anything is drawn.</ScreenTitle>
          <div className="px-4 py-6 md:px-7">
            {step === 'error' && <p role="alert" className="mb-5 border-l-4 border-red-700 pl-3"><b>That did not work.</b> {error}</p>}
            <button type="button" onClick={pick} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
              className={`flex min-h-[220px] w-full flex-col items-center justify-center gap-1.5 border border-dashed border-studio-ink px-4 py-8 text-center hover:bg-blue-50 ${over ? 'bg-blue-50' : ''}`}>
              <span className="text-[21px] font-bold text-studio-brand underline underline-offset-4">Choose a file</span>
              <span className="hidden text-studio-body md:block">or drop it here</span>
              <span className="mt-2 text-[15px] text-studio-body">A photo of a sketch, a scanned PDF or a CAD screenshot</span>
              <span className="text-[15px] text-studio-body">JPG, PNG or WebP up to 5 MB, PDF up to 20 MB</span>
            </button>
          </div>
          <FrameAction label="Choose a file" onClick={pick} />
        </>)}
        {step === 'analyzing' && (<>
          <ScreenTitle title="Reading your drawing">Every room, door and window is read. This takes 1 to 3 minutes, so please keep this page open.</ScreenTitle>
          <div className="px-4 py-6 md:px-7">
            <p role="status" className="flex items-center gap-3 font-semibold"><Loader2 size={22} className="animate-spin text-studio-brand" aria-hidden />Reading</p>
            {previewUrl && <img src={previewUrl} alt="The drawing you uploaded" className="mt-5 max-h-[60vh] max-w-full border border-studio-line object-contain" />}
          </div>
        </>)}
        {checking && plan && (<>
          <ScreenTitle title="Check what was read">{SURE[plan.confidence as keyof typeof SURE] ?? SURE.medium}</ScreenTitle>
          <dl className="grid grid-cols-2 border-b border-studio-ink md:grid-cols-4">
            {facts.map(([k, x], i) => <div key={k} className={`border-studio-ink px-4 py-3 md:px-7 ${i % 2 ? '' : 'border-r'} ${i > 1 ? 'border-t md:border-t-0' : ''} ${i === 1 ? 'md:border-r' : ''}`}><dt className="text-sm text-studio-body">{k}</dt><dd className="font-bold">{x}</dd></div>)}
          </dl>
          {issues.length > 0 && <div role="alert" className="border-b border-studio-ink px-4 py-5 md:px-7"><p className="font-bold text-red-700">Fix these before you continue</p><ul className="mt-1 list-disc pl-5">{issues.map((t) => <li key={t}>{t}</li>)}</ul></div>}
          <div className="grid border-b border-studio-ink lg:grid-cols-2">
            {previewUrl && <section className="border-b border-studio-ink px-4 py-6 md:px-7 lg:border-b-0 lg:border-r"><h2 className="mb-3 !text-[17px] font-bold !tracking-normal">Your drawing</h2><img src={previewUrl} alt="The drawing you uploaded" className="max-h-[420px] w-full object-contain" /></section>}
            <section className="px-4 py-6 md:px-7">
              <div className="max-w-xs"><LineField label="City, for rates, soil and loads" value={city} placeholder="Bengaluru" onChange={(e) => onCity(e.target.value)} /></div>
              {plan.notes?.length > 0 && <><h2 className="mt-6 !text-[17px] font-bold !tracking-normal">Notes from the reading</h2><ul className="mt-1.5 list-disc space-y-1 pl-5 text-[15px] text-studio-body">{plan.notes.map((n) => <li key={n}>{n}</li>)}</ul></>}
            </section>
          </div>
          {plan.floors.map((floor, fi) => (
            <section key={fi} className="grid border-b border-studio-ink last:border-b-0 xl:grid-cols-[1fr_1.25fr]">
              <div className="min-w-0 border-b border-studio-ink px-4 py-6 md:px-7 xl:border-b-0 xl:border-r">
                <h2 className="mb-2 !text-[17px] font-bold !tracking-normal">{floor.floorLabel}, as read</h2>
                {picture(fi)}
                <p className="mt-2 text-[15px] text-studio-body">Road at the top. Brown lines are doors, blue lines are windows.</p>
              </div>
              <div className="min-w-0 px-4 py-6 md:px-7">
                <h2 className="!text-[17px] font-bold !tracking-normal">Rooms, in feet</h2>
                <ul>
                  {floor.rooms.map((room, ri) => (
                    <li key={ri} className="border-t border-studio-line py-2 first:border-t-0">
                      <div className="grid grid-cols-[1fr_8.5rem_auto] items-end gap-x-3">
                        <input aria-label="Room name" className={`${CELL} font-semibold`} value={room.name} onChange={(e) => onRoom(fi, ri, 'name', e.target.value)} />
                        <select aria-label={`Type of ${room.name}`} className={CELL} value={room.type} onChange={(e) => onRoom(fi, ri, 'type', e.target.value)}>{ROOM_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}</select>
                        <button type="button" aria-label={`Remove ${room.name}`} onClick={() => onDelete(fi, ri)} className="min-h-11 px-1 text-[15px] font-semibold text-red-700 underline underline-offset-4">Remove</button>
                      </div>
                      <div className="mt-1 grid grid-cols-4 gap-x-3">
                        {NUMBERS.map(([key, label]) => (
                          <label key={key} className="min-w-0 text-[13px] text-studio-body">{label}
                            <input type="number" inputMode="decimal" step={0.5} min={key === 'widthFt' || key === 'depthFt' ? 1 : 0} className={`${CELL} tabular-nums`} value={room[key] as number} onChange={(e) => onRoom(fi, ri, key, parseFloat(e.target.value) || 0)} />
                          </label>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={() => onAdd(fi)} className="mt-2 min-h-11 font-semibold underline underline-offset-4 hover:text-studio-brand">Add a room</button>
              </div>
            </section>
          ))}
          <FrameAction label="Draw the plan and cost" onClick={onDone} disabled={issues.length > 0} />
        </>)}
      </div>
    </StudioFrame>
  );
}
