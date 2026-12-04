'use client';
import React, { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import SignInOptions from './SignInOptions';

/** Shown to every visitor who is not signed in. The credits are given when they sign in. */
export default function WelcomeBanner() {
  const { user, loading } = useAuth();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  if (loading || dismissed || (user && !user.isAnonymous)) return null;
  return (
    <div className="sticky top-0 z-40 bg-[#4f6f52] text-white px-4 py-2 text-sm">
      <div className="mx-auto max-w-3xl flex flex-wrap items-center justify-between gap-2">
        <span>Welcome to neevv. Sign in to claim <strong>50 free credits</strong>, enough for three layouts.</span>
        <div className="flex gap-2">
          <button className="btn btn-xs bg-white text-[#4f6f52] border-0" onClick={() => setOpen(o => !o)}>{open ? 'Close' : 'Sign in'}</button>
          <button className="btn btn-xs btn-ghost text-white" onClick={() => setDismissed(true)}>Later</button>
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
