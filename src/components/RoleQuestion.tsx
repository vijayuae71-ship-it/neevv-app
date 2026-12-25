'use client';

import React, { useEffect, useState } from 'react';
import { authFetch } from '@/utils/authFetch';
import { useAuth } from '@/hooks/useAuth';
import { ACCOUNT_ROLES, type AccountRole, type AccountSection } from '@/utils/accountRole';
import { SITES, editionForSection, type Edition } from '@/utils/edition';
import { useEdition } from '@/hooks/useEdition';

/** Sends the person to the site for their section, unless they are already there or on localhost. */
function goToSectionSite(section: AccountSection | null, edition: Edition) {
  if (!section) return false;
  const target = editionForSection(section);
  if (target === edition) return false;
  if (window.location.hostname === 'localhost') return false;
  window.location.replace(SITES[target]);
  return true;
}

/**
 * Asked once, after sign-in, if the person has not said who they are.
 * Shows nothing for guests and for anyone who has already answered.
 */
export default function RoleQuestion() {
  const { user, loading } = useAuth();
  const edition = useEdition();
  const [needed, setNeeded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !user) { setNeeded(false); return; }
    let cancelled = false;
    authFetch('/api/role')
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        if (d.signedIn && d.role && goToSectionSite(d.section, edition)) return;
        // The architect site is for architects only: it never asks.
        if (edition === 'architect') { setNeeded(false); return; }
        setNeeded(!!d.signedIn && !d.role);
      })
      .catch(() => { if (!cancelled) setNeeded(false); });
    return () => { cancelled = true; };
  }, [user, loading, edition]);

  if (!needed) return null;

  const choose = async (role: AccountRole) => {
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch('/api/role', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not save your answer.');
      setNeeded(false);
      if (goToSectionSite(d.section, edition)) return;
    } catch (e: any) {
      setError(e?.message || 'Could not save your answer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="role-question-title">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <h2 id="role-question-title" className="text-lg font-bold text-gray-900">Who are you?</h2>
        <p className="mt-1 text-sm text-gray-500">This sets up the right workspace for you. You can change it later.</p>
        <div className="mt-4 grid grid-cols-1 gap-2">
          {ACCOUNT_ROLES.map(r => (
            <button
              key={r.id}
              type="button"
              disabled={saving}
              onClick={() => choose(r.id)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60"
            >
              {r.label}
            </button>
          ))}
        </div>
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      </div>
    </div>
  );
}
