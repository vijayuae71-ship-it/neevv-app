'use client';
import { useEdition } from '@/hooks/useEdition';
import React, { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import SignInOptions from './SignInOptions';

/** Shown to every visitor who is not signed in. The credits are given when they sign in. */
export default function WelcomeBanner() {
  const { user, loading } = useAuth();
  const studio = useEdition() === 'architect';
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => { try { if (sessionStorage.getItem('neevv-welcome-later')) setDismissed(true); } catch { /* storage can be blocked */ } }, []);
  const later = () => { setDismissed(true); try { sessionStorage.setItem('neevv-welcome-later', '1'); } catch { /* ignore */ } };
  if (loading || dismissed || (user && !user.isAnonymous)) return null;
  return (
    <div className={`relative z-40 ${studio ? 'bg-studio-brand' : 'bg-[#4f6f52]'} text-white px-4 py-1.5 text-xs sm:text-sm`}>
      <div className="mx-auto max-w-3xl flex items-center justify-between gap-2">
        <span><span className="hidden sm:inline">Welcome to neevv. </span>Sign in to claim <strong>50 free credits</strong><span className="hidden sm:inline">, enough for three {studio ? 'AI room pictures' : 'layouts'}</span>.</span>
        <div className="flex gap-2">
          <button className={`btn btn-sm min-h-9 bg-white ${studio ? 'text-studio-brand' : 'text-[#4f6f52]'} border-0`} onClick={() => setOpen(o => !o)}>{open ? 'Close' : 'Sign in'}</button>
          <button className="btn btn-sm min-h-9 btn-ghost text-white" onClick={later}>Later</button>
        </div>
      </div>
      {open && (
        <div className="mx-auto max-w-sm mt-3 rounded-lg bg-white text-gray-900 p-4">
          <SignInOptions onSignedIn={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
