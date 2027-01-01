'use client';

import React, { useEffect, useRef, useState } from 'react';
import { authFetch } from '@/utils/authFetch';
import { useAuth } from '@/hooks/useAuth';
import { useEdition } from '@/hooks/useEdition';
import { ACCOUNT_ROLES, sectionFor, type AccountRole, type AccountSection } from '@/utils/accountRole';
import { SITES, editionForSection, type Edition } from '@/utils/edition';
import { BRAND_LOGO_URL } from '@/utils/brand';

/** A guest's answer, remembered in this browser only. Signed-in answers are saved to the account. */
const GUEST_ROLE_KEY = 'neevv_guest_role';

/** Carries the answer across the redirect: each site has its own browser storage, so an old answer there could send the person back. */
const ROLE_PARAM = 'role';

/** The site URL to send this person to, or null if they are already on the right site (or on localhost). */
function siteFor(section: AccountSection | null | undefined, edition: Edition, role: AccountRole): string | null {
  if (!section) return null;
  const target = editionForSection(section);
  if (target === edition) return null;
  if (window.location.hostname === 'localhost') return null;
  return `${SITES[target]}/?${ROLE_PARAM}=${encodeURIComponent(role)}`;
}

/** Reads the role a redirect brought here, saves it as this browser's answer and removes it from the address. */
function takeArrivingRole(): AccountRole | null {
  const url = new URL(window.location.href);
  const role = url.searchParams.get(ROLE_PARAM);
  if (role === null) return null;
  url.searchParams.delete(ROLE_PARAM);
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  if (!ACCOUNT_ROLES.some(r => r.id === role)) return null;
  window.localStorage.setItem(GUEST_ROLE_KEY, role);
  return role as AccountRole;
}

/** `early`: a front page of neevv.in before the sign-in is checked. The question is there already; a browser that answered it sees the logo (see globals.css). */
type GateStatus = 'early' | 'checking' | 'ask' | 'ready' | 'redirecting';

/**
 * Runs before the site shows. neevv.in asks "Who are you?" once (guests: kept in this browser;
 * signed-in: saved to the account). Architects go to architects.neevv.in. architects.neevv.in never asks.
 */
export function useRoleGate(front?: Edition) {
  const { user, loading } = useAuth();
  // Anonymous visitors are guests here: the role is saved to an account only after a real sign-in.
  const isSignedIn = !!user && !user.isAnonymous;
  const edition = useEdition();
  const [status, setStatus] = useState<GateStatus>(front === 'architect' ? 'ready' : front === 'personal' ? 'early' : 'checking');
  const [target, setTarget] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // True once a redirect or link brought the person here with an answer: never send them back.
  const arrived = useRef(false);
  // An answer tapped while the sign-in was still being checked.
  const early = useRef<AccountRole | null>(null);

  useEffect(() => {
    if (loading) return;
    try { if (isSignedIn) window.localStorage.setItem('neevv_signed_in', '1'); else window.localStorage.removeItem('neevv_signed_in'); } catch { /* storage can be blocked */ }
    const answer = early.current; early.current = null; setSaving(false);
    if (takeArrivingRole()) arrived.current = true;
    if (arrived.current) { setStatus('ready'); return; }
    if (!isSignedIn) {
      const saved = window.localStorage.getItem(GUEST_ROLE_KEY) as AccountRole | null;
      const isRole = ACCOUNT_ROLES.some(r => r.id === saved);
      if (isRole) {
        const t = siteFor(sectionFor(saved as AccountRole), edition, saved as AccountRole);
        if (t) { setTarget(t); setStatus('redirecting'); } else setStatus('ready');
        return;
      }
      if (answer) { void choose(answer); return; }
      setStatus(edition === 'personal' ? 'ask' : 'ready');
      return;
    }
    let cancelled = false;
    authFetch('/api/role')
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        if (d.signedIn && d.role) {
          const t = siteFor(d.section, edition, d.role);
          if (t) { setTarget(t); setStatus('redirecting'); } else setStatus('ready');
          return;
        }
        const ask = edition === 'personal' && d.signedIn && !d.role;
        if (ask && answer) { setStatus('ask'); void choose(answer); return; }
        setStatus(ask ? 'ask' : 'ready');
      })
      .catch(() => { if (!cancelled) setStatus('ready'); });
    return () => { cancelled = true; };
  }, [user, loading, edition]);

  useEffect(() => {
    if (status === 'redirecting' && target) window.location.replace(target);
  }, [status, target]);

  const choose = async (role: AccountRole) => {
    setError(null);
    if (loading) { early.current = role; setSaving(true); return; }
    if (!isSignedIn) {
      window.localStorage.setItem(GUEST_ROLE_KEY, role);
      const t = siteFor(sectionFor(role), edition, role);
      if (t) { setTarget(t); setStatus('redirecting'); } else setStatus('ready');
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch('/api/role', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not save your answer.');
      const t = siteFor(d.section, edition, role);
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
  const wait = <div className="gate-wait min-h-screen flex items-center justify-center bg-sand">{logo}</div>;
  if (gate.status !== 'ask' && gate.status !== 'early') return wait;
  const question = (
    <div className="min-h-screen bg-sand flex items-center justify-center p-4">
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
  const early = gate.status === 'early';
  return <div className={early ? 'gate-early' : undefined}>{early ? wait : null}{question}</div>;
}

/** "Change role" for the dashboard: shows the current answer and reopens the four choices. */
export function ChangeRoleButton() {
  const { user, loading } = useAuth();
  // Anonymous visitors are guests here: the role is saved to an account only after a real sign-in.
  const isSignedIn = !!user && !user.isAnonymous;
  const edition = useEdition();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<AccountRole | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!isSignedIn) {
      const saved = window.localStorage.getItem(GUEST_ROLE_KEY);
      setCurrent(ACCOUNT_ROLES.some(r => r.id === saved) ? (saved as AccountRole) : null);
      return;
    }
    authFetch('/api/role').then(r => r.json()).then(d => {
      setCurrent(ACCOUNT_ROLES.some(r => r.id === d.role) ? (d.role as AccountRole) : null);
    }).catch(() => setCurrent(null));
  }, [user, loading]);

  const choose = async (role: AccountRole) => {
    setError(null);
    if (!isSignedIn) {
      window.localStorage.setItem(GUEST_ROLE_KEY, role);
    } else {
      setSaving(true);
      try {
        const res = await authFetch('/api/role', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Could not save your answer.');
      } catch (e: any) {
        setError(e?.message || 'Could not save your answer.');
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    setCurrent(role);
    setOpen(false);
    const t = siteFor(sectionFor(role), edition, role);
    if (t) window.location.replace(t);
  };

  const label = current ? ACCOUNT_ROLES.find(r => r.id === current)?.label : null;

  return (
    <>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {label && <span style={{ color: '#555' }}>Your answer: <b>{label}</b></span>}
        <button type="button" onClick={() => setOpen(true)} style={{ border: '1px solid #ccc', borderRadius: edition === 'architect' ? 0 : 8, padding: '6px 12px', background: '#fff', cursor: 'pointer', fontWeight: 600 }}>
          Change role
        </button>
      </span>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="change-role-title">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 id="change-role-title" className="text-lg font-bold text-gray-900">Who are you?</h2>
            <p className="mt-1 text-sm text-gray-500">This sets up the right workspace for you. You can change it later.</p>
            <div className="mt-4 grid grid-cols-1 gap-2">
              {ACCOUNT_ROLES.map(r => (
                <button
                  key={r.id}
                  type="button"
                  disabled={saving}
                  onClick={() => choose(r.id)}
                  className={`w-full rounded-lg border px-4 py-3 text-left text-sm font-semibold disabled:opacity-60 ${r.id === current ? 'border-green-700 bg-green-50 text-gray-900' : 'border-gray-300 text-gray-800 hover:bg-gray-50'}`}
                >
                  {r.label}{r.id === current ? ' (current)' : ''}
                </button>
              ))}
            </div>
            {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            <button type="button" onClick={() => setOpen(false)} className="mt-3 w-full text-sm text-gray-600 py-2">Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
