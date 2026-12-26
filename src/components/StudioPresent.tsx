'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { AppStep, BOQ, Layout, ProjectRequirements } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { authFetch } from '@/utils/authFetch';
import { projectPricing } from '@/utils/studioPricing';
import { costParts, formatCostRange } from '@/utils/projectEstimate';
import { downloadBuildingBOQ } from '@/utils/boqExcel';
import { inWords } from '@/utils/layoutFacts';
import { NOTE_MAX } from '@/utils/clientNote';
import { FrameAction } from './StudioFrame';
import { cityToday, studioProjectName } from '@/utils/projectName';
import { FINISH, FloorPlans, ScreenTitle } from './StudioFields';
import ShareDialog from './ShareDialog';
import ClientReplyNote from './ClientReplyNote';
import type { ProjectReply } from '@/utils/clientReply';

interface Props {
  layout: Layout;
  requirements: ProjectRequirements;
  boq: BOQ;
  projectId: string | null;
  saving: boolean;
  /** true once the project, with the latest note, is saved */
  onSave: () => Promise<boolean>;
  onOpen: (step: AppStep) => void;
  note: string;
  onNote: (note: string) => void;
  /** opens the business details: name, logo and phone */
  onBusiness: () => void;
}

/** One screen to talk a client through: the chosen plan, what it costs, and a note to go with it. */
export default function StudioPresent({ layout, requirements: r, boq, projectId, saving, onSave, onOpen, note, onNote, onBusiness }: Props) {
  const { user, loading, signInWithGoogle } = useAuth();
  const [sharing, setSharing] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pro, setPro] = useState<{ businessName?: string; personName?: string; logo?: string } | null>(null);
  const signedIn = !!user && !user.isAnonymous;
  useEffect(() => {
    if (!signedIn) { setPro(null); return; }
    let here = true;
    authFetch('/api/pro-profile').then((x) => x.json()).then((d) => { if (here) setPro(d.pro ?? null); }).catch(() => undefined);
    return () => { here = false; };
  }, [signedIn]);

  const [reply, setReply] = useState<ProjectReply | null>(null);
  const [count, setCount] = useState(0); // versions sent so far
  useEffect(() => {
    if (!signedIn || !projectId) { setReply(null); setCount(0); return; }
    if (sharing) return; // read again when the links box closes
    let here = true;
    authFetch(`/api/share?projectId=${encodeURIComponent(projectId)}&versions=1`).then((x) => x.json()).then((d) => { if (here) setCount(d.versions?.length ?? 0); }).catch(() => undefined);
    authFetch('/api/share?replies=1').then((x) => x.json()).then((d) => { if (here && d.replies) setReply(d.replies.find((q: ProjectReply) => q.projectId === projectId) ?? null); }).catch(() => undefined);
    return () => { here = false; };
  }, [signedIn, projectId, sharing]);

  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = box.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 3}px`; } }, [note]);

  const name = studioProjectName(r);
  const floors = layout.floors.length, beds = r.bedroomsTotal ?? 0;
  const from = pro?.personName || pro?.businessName;

  async function send() {
    if (!signedIn) { signInWithGoogle().catch(() => undefined); return; }
    setSending(true); setFailed(false);
    const saved = await onSave(); // the link is a copy of the saved project, so the latest is saved first
    setSending(false);
    if (saved) setSharing(true); else setFailed(true);
  }
  const second = 'min-h-12 flex-1 basis-32 border-[1.5px] border-studio-brand px-3 text-base font-semibold hover:text-studio-brand';

  return (
    <div className="flex min-h-full flex-col text-[17px] leading-normal">
      <FrameAction cost={formatCostRange(boq.totalCost)} label={!signedIn ? 'Sign in to send' : sending || saving ? 'Saving…' : 'Send to client'} onClick={send} disabled={loading || sending || saving} />
      <ScreenTitle title={name} side={pro?.logo
        ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={pro.logo} alt={pro.businessName ? `${pro.businessName} logo` : 'Your logo'} className="h-[60px] max-w-[132px] object-contain" />
        : <button type="button" onClick={onBusiness} className="flex h-[60px] w-[132px] items-center justify-center border border-dashed border-studio-body text-sm text-studio-body hover:text-studio-brand">Add your logo</button>}>
        <p>{cityToday(r.city)}. {r.plotWidthFt} × {r.plotDepthFt} ft, {String(r.facing).toLowerCase()} facing, {beds} bedroom{beds === 1 ? '' : 's'} on {floors === 1 ? 'one floor' : `${inWords(floors)} floors`}.</p>
      </ScreenTitle>
      {(reply || count > 0) && (
        <div className="border-b border-studio-ink px-4 py-4 md:px-7">
          {reply && <ClientReplyNote reply={reply} />}
          {count > 0 && <button type="button" onClick={send} disabled={sending || saving} className="min-h-11 font-semibold underline underline-offset-4 hover:text-studio-brand">{count === 1 ? 'See version 1' : `See all ${count} versions`}</button>}
        </div>
      )}
      {failed && <p role="alert" className="border-b border-studio-ink px-4 py-3 font-semibold text-[#9E2F22] md:px-7">The project could not be saved, so nothing was sent. Check your connection and try again.</p>}
      <div className="flex flex-1 flex-col lg:flex-row">
        <section aria-label="Chosen plan" className="min-w-0 border-b border-studio-ink px-4 py-6 md:px-7 lg:flex-[2.2_1_460px] lg:border-b-0 lg:border-r">
          <FloorPlans layout={layout} facing={r.facing} />
          <p className="mt-5 border-t border-studio-line pt-3.5">{layout.builtUpAreaSqFt.toLocaleString('en-IN')} sq ft built-up, {FINISH[r.budget].toLowerCase()}.{r.vastuCompliance && ` Vastu ${layout.vastuScore}%.`}</p>
          <label className="mt-6 block font-bold">Your note to the client
            <textarea ref={box} rows={4} maxLength={NOTE_MAX} value={note} onChange={(e) => onNote(e.target.value)} aria-describedby="note-help"
              className="mt-2 block w-full resize-none rounded-none border-[1.5px] border-studio-ink bg-white px-3.5 py-3 text-lg font-normal leading-normal" />
          </label>
          <p id="note-help" className="mt-2 text-[15px] text-studio-body">{!note.trim() ? 'Optional. If you leave it empty, your client sees no note.'
            : from ? `Your client sees this from ${from}.` : signedIn ? 'Your client sees this with your name and logo, once you add them.' : 'Your client sees this on the page you send.'}
            {signedIn && note.trim() && !pro?.personName && <> <button type="button" onClick={onBusiness} className="min-h-6 underline underline-offset-4 hover:text-studio-brand">Add your name</button></>}</p>
          {note.trim() && <p className="mt-1 text-[15px] text-studio-body">Changed the note after sending? It goes out with the next version.</p>}
        </section>
        <section aria-label="Cost" className="flex min-w-0 flex-col px-4 py-6 md:px-7 lg:flex-[1_1_290px]">
          <h2 className="!text-[17px] font-bold !tracking-normal">What it should cost</h2>
          <p className="mb-4 mt-1 whitespace-nowrap text-[32px] font-extrabold leading-[1.15] tracking-[-0.03em]">{formatCostRange(boq.totalCost)}</p>
          <dl className="tabular-nums">
            {costParts(boq).map(({ label, percent }) => <div key={label} className="flex justify-between gap-3 border-t border-studio-line py-2"><dt>{label}</dt><dd className="font-bold">{percent}%</dd></div>)}
          </dl>
          <p className="mb-6 mt-3.5 text-[15px] text-studio-body">At {projectPricing(r).year} prices, give or take 10%. GST is extra.</p>
          <div className="mt-auto flex flex-wrap gap-2.5">
            <button type="button" className={second} onClick={() => downloadBuildingBOQ(boq)}>BOQ in Excel</button>
            <button type="button" className={second} onClick={() => onOpen('rates')}>Change rates</button>
          </div>
        </section>
      </div>
      {sharing && projectId && <ShareDialog projectId={projectId} projectName={name} onClose={() => setSharing(false)} />}
    </div>
  );
}
