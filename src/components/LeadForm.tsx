'use client';
import React, { useState } from 'react';
import { authFetch } from '@/utils/authFetch';
import { PROFESSIONS, USES, WILLINGNESS } from '@/utils/customerOptions';

/** Asked once, before a customer can buy more credits. */
export default function LeadForm({ defaultEmail, defaultMobile, onSaved }: { defaultEmail?: string | null; defaultMobile?: string | null; onSaved: (result: { added: number; balance: number }) => void }) {
  const [form, setForm] = useState({ email: defaultEmail ?? '', mobile: defaultMobile ?? '', profession: '', usage: '', willingToPay: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await authFetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || 'Could not save your details');
      onSaved({ added: Number(d.added ?? 0), balance: Number(d.balance ?? 0) });
    } catch (err: any) { setError(err?.message || 'Could not save your details'); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <p className="text-sm font-semibold">Tell us a little about you</p>
        <p className="text-xs opacity-70">This gets your next credits. We use it to improve neevv and to contact you about your rooms.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="text-xs">Email<input type="email" required className="input input-sm w-full" value={form.email} onChange={set('email')} /></label>
        <label className="text-xs">Mobile (India)<input type="tel" required inputMode="numeric" className="input input-sm w-full" placeholder="10-digit number" value={form.mobile} onChange={set('mobile')} /></label>
        <label className="text-xs">Profession
          <select required className="select select-sm w-full" value={form.profession} onChange={set('profession')}>
            <option value="" disabled>Choose</option>{PROFESSIONS.map(p => <option key={p}>{p}</option>)}
          </select>
        </label>
        <label className="text-xs">How will you use neevv?
          <select required className="select select-sm w-full" value={form.usage} onChange={set('usage')}>
            <option value="" disabled>Choose</option>{USES.map(u => <option key={u}>{u}</option>)}
          </select>
        </label>
        <label className="text-xs sm:col-span-2">How much would you pay for this?
          <select required className="select select-sm w-full" value={form.willingToPay} onChange={set('willingToPay')}>
            <option value="" disabled>Choose</option>{WILLINGNESS.map(w => <option key={w}>{w}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
      <button className="btn btn-sm btn-primary w-full" disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</button>
    </form>
  );
}
