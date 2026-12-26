'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { ShareSnapshot } from '@/utils/shareSnapshot';
import type { ClientReply } from '@/utils/clientReply';
import { versionDay, versionTime } from '@/utils/versions';
import { formatCostRange } from '@/utils/projectEstimate';
import { NOTE_MAX } from '@/utils/clientNote';
import { roomSizes, signStatement, type SealedSignoff } from '@/utils/signoff';
import { PlanSketch } from './PlanSketch';
import { FINISH } from './StudioFields';
import SignoffForm, { Signature } from './SignoffForm';
import ShareCompare from './ShareCompare';

const RULE = 'border-b border-studio-ink px-[22px]';
const MAIN = 'min-h-14 w-full bg-studio-brand px-4 text-lg font-bold text-white disabled:opacity-60';
const SECOND = 'min-h-[54px] w-full border-[1.5px] border-studio-brand px-4 text-lg font-semibold text-studio-ink disabled:opacity-60';

export interface ClientVersion { no: number; at: string; request: string; changes: string[]; /** the other versions the client can open, the latest first */ others: { no: number; at: string; token: string }[] }

/** What a client sees when their architect sends a plan: the note, the plan, the cost, and a place to answer. */
export default function StudioClientPage({ token, snapshot: s, reply: first, version: v, signoff: signedFirst }: { signoff: SealedSignoff | null; version: ClientVersion; token: string; snapshot: ShareSnapshot & { studio: NonNullable<ShareSnapshot['studio']> }; reply: ClientReply | null }) {
  const { layout, facing, finish, sqft } = s.studio;
  const [floor, setFloor] = useState(layout.floors[0]?.floor ?? 0);
  const [reply, setReply] = useState(first);
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState(first?.text ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [signoff, setSignoff] = useState(signedFirst);
  const [signing, setSigning] = useState(false);
  const [making, setMaking] = useState(false);
  const [sheetErr, setSheetErr] = useState('');
  const signedNote = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null), told = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (writing) box.current?.focus(); }, [writing]);

  const pro = s.pro, who = !pro || pro.role === 'Architect' ? 'Your architect' : pro.businessName;
  async function answer(kind: ClientReply['kind']) {
    if (kind === 'change' && !text.trim()) { setErr('Please write what you would like to change.'); box.current?.focus(); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/share-reply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, kind, text }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.reply) { setReply(d.reply); setText(d.reply.text || text); setWriting(false); setTimeout(() => told.current?.focus(), 0); }
      else setErr(d.error || 'Your answer could not be sent. Please try again.');
    } catch { setErr('Your answer could not be sent. Check your connection and try again.'); }
    setBusy(false);
  }
  async function sheet() {
    setMaking(true); setSheetErr('');
    try { await (await import('@/utils/signoffSheet')).downloadSignoff({ snapshot: s, no: v.no, at: v.at, request: v.request, changes: v.changes, signoff: signoff! }); }
    catch (e) { console.error('Sign-off sheet failed:', e); setSheetErr('The sign-off sheet could not be made. Please try again.'); }
    setMaking(false);
  }
  const said = signoff ? `I signed version ${v.no} of ${s.title}.` : !reply ? `I saw the plan you sent (${s.title}).` : reply.kind === 'yes' ? `About ${s.title}: yes, we like this one.` : `About ${s.title}, we'd like to change something: ${reply.text}`;
  const newer = v.others[0] && v.others[0].no > v.no ? v.others[0] : null, older = v.others.filter((o) => o.no < v.no);
  const link = 'inline-block min-h-6 font-semibold text-studio-ink underline underline-offset-4';

  return (
    <div className="studio-client min-h-screen bg-[#fcfcfa] text-lg leading-normal text-studio-ink" style={{ fontFamily: "'Inter Variable', system-ui, sans-serif" }}>
      <main className="mx-auto max-w-[560px]">
        {pro && (
          <div className={`${RULE} py-[18px]`}>
            {pro.logo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={pro.logo} alt={pro.businessName} className="h-12 max-w-[200px] object-contain object-left" /> : <b className="text-xl">{pro.businessName}</b>}
          </div>
        )}
        {newer && <p className={`${RULE} bg-[#e3ebf3] py-4`}><b>A newer version is ready.</b> <a className={link} href={`/s/${newer.token}`}>See version {newer.no}</a></p>}
        <div className={`${RULE} pb-6 pt-[26px]`}>
          <h1 className="studio-title break-words !text-[36px]">{s.title}</h1>
          <p className="mt-1.5 text-studio-body">Version {v.no}, {versionTime(v.at)}</p>
          {s.note && <>
            <p className="mt-4 whitespace-pre-line break-words">{s.note}</p>
            {pro && <p className="mt-2.5 font-semibold">{pro.personName || pro.businessName}</p>}
          </>}
        </div>
        {(v.request || v.changes.length > 0) && (
          <section aria-label="What is new" className={`${RULE} py-5`}>
            <h2 className="!text-[21px] font-bold">What is new in this version</h2>
            {v.request && <p className="mt-2 whitespace-pre-line break-words">Made for: “{v.request}”</p>}
            {v.changes.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5">{v.changes.map((c) => <li key={c}>{c}</li>)}</ul>}
          </section>
        )}
        <section aria-label="Plan" className={`${RULE} pb-[22px] pt-2.5`}>
          {layout.floors.length > 1 && (
            <div role="group" aria-label="Floor" className="flex flex-wrap gap-x-[30px] gap-y-1.5">
              {layout.floors.map((f) => {
                const on = f.floor === floor;
                return <button key={f.floor} type="button" aria-pressed={on} onClick={() => setFloor(f.floor)} className={`min-h-[46px] py-2 text-[21px] ${on ? 'font-bold text-studio-brand' : 'font-medium hover:text-studio-brand'}`}><span className={on ? 'studio-picked' : ''}>{f.floorLabel.charAt(0) + f.floorLabel.slice(1).toLowerCase()}</span></button>;
              })}
            </div>
          )}
          <div className="mt-2.5"><PlanSketch layout={layout} facing={facing} floorIndex={floor} bare /></div>
        </section>
        {s.pictures.length > 0 && (
          <section aria-label="Room pictures" className={`${RULE} space-y-5 py-5`}>
            {s.pictures.map((p) => (
              <figure key={p.id}>
                <ShareCompare before={`/api/share-image?t=${token}&id=${p.beforeId}`} after={`/api/share-image?t=${token}&id=${p.id}`} label={p.room} />
                <figcaption className="mt-2 text-base"><b>{p.room}</b>, {p.style}</figcaption>
              </figure>
            ))}
            <p className="text-[15px] text-studio-body">AI pictures that show a look. Real materials, colours and sizes will differ.</p>
          </section>
        )}
        {s.cost && (
          <section aria-label="Cost" className={`${RULE} py-5`}>
            <p className="text-studio-body">What it should cost</p>
            <p className="whitespace-nowrap text-[34px] font-extrabold leading-tight tracking-[-0.03em]">{formatCostRange(s.cost.total)}</p>
            <p className="mt-1.5 text-base text-studio-body">{sqft.toLocaleString('en-IN')} sq ft{FINISH[finish] ? ` with a ${FINISH[finish].toLowerCase()}` : ''}. The final cost depends on the detailed drawings and site rates.</p>
          </section>
        )}
        <section aria-label="Your answer" className="flex flex-col gap-3 p-[22px]">
          {reply && !writing && (
            <div className="py-2">
              <p ref={told} tabIndex={-1} role="status" className="font-bold outline-none">{who} has your answer.</p>
              <p className="mt-1 whitespace-pre-line break-words text-studio-body">{reply.kind === 'yes' ? 'You said: Yes, we like this one.' : `You wrote: “${reply.text}”`}</p>
            </div>
          )}
          {newer ? <p>This is an earlier version. To answer, <a className={link} href={`/s/${newer.token}`}>open version {newer.no}</a>.</p> : writing ? (<>
            <label className="font-bold">What would you like to change?
              <textarea ref={box} rows={5} maxLength={NOTE_MAX} value={text} onChange={(e) => { setText(e.target.value); setErr(''); }}
                className="mt-2 block w-full rounded-none border-[1.5px] border-studio-ink bg-white px-3.5 py-3 text-lg font-normal leading-normal" />
            </label>
            <button type="button" className={MAIN} disabled={busy} onClick={() => answer('change')}>{busy ? 'Sending…' : 'Send this'}</button>
            <button type="button" className={SECOND} disabled={busy} onClick={() => { setWriting(false); setErr(''); }}>Cancel</button>
          </>) : (<>
            {reply?.kind !== 'yes' && !signoff && <button type="button" className={reply ? SECOND : MAIN} disabled={busy} onClick={() => answer('yes')}>{busy ? 'Sending…' : 'Yes, we like this one'}</button>}
            <button type="button" className={SECOND} disabled={busy} onClick={() => setWriting(true)}>{reply?.kind === 'change' ? 'Change what you wrote' : "We'd like to change something"}</button>
          </>)}
          {err && <p role="alert" className="font-semibold text-[#9E2F22]">{err}</p>}
        </section>
        {(signoff || !newer) && !writing && (
          <section aria-label="Sign-off" className="flex flex-col gap-3 border-t border-studio-ink p-[22px]">
            {signoff ? (<>
              <h2 ref={signedNote} tabIndex={-1} className="!text-[21px] font-bold outline-none">Version {v.no} is signed</h2>
              <Signature path={signoff.signature} className="block w-full max-w-[260px]" />
              <p className="break-words"><b>{signoff.name}</b><br /><span className="text-studio-body">{versionTime(signoff.at)}</span></p>
              <button type="button" className={SECOND} disabled={making} onClick={sheet}>{making ? 'Preparing…' : 'Download the sign-off sheet'}</button>
              {sheetErr && <p role="alert" className="font-semibold text-[#9E2F22]">{sheetErr}</p>}
              <p className="text-base text-studio-body">{who} has the same sheet. A change after this is a new version, with a new signature.</p>
            </>) : (<>
              <h2 className="!text-[21px] font-bold">{signing ? `Sign version ${v.no}` : 'Ready to approve it?'}</h2>
              {signing && (
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 font-semibold underline underline-offset-4">See every room size</summary>
                  {roomSizes(layout).map((f) => (
                    <div key={f.floor} className="mt-2"><p className="font-bold">{f.label.charAt(0) + f.label.slice(1).toLowerCase()}, in mm</p>
                      <ul>{f.rooms.map((r) => <li key={r.id} className="flex justify-between gap-3 border-b border-studio-line py-1.5 text-base"><span>{r.name}</span><span className="whitespace-nowrap">{r.size}</span></li>)}</ul></div>
                  ))}
                </details>
              )}
              {signing ? <SignoffForm token={token} no={v.no} statement={signStatement(v.no, v.at, s.title, s.cost?.total ?? null)} main={MAIN} second={SECOND} onCancel={() => setSigning(false)}
                onSigned={(x) => { setSignoff(x); setSigning(false); setTimeout(() => signedNote.current?.focus(), 0); }} /> : (<>
                <p>Sign when you are happy with this version. You and {who.replace(/^Y/, 'y')} each get a copy.</p>
                <button type="button" className={SECOND} onClick={() => setSigning(true)}>Approve and sign version {v.no}</button>
              </>)}
            </>)}
          </section>
        )}
        <section aria-label="More" className="flex flex-col gap-3 border-t border-studio-ink p-[22px]">
          {pro?.phone && (
            <p className="mt-1 text-base text-studio-body">Rather talk? <a className={link} href={`https://wa.me/91${pro.phone}?text=${encodeURIComponent(said)}`}>WhatsApp</a> or <a className={link} href={`tel:+91${pro.phone}`}>call {pro.personName || pro.businessName}</a>.</p>
          )}
          {older.length > 0 && (
            <div className="mt-2"><p className="font-bold">Earlier versions</p><ul>{older.map((o) => <li key={o.token} className="mt-1.5"><a className={link} href={`/s/${o.token}`}>See version {o.no}</a>, {versionDay(o.at)}</li>)}</ul></div>
          )}
          <p className="mt-2 text-[15px] text-studio-body">This is an early plan to talk about, not one to build from. Made with neevv studio.</p>
        </section>
      </main>
    </div>
  );
}
