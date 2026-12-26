'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { authFetch } from '@/utils/authFetch';
import { NOTE_MAX } from '@/utils/clientNote';
import type { ClientReply } from '@/utils/clientReply';
import { versionTime, type NextVersion, type Version } from '@/utils/versions';

type Restyle = { id: string; roomName: string; style: string };
const LINK = 'min-h-11 font-semibold underline underline-offset-4 hover:text-studio-brand disabled:text-[#667080] disabled:no-underline';
const said = ({ kind, name }: ClientReply) => (kind === 'signed' ? `Signed by ${name}` : kind === 'yes' ? 'Your client liked this plan' : 'Your client asked for a change');

/** neevv studio: send the plan as the next version, and every version sent so far with what the client said about it. */
export default function StudioVersions({ projectId, projectName, onClose }: { projectId: string; projectName: string; onClose: () => void }) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [next, setNext] = useState<NextVersion | null>(null);
  const [request, setRequest] = useState('');
  const [restyles, setRestyles] = useState<Restyle[]>([]);
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState('');
  const [sent, setSent] = useState(0);

  const panel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await authFetch(`/api/share?projectId=${encodeURIComponent(projectId)}&versions=1&next=1`), d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setVersions(d.versions ?? []); setNext(d.next ?? null); setRequest(d.next?.request ?? '');
    } catch { setErr('The versions could not be loaded. Check your connection, then close this and open it again.'); }
  }, [projectId]);
  useEffect(() => {
    void load();
    authFetch('/api/my-account').then((r) => r.json()).then((d) => setRestyles((d.restyles ?? []).filter((x: any) => x.imageId && x.photoId))).catch(() => undefined);
  }, [load]);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [onClose]);

  async function send() {
    setBusy('send'); setErr('');
    try {
      const r = await authFetch('/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, restyleIds: pick, look: 'studio', request }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErr(d.error || 'The version could not be made. Please try again.'); else { setPick([]); await load(); setSent(d.no); panel.current?.scrollTo({ top: 0 }); }
    } catch { setErr('The version could not be made. Check your connection and try again.'); }
    setBusy('');
  }
  async function stop(v: Version) {
    if (!window.confirm(`Stop sharing version ${v.no}? Your client will no longer be able to open it. You keep the version${v.signed ? ', its drawings and the sign-off sheet' : ' and its drawings'}.`)) return;
    setErr('');
    const r = await authFetch('/api/share', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: v.token }) }).catch(() => null);
    if (!r?.ok) setErr('Sharing could not be stopped. Please try again.');
    void load();
  }
  const url = (v: Version) => `${window.location.origin}/s/${v.token}`;
  async function copy(v: Version) {
    try { await navigator.clipboard.writeText(url(v)); setCopied(v.token); setTimeout(() => setCopied(''), 1800); } catch { window.prompt('Copy this link', url(v)); }
  }
  async function signoff(v: Version) {
    setBusy(`sign${v.token}`); setErr('');
    try {
      const r = await authFetch(`/api/share?signoff=${v.token}`), d = await r.json();
      if (!r.ok) throw new Error(d.error);
      await (await import('@/utils/signoffSheet')).downloadSignoff(d.sheet);
    } catch (e) { console.error('Sign-off sheet failed:', e); setErr(`The sign-off sheet of version ${v.no} could not be made. Please try again.`); }
    setBusy('');
  }
  async function drawings(v: Version, kind: 'pdf' | 'dxf') {
    setBusy(kind + v.token); setErr('');
    try { await (await import('@/utils/versionDrawings')).downloadVersion(v.token, kind); } catch (e) { console.error('Version drawings failed:', e); setErr(`The drawings of version ${v.no} could not be made. Please try again.`); }
    setBusy('');
  }

  const last = versions?.[0], nothingNew = !!next?.same && !pick.length;
  return (
    <div role="dialog" aria-modal="true" aria-label="Send to client" onClick={onClose} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-3 text-studio-ink">
      <div ref={panel} onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-[560px] overflow-y-auto bg-[#fcfcfa] text-[17px] leading-normal">
        <div className="flex items-start justify-between gap-3 border-b border-studio-ink px-5 py-4">
          <div className="min-w-0"><h2 className="!text-[26px]">Send to client</h2><p className="mt-0.5 break-words text-studio-body">{projectName}</p></div>
          <button type="button" onClick={onClose} className={LINK}>Close</button>
        </div>
        {err && <p role="alert" className="border-b border-studio-ink px-5 py-3 font-semibold text-[#9E2F22]">{err}</p>}
        {!versions ? (!err && <p role="status" className="px-5 py-8 text-studio-body">Loading…</p>) : (<>
          {sent > 0 && nothingNew ? (
            <p role="status" className="border-b border-studio-ink px-5 py-4 font-bold">Version {sent} is ready. Send its link below.</p>
          ) : next && (
            <section aria-label={`Version ${next.no}`} className="border-b border-studio-ink px-5 py-5">
              {nothingNew ? <p>Nothing has changed since version {last!.no}, so its link below is up to date.</p> : (<>
                <h3 className="!text-[19px] font-bold">This will be version {next.no}</h3>
                {last?.signed && <p className="mt-1.5">Your client signed version {last.no}. This one needs a new signature.</p>}
                {last ? (<>
                  <p className="mt-2 text-studio-body">Changed since version {last.no}</p>
                  {next.changes.length > 0 ? <ul className="mt-1 list-disc space-y-1 pl-5">{next.changes.map((c) => <li key={c}>{c}</li>)}</ul> : <p className="mt-1">{next.same ? 'Only the pictures you add.' : 'Nothing in the plan or the cost range. The note or small details differ.'}</p>}
                  <label className="mt-4 block font-bold">What your client asked for
                    <textarea rows={3} maxLength={NOTE_MAX} value={request} onChange={(e) => setRequest(e.target.value)} aria-describedby="request-help" className="mt-2 block w-full rounded-none border-[1.5px] border-studio-ink bg-white px-3.5 py-3 text-lg font-normal leading-normal" />
                  </label>
                  <p id="request-help" className="mt-1.5 text-[15px] text-studio-body">Optional. Your client sees it with this version, and it is printed on the drawings.</p>
                </>) : <p className="mt-1.5 text-studio-body">Your client gets a page with your note, the plan and the cost, and can answer or sign there without an account.</p>}
              </>)}
              {restyles.length > 0 && (
                <fieldset className="mt-4">
                  <legend className="font-bold">Room pictures to add, up to 6</legend>
                  {restyles.map((r) => (
                    <label key={r.id} className="flex min-h-11 items-center gap-2.5">
                      <input type="checkbox" className="h-5 w-5" checked={pick.includes(r.id)} disabled={!pick.includes(r.id) && pick.length >= 6} onChange={(e) => setPick((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))} />
                      {r.roomName || 'Room'}, {r.style.replace(/_/g, ' ')}
                    </label>
                  ))}
                </fieldset>
              )}
              {!nothingNew && <button type="button" onClick={send} disabled={!!busy} className="mt-4 min-h-[52px] w-full bg-studio-brand px-4 text-lg font-bold text-white hover:bg-studio-ink disabled:opacity-60">{busy === 'send' ? 'Making the link…' : `Make version ${next.no}`}</button>}
            </section>
          )}
          {versions.map((v) => (
            <section key={v.token} aria-label={`Version ${v.no}`} className="border-b border-studio-line px-5 py-4 last:border-b-0">
              <h3 className="!text-[19px] font-bold">Version {v.no}</h3>
              <p className="text-studio-body">{versionTime(v.at)}{v.live ? `, ${!v.views ? 'not opened yet' : v.views === 1 ? 'opened once' : `opened ${v.views} times`}` : ', sharing stopped'}</p>
              {v.request && <p className="mt-2 whitespace-pre-line break-words">Made for: “{v.request}”</p>}
              {v.changes.length > 0 && <ul className="mt-1.5 list-disc space-y-1 pl-5">{v.changes.map((c) => <li key={c}>{c}</li>)}</ul>}
              {[...v.replies].reverse().map((r) => (
                <p key={r.at} className="mt-2 whitespace-pre-line break-words"><b>{said(r)}</b>, <span className="whitespace-nowrap text-studio-body">{versionTime(r.at)}</span>{r.text && <><br />“{r.text}”</>}</p>
              ))}
              {v.signed && <button type="button" className={LINK} disabled={!!busy} onClick={() => signoff(v)}>{busy === `sign${v.token}` ? 'Preparing…' : 'Sign-off sheet, PDF'}</button>}
              {v.live && <div className="mt-1 flex flex-wrap gap-x-5">
                <button type="button" className={LINK} onClick={() => copy(v)}>{copied === v.token ? 'Copied' : 'Copy link'}</button>
                <a className={`${LINK} inline-flex items-center`} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Here is ${v.no > 1 ? `version ${v.no} of ` : ''}the plan for ${projectName}: ${url(v)}`)}`}>WhatsApp</a>
                <button type="button" className={`${LINK} text-[#9E2F22]`} onClick={() => stop(v)}>Stop sharing</button>
              </div>}
              {v.drawings ? <div className="flex flex-wrap gap-x-5">
                <button type="button" className={LINK} disabled={!!busy} onClick={() => drawings(v, 'pdf')}>{busy === `pdf${v.token}` ? 'Preparing…' : 'Drawings, PDF'}</button>
                <button type="button" className={LINK} disabled={!!busy} onClick={() => drawings(v, 'dxf')}>{busy === `dxf${v.token}` ? 'Preparing…' : 'Drawings, DXF'}</button>
              </div> : <p className="mt-1 text-[15px] text-studio-body">Sent before versions kept their drawings.</p>}
            </section>
          ))}
        </>)}
      </div>
    </div>
  );
}
