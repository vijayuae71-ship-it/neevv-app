'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { authFetch } from '@/utils/authFetch';
import { useEdition } from '@/hooks/useEdition';
import { wordingFor } from '@/utils/wording';
import type { ClientReply } from '@/utils/clientReply';
import { replyDate } from './ClientReplyNote';

const GREEN = '#3f6a4c';
type Restyle = { id: string; roomName: string; style: string };
type Link = { token: string; url: string; views: number; createdAt?: string; reply?: ClientReply | null; replies?: ClientReply[] };

export default function ShareDialog({ projectId, projectName, onClose }: { projectId: string; projectName: string; onClose: () => void }) {
  const edition = useEdition();
  const studio = edition === 'architect', main = studio ? '#3e6084' : GREEN;
  const [restyles, setRestyles] = useState<Restyle[]>([]);
  const [pick, setPick] = useState<string[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const loadLinks = useCallback(() => {
    authFetch(`/api/share?projectId=${encodeURIComponent(projectId)}`).then(r => r.json()).then(d => setLinks(d.links ?? [])).catch(() => undefined);
  }, [projectId]);

  useEffect(() => {
    loadLinks();
    authFetch('/api/my-account').then(r => r.json()).then(d => setRestyles((d.restyles ?? []).filter((x: any) => x.imageId && x.photoId))).catch(() => undefined);
  }, [loadLinks]);

  async function create() {
    setBusy(true); setErr('');
    try {
      const r = await authFetch('/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, restyleIds: pick, ...(studio ? { look: 'studio' } : {}) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErr(d.error || 'Could not create the link.'); else { setPick([]); loadLinks(); }
    } catch { setErr('Could not create the link. Please check your connection.'); }
    setBusy(false);
  }
  async function stop(token: string) {
    if (!window.confirm('Stop sharing? The client will no longer be able to open this link.')) return;
    await authFetch('/api/share', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }).catch(() => undefined);
    loadLinks();
  }
  const full = (u: string) => origin + u;
  async function copy(u: string) {
    try { await navigator.clipboard.writeText(full(u)); setCopied(u); setTimeout(() => setCopied(''), 1800); } catch { window.prompt('Copy this link', full(u)); }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Share with client" onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: studio ? 0 : 16, width: '100%', maxWidth: 520, maxHeight: '90vh', overflowY: 'auto', padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>{studio ? 'Send to client' : 'Share with client'}</h2>
            <p style={{ margin: '4px 0 0', color: '#666', fontSize: 14 }}>{projectName}</p>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 24, cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>
        <p style={{ fontSize: 14, color: '#444' }}>Your client gets a clean page with your name, {studio ? 'your note, ' : ''}the plan, the cost estimate and pictures. {studio && 'They can answer on the page, and you see it here and in My projects. '}They do not need an account. It shows the design as it is now; make a new link after you change it.</p>

        {restyles.length > 0 && (
          <fieldset style={{ border: '1px solid #e5e5e0', borderRadius: 10, padding: '8px 12px', margin: '12px 0' }}>
            <legend style={{ fontSize: 13, fontWeight: 600, padding: '0 6px' }}>Include room pictures (up to 6)</legend>
            {restyles.map(r => (
              <label key={r.id} style={{ display: 'flex', gap: 8, padding: '5px 0', fontSize: 14 }}>
                <input type="checkbox" checked={pick.includes(r.id)} disabled={!pick.includes(r.id) && pick.length >= 6}
                  onChange={e => setPick(p => e.target.checked ? [...p, r.id] : p.filter(x => x !== r.id))} />
                {r.roomName || 'Room'} · {r.style}
              </label>
            ))}
          </fieldset>
        )}

        <button onClick={create} disabled={busy} style={{ width: '100%', padding: 12, background: main, color: '#fff', border: 'none', borderRadius: studio ? 0 : 10, fontWeight: 700, fontSize: 15, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Creating…' : 'Create share link'}
        </button>
        {err && <p role="alert" style={{ color: '#b3261e', fontSize: 14 }}>{err}</p>}

        {links.length > 0 && <h3 style={{ fontSize: 15, margin: '20px 0 6px' }}>Your links</h3>}
        {links.map(l => (
          <div key={l.token} style={{ border: '1px solid #e5e5e0', borderRadius: 10, padding: 12, marginBottom: 8 }}>
            <div style={{ fontSize: 13, color: '#555', wordBreak: 'break-all' }}>{full(l.url)}</div>
            <div style={{ fontSize: 12, color: '#888', margin: '4px 0 8px' }}>{l.views} view{l.views === 1 ? '' : 's'}</div>
            {[...(l.replies ?? [])].reverse().map(r => <div key={r.at} style={{ fontSize: 13, color: '#444', margin: '0 0 8px' }}>{r.kind === 'yes' ? 'Client said yes' : 'Client asked for a change'} on {replyDate(r.at)}</div>)}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={() => copy(l.url)} style={btn}>{copied === l.url ? 'Copied' : 'Copy'}</button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`${studio ? `Here is the plan for ${projectName}` : wordingFor(edition).shareMessage}: ${full(l.url)}`)}`} target="_blank" rel="noreferrer" style={{ ...btn, textDecoration: 'none', color: '#222' }}>WhatsApp</a>
              <button onClick={() => stop(l.token)} style={{ ...btn, color: '#b3261e' }}>Stop sharing</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
const btn: React.CSSProperties = { padding: '7px 12px', border: '1px solid #d4d4d0', borderRadius: 8, background: '#fff', cursor: 'pointer', fontSize: 13 };
