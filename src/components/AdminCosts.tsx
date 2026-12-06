'use client';

import React, { useState } from 'react';
import { authFetch } from '@/utils/authFetch';

type Report = {
  days: number; usdInr: number; truncated: boolean; totalInr: number;
  byAction: { action: string; calls: number; failed: number; inr: number }[];
  byDay: { day: string; inr: number }[]; topUsers: { user: string; inr: number }[];
  credits: { free: number; bought: number; spentPictures: number; spentClips: number };
  costPerKeptPicture: number | null;
};

const NAME: Record<string, string> = { restyle: 'Room pictures', 'room-style': 'Style suggestions', 'plan-read': 'Plan reading', drawing: 'Drawings', render: 'Renders', walkthrough: 'AI clips' };
const rs = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Admin only: what the AI calls cost, so credit prices can be set from real numbers. */
export default function AdminCosts() {
  const [days, setDays] = useState(30);
  const [r, setR] = useState<Report | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = async (d: number) => {
    setDays(d); setErr(null);
    try {
      const res = await authFetch(`/api/admin-costs?days=${d}`);
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || 'Could not load');
      setR(j);
    } catch (e: any) { setErr(e?.message || 'Could not load'); }
  };
  return (
    <details className="rounded-xl border border-dashed border-gray-300 bg-white p-4" onToggle={e => { if ((e.target as HTMLDetailsElement).open && !r) load(days); }}>
      <summary className="cursor-pointer text-sm font-semibold">Admin: what the AI costs</summary>
      <div className="mt-3 space-y-3 text-sm">
        <div className="flex gap-2">
          {[7, 30, 90].map(d => <button key={d} className={`rounded border px-2 py-1 text-xs ${d === days ? 'bg-gray-900 text-white' : ''}`} onClick={() => load(d)}>{d} days</button>)}
        </div>
        {err && <p className="text-red-700">{err}</p>}
        {!r && !err && <p className="text-gray-500">Loading…</p>}
        {r && (<>
          <p>Total AI cost, last {r.days} days: <b>{rs(r.totalInr)}</b> <span className="text-xs text-gray-500">(estimate at ₹{r.usdInr} per US$)</span></p>
          {r.byAction.length === 0 ? <p className="text-gray-500">No calls logged yet. Costs are recorded from the next deploy on.</p> : (
            <table className="w-full text-xs">
              <thead><tr className="text-left text-gray-500"><th>Action</th><th>Calls</th><th>Failed</th><th className="text-right">Cost</th></tr></thead>
              <tbody>{r.byAction.map(a => <tr key={a.action} className="border-t"><td>{NAME[a.action] ?? a.action}</td><td>{a.calls}</td><td>{a.failed}</td><td className="text-right">{rs(a.inr)}</td></tr>)}</tbody>
            </table>
          )}
          <ul className="text-xs space-y-1">
            <li>Pictures kept by customers: <b>{r.credits.spentPictures}</b>{r.costPerKeptPicture != null && <> · cost per kept picture: <b>{rs(r.costPerKeptPicture)}</b> (includes tries that were not kept)</>}</li>
            <li>AI clips charged: {r.credits.spentClips}</li>
            <li>Free credits given (welcome, beta, admin): {r.credits.free}{r.costPerKeptPicture != null && <> · worth about {rs(Math.round((r.credits.free / 15) * r.costPerKeptPicture))} of pictures if all used</>}</li>
            <li>Credits bought: {r.credits.bought}</li>
          </ul>
          {r.topUsers.length > 0 && <p className="text-xs text-gray-600">Top spenders: {r.topUsers.map(u => `${u.user} ${rs(u.inr)}`).join(' · ')}</p>}
          {r.byDay.length > 0 && <p className="text-xs text-gray-600">By day: {r.byDay.slice(-7).map(d => `${d.day.slice(5)} ${rs(d.inr)}`).join(' · ')}</p>}
          {r.truncated && <p className="text-xs text-amber-700">The report was cut at {8000} rows; choose fewer days.</p>}
        </>)}
      </div>
    </details>
  );
}
