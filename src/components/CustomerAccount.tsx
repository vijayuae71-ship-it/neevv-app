'use client';

import React, { useEffect, useState } from 'react';
import { useEdition } from '@/hooks/useEdition';
import { authFetch } from '@/utils/authFetch';
import SignInOptions from './SignInOptions';
import LeadForm from './LeadForm';
import AdminCosts from './AdminCosts';

type Restyle = { id: string; photoId: string; imageId: string; style: string; roomName: string; roomType: string; createdAt: string; aspect?: string | null };
type Clip = { id: string; photoId: string; clipId: string; doneAt?: string };
type Entry = { delta: number; reason: string; balanceAfter: number; at: string };
type Account = { isAdmin?: boolean; signedIn: boolean; balance: number; profileComplete: boolean; restyles: Restyle[]; clips: Clip[]; ledger: Entry[] };

const STYLE_LABEL: Record<string, string> = {
  modern_minimalist: 'Modern minimalist', contemporary_indian: 'Contemporary Indian', traditional: 'Traditional', industrial: 'Industrial', scandinavian: 'Scandinavian',
};
const REASON: Record<string, string> = { 'admin-grant': 'Admin test credits', 'beta-topup': 'Beta top-up', welcome: 'Welcome credits', restyle: 'Room picture', walkthrough: 'Walkthrough clip' };
const label = (reason: string) => REASON[reason] ?? (reason.startsWith('purchase') ? 'Credits bought' : reason.startsWith('refund') ? 'Refund' : reason);

async function blobUrl(id: string): Promise<string | null> {
  try {
    const res = await authFetch(`/api/room-photo?id=${encodeURIComponent(id)}`);
    return res.ok ? URL.createObjectURL(await res.blob()) : null;
  } catch { return null; }
}

/** Everything the customer has made: credits, restyled rooms and clips. Saved to their account. */
export default function CustomerAccount({ show = 'all' }: { show?: 'all' | 'credits' | 'restyles' }) {
  const studio = useEdition() === 'architect';
  const [data, setData] = useState<Account | null>(null);
  const reload = () => authFetch('/api/my-account').then(async r => {
    const d = await r.json();
    if (!r.ok || !d.success) throw new Error(d.error || 'Could not load your account');
    setData(d);
  }).catch((e: any) => setError(e?.message || 'Could not load your account'));
  const signedInNow = () => { reload(); };
  const [error, setError] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [clipUrls, setClipUrls] = useState<Record<string, string>>({});
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const addTestCredits = async () => {
    try {
      const res = await authFetch('/api/admin-credits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: 100 }) });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || 'Could not add credits');
      setNotice(`Added 100 test credits. Balance: ${d.balance}.`);
      reload();
    } catch (e: any) { setError(e?.message || 'Could not add credits'); }
  };

  useEffect(() => { reload(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Pictures load only when they are on screen in the list (the latest 12). */
  useEffect(() => {
    if (!data) return;
    data.restyles.slice(0, 12).forEach(async r => {
      for (const id of [r.photoId, r.imageId]) {
        if (thumbs[id]) continue;
        const u = await blobUrl(id);
        if (u) setThumbs(prev => ({ ...prev, [id]: u }));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const showClip = async (c: Clip) => {
    if (clipUrls[c.clipId]) return;
    const u = await blobUrl(c.clipId);
    if (u) setClipUrls(prev => ({ ...prev, [c.clipId]: u }));
  };

  if (error) return <div className="text-sm text-red-700">{error}</div>;
  if (!data) return <div className="text-sm opacity-60">Loading your account…</div>;

  const picturesLeft = Math.floor(data.balance / 15);
  return (
    <section className="space-y-5">
      {show !== 'restyles' && data.signedIn && !data.profileComplete && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
          <div>
            <p className="font-semibold">Add your details to get 100 free beta credits</p>
            <p className="text-xs text-gray-600">Takes under a minute. The credits are added as soon as you save.</p>
          </div>
          {showForm ? (
            <LeadForm onSaved={({ added }) => {
              setShowForm(false);
              setNotice(added > 0 ? `Thanks. ${added} beta credits have been added to your account.` : 'Thanks. Your details are saved.');
              reload();
            }} />
          ) : (
            <button className={`rounded-lg ${studio ? 'bg-studio-brand' : 'bg-[#4f6f52]'} px-4 py-2 text-sm font-medium text-white`} onClick={() => setShowForm(true)}>Add my details</button>
          )}
        </div>
      )}
      {show !== 'restyles' && notice && <p className="text-sm text-green-800 bg-green-50 border border-green-200 rounded p-2">{notice}</p>}
      {show !== 'restyles' && <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">My credits</h2>
          <span className={`text-2xl font-bold ${studio ? 'text-studio-ink' : 'text-green-700'}`}>{data.balance}</span>
        </div>
        {!data.signedIn && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-3">
            <SignInOptions onSignedIn={signedInNow} />
          </div>
        )}
        {data.isAdmin && <button className="rounded-lg border border-dashed border-gray-400 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50" onClick={addTestCredits}>Admin: add 100 test credits</button>}
        <p className="text-xs text-gray-500">About {picturesLeft} new room pictures left. A walkthrough clip costs 30 credits. Saved pictures and clips never cost credits again.</p>
        {data.ledger.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-gray-600">Credit history</summary>
            <ul className="mt-2 divide-y divide-gray-100">
              {data.ledger.slice(0, 15).map((e, i) => (
                <li key={i} className="flex justify-between py-1">
                  <span>{label(e.reason)} <span className="text-gray-400">{new Date(e.at).toLocaleDateString('en-IN')}</span></span>
                  <span className={e.delta < 0 ? 'text-red-700' : 'text-green-700'}>{e.delta > 0 ? '+' : ''}{e.delta}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>}

      {show !== 'restyles' && data.isAdmin && <AdminCosts />}

      {show !== 'credits' && <div className="space-y-2">
        {!studio && <h2 className="text-lg font-semibold">My restyled rooms</h2>}
        {data.restyles.length === 0 ? (
          <p className="text-sm text-gray-500">No restyled rooms yet. Use Restyle my rooms to make your first one.</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {data.restyles.map(r => (
              <div key={r.id} className="rounded-lg border border-gray-200 bg-white overflow-hidden">
                <div className="grid grid-cols-2 aspect-[4/3]">
                  {thumbs[r.photoId] ? <img src={thumbs[r.photoId]} alt="Before" className="w-full h-full object-cover" /> : <div className="bg-gray-100" />}
                  {thumbs[r.imageId] ? <img src={thumbs[r.imageId]} alt="After" className="w-full h-full object-cover" /> : <div className="bg-gray-100" />}
                </div>
                <div className="p-2 text-xs">
                  <div className="font-semibold">{r.roomName || 'Room'} · {STYLE_LABEL[r.style] ?? r.style}</div>
                  <div className="text-gray-500">{r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN') : ''}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>}

      {show !== 'credits' && data.clips.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">My walkthrough clips</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.clips.map(c => (
              <div key={c.id} className="rounded-lg border border-gray-200 bg-white p-2 space-y-2">
                {clipUrls[c.clipId]
                  ? <video src={clipUrls[c.clipId]} controls playsInline className="w-full rounded" />
                  : <button className="text-xs underline" onClick={() => showClip(c)}>Show clip</button>}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
