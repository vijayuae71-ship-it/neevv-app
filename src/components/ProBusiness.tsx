'use client';

import React, { useEffect, useRef, useState } from 'react';
import { authFetch } from '@/utils/authFetch';
import { useEdition } from '@/hooks/useEdition';

const GREEN = '#3f6a4c';
type Pro = { businessName: string; personName: string; role: string; city: string; tagline: string; phone: string; email: string; logo: string; colour: string };
const EMPTY: Pro = { businessName: '', personName: '', role: 'Interior designer', city: '', tagline: '', phone: '', email: '', logo: '', colour: GREEN };

const boxed: React.CSSProperties = { width: '100%', padding: '10px 12px', border: '1px solid #d4d4d0', borderRadius: 8, fontSize: 15, background: '#fff' };
const boxedLabel: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, margin: '14px 0 5px', color: '#333' };

/** Shrinks a chosen logo to a small PNG so it fits in the profile. */
function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 256 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad')); };
    img.src = url;
  });
}

export default function ProBusiness() {
  const studio = useEdition() === 'architect';
  const main = studio ? '#3f6184' : GREEN;
  const field: React.CSSProperties = studio ? { width: '100%', height: 46, padding: '0 4px', border: 0, borderBottom: '1.5px solid #17263A', borderRadius: 0, fontSize: 18, fontWeight: 600, background: 'transparent' } : boxed;
  const label: React.CSSProperties = studio ? { display: 'block', fontSize: 15, margin: '18px 0 0', color: '#465567' } : boxedLabel;
  const [p, setP] = useState<Pro>(EMPTY);
  const [roles, setRoles] = useState<string[]>([]);
  const [colours, setColours] = useState<string[]>([GREEN]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    authFetch('/api/pro-profile').then(r => r.json()).then(d => {
      if (d.pro) setP({ ...EMPTY, ...d.pro });
      if (d.options?.roles) setRoles(d.options.roles);
      if (d.options?.colours) setColours(d.options.colours);
    }).catch(() => undefined);
  }, []);

  const set = (k: keyof Pro, v: string) => { setP(x => ({ ...x, [k]: v })); setMsg(null); };

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const r = await authFetch('/api/pro-profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
      const d = await r.json().catch(() => ({}));
      setMsg(r.ok ? { ok: true, text: 'Saved. Your next share link will use these details.' } : { ok: false, text: d.error || 'Could not save. Please try again.' });
    } catch { setMsg({ ok: false, text: 'Could not save. Please check your connection.' }); }
    setBusy(false);
  }

  return (
    <div style={studio ? { maxWidth: 560 } : { maxWidth: 560, background: '#fff', border: '1px solid #e5e5e0', borderRadius: 14, padding: '8px 22px 22px' }}>
      {!studio && <h2 style={{ fontSize: 20, margin: '14px 0 2px' }}>My business</h2>}
      <p style={{ margin: 0, color: '#666', fontSize: 14 }}>For designers, architects and contractors. These details appear on the page your client sees when you share a project.</p>

      <label style={label}>Business name</label>
      <input style={field} value={p.businessName} maxLength={60} onChange={e => set('businessName', e.target.value)} placeholder="Example: Sharma Interiors" />

      {studio && <>
        <label style={label} htmlFor="person-name">Your name (shown with your note to a client)</label>
        <input id="person-name" style={field} value={p.personName} maxLength={60} onChange={e => set('personName', e.target.value)} />
      </>}

      <label style={label}>What do you do?</label>
      <select style={field} value={p.role} onChange={e => set('role', e.target.value)}>
        {(roles.length ? roles : [p.role]).map(r => <option key={r}>{r}</option>)}
      </select>

      <label style={label}>City</label>
      <input style={field} value={p.city} maxLength={40} onChange={e => set('city', e.target.value)} />

      <label style={label}>One line about you (optional)</label>
      <input style={field} value={p.tagline} maxLength={90} onChange={e => set('tagline', e.target.value)} placeholder="Homes planned around how your family lives" />

      <label style={label}>Mobile number (clients will WhatsApp or call this)</label>
      <input style={field} value={p.phone} inputMode="numeric" maxLength={14} onChange={e => set('phone', e.target.value)} placeholder="10-digit number" />

      <label style={label}>Email (optional)</label>
      <input style={field} type="email" value={p.email} onChange={e => set('email', e.target.value)} />

      <label style={label}>Logo (optional)</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {p.logo && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.logo} alt="Logo" style={{ width: 48, height: 48, objectFit: 'contain', borderRadius: 8, border: '1px solid #e5e5e0' }} />}
        <button type="button" onClick={() => fileRef.current?.click()} style={{ padding: '8px 14px', border: '1px solid #d4d4d0', borderRadius: studio ? 0 : 8, background: '#fff', cursor: 'pointer' }}>{p.logo ? 'Change' : 'Choose image'}</button>
        {p.logo && <button type="button" onClick={() => set('logo', '')} style={{ background: 'none', border: 'none', color: '#a33', cursor: 'pointer' }}>Remove</button>}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={async e => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          try { set('logo', await shrink(f)); } catch { setMsg({ ok: false, text: 'That image could not be read.' }); }
        }} />
      </div>

      <label style={label}>Page colour</label>
      <div style={{ display: 'flex', gap: 10 }}>
        {colours.map(c => (
          <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={p.colour === c} onClick={() => set('colour', c)}
            style={{ width: 34, height: 34, borderRadius: '50%', background: c, border: p.colour === c ? '3px solid #fff' : '3px solid transparent', outline: p.colour === c ? `2px solid ${c}` : 'none', cursor: 'pointer' }} />
        ))}
      </div>

      <button onClick={save} disabled={busy} style={{ marginTop: 22, width: '100%', padding: '12px', background: main, color: '#fff', border: 'none', borderRadius: studio ? 0 : 10, fontSize: 15, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
        {busy ? 'Saving…' : 'Save'}
      </button>
      {msg && <p role="status" style={{ margin: '10px 0 0', fontSize: 14, color: msg.ok ? main : '#b3261e' }}>{msg.text}</p>}
    </div>
  );
}
