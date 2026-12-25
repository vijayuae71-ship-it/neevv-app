'use client';

import React, { useEffect, useState } from 'react';
import { authFetch } from '@/utils/authFetch';
import { useAuth } from '@/hooks/useAuth';
import { useEdition } from '@/hooks/useEdition';
import { ACCOUNT_ROLES, sectionFor, type AccountRole, type AccountSection } from '@/utils/accountRole';
import { SITES, editionForSection, type Edition } from '@/utils/edition';
import { BRAND_LOGO_URL } from '@/utils/brand';

/** A guest's answer, remembered in this browser only. Signed-in answers are saved to the account. */
const GUEST_ROLE_KEY = 'neevv_guest_role';

/** The site URL to send this person to, or null if they are already on the right site (or on localhost). */
function siteFor(section: AccountSection | null | undefined, edition: Edition): string | null {
  if (!section) return null;
  const target = editionForSection(section);
  if (target === edition) return null;
  if (window.location.hostname === 'localhost') return null;
  return SITES[target];
}

type GateStatus = 'checking' | 'ask' | 'ready' | 'redirecting';

/**
 * Runs before the site shows. neevv.in asks "Who are you?" once (guests: kept in this browser;
 * signed-in: saved to the account). Architects go to architects.neevv.in. architects.neevv.in never asks.
 */
export function useRoleGate() {
  const { user, loading } = useAuth();
  const edition = useEdition();
  const [status, setStatus] = useState<GateStatus>('checking');
  const [target, setTarget] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      const saved = window.localStorage.getItem(GUEST_ROLE_KEY) as AccountRole | null;
      const isRole = ACCOUNT_ROLES.some(r => r.id === saved);
      if (isRole) {
        const t = siteFor(sectionFor(saved as AccountRole), edition);
        if (t) { setTarget(t); setStatus('redirecting'); } else setStatus('ready');
        return;
      }
      setStatus(edition === 'personal' ? 'ask' : 'ready');
      return;
    }
    let cancelled = false;
    authFetch('/api/role')
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        if (d.signedIn && d.role) {
          const t = siteFor(d.section, edition);
          if (t) { setTarget(t); setStatus('redirecting'); } else setStatus('ready');
          return;
        }
        setStatus(edition === 'personal' && d.signedIn && !d.role ? 'ask' : 'ready');
      })
      .catch(() => { if (!cancelled) setStatus('ready'); });
    return () => { cancelled = true; };
  }, [user, loading, edition]);

  useEffect(() => {
    if (status === 'redirecting' && target) window.location.replace(target);
  }, [status, target]);

  const choose = async (role: AccountRole) => {
    setError(null);
    if (!user) {
      window.localStorage.setItem(GUEST_ROLE_KEY, role);
      const t = siteFor(sectionFor(role), edition);
      if (t) { setTarget(t); setStatus('redirecting'); } else setStatus('ready');
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch('/api/role', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not save your answer.');
      const t = siteFor(d.section, edition);
      if (t) { setTarget(t); setStatus('redirecting'); } else setStatus('ready');
    } catch (e: any) {
      setError(e?.message || 'Could not save your answer.');
    } finally {
      setSaving(false);
    }
  };

  return { status, choose, saving, error };
}

type Gate = ReturnType<typeof useRoleGate>;

/** Shown in place of the site until the role is known: a plain screen with the question, or the logo while checking. */
export function RoleGate({ gate }: { gate: Gate }) {
  const logo = <img src={BRAND_LOGO_URL} alt="neevv" className="h-8 mx-auto" />;
  if (gate.status !== 'ask') {
    return <div className="min-h-screen flex items-center justify-center bg-white">{logo}</div>;
  }
  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-gray-100" role="dialog" aria-modal="true" aria-labelledby="role-question-title">
        <div className="flex justify-center mb-4">{logo}</div>
        <h2 id="role-question-title" className="text-lg font-bold text-gray-900">Who are you?</h2>
        <p className="mt-1 text-sm text-gray-500">This sets up the right workspace for you. You can change it later.</p>
        <div className="mt-4 grid grid-cols-1 gap-2">
          {ACCOUNT_ROLES.map(r => (
            <button
              key={r.id}
              type="button"
              disabled={gate.saving}
              onClick={() => gate.choose(r.id)}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-left text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60"
            >
              {r.label}
            </button>
          ))}
        </div>
        {gate.error && <p className="mt-3 text-sm text-red-600">{gate.error}</p>}
      </div>
    </div>
  );
}
