'use client';
import React, { useId, useState } from 'react';
import type { ConfirmationResult } from 'firebase/auth';
import { useAuth } from '@/hooks/useAuth';
import { sendOtp, phoneError, resetPhoneCheck } from '@/lib/phoneAuth';

/** Sign in with Google or with a mobile number (one-time code). Either keeps the visitor's account and credits. */
export default function SignInOptions({ onSignedIn, label = 'Sign in to get your 50 free credits' }: { onSignedIn?: () => void; label?: string }) {
  const { signInWithGoogle } = useAuth();
  const [mode, setMode] = useState<'choose' | 'phone'>('choose');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerId = `rc-${useId().replace(/:/g, '')}`;

  const google = async () => {
    setError(null);
    try { await signInWithGoogle(); onSignedIn?.(); }
    catch { setError('Google sign-in did not finish. Please try again.'); }
  };
  const sendCode = async () => {
    setBusy(true); setError(null);
    try { setConfirmation(await sendOtp(mobile.replace(/\D/g, ''), containerId)); }
    catch (e: any) { resetPhoneCheck(); setError(phoneError(e)); }
    finally { setBusy(false); }
  };
  const verify = async () => {
    if (!confirmation) return;
    setBusy(true); setError(null);
    try { await confirmation.confirm(code.trim()); onSignedIn?.(); }
    catch (e: any) { setError(phoneError(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">{label}</p>
      {mode === 'choose' && (
        <div className="space-y-2">
          <button className="btn btn-sm btn-primary w-full" onClick={google}>Continue with Google</button>
          <button className="btn btn-sm btn-outline w-full" onClick={() => setMode('phone')}>Continue with mobile number</button>
        </div>
      )}
      {mode === 'phone' && !confirmation && (
        <div className="space-y-2">
          <label className="text-xs block">Mobile number (India)
            <div className="flex gap-2 mt-1">
              <span className="btn btn-sm btn-disabled">+91</span>
              <input type="tel" inputMode="numeric" className="input input-sm flex-1" placeholder="10-digit number" value={mobile} onChange={e => setMobile(e.target.value)} />
            </div>
          </label>
          <button className="btn btn-sm btn-primary w-full" disabled={busy || mobile.replace(/\D/g, '').length !== 10} onClick={sendCode}>{busy ? 'Sending…' : 'Send code'}</button>
          <button className="link text-xs" onClick={() => setMode('choose')}>Back</button>
        </div>
      )}
      {mode === 'phone' && confirmation && (
        <div className="space-y-2">
          <label className="text-xs block">Enter the 6-digit code sent to +91 {mobile.replace(/\D/g, '')}
            <input type="text" inputMode="numeric" maxLength={6} className="input input-sm w-full mt-1" value={code} onChange={e => setCode(e.target.value)} />
          </label>
          <button className="btn btn-sm btn-primary w-full" disabled={busy || code.trim().length !== 6} onClick={verify}>{busy ? 'Checking…' : 'Verify and continue'}</button>
          <button className="link text-xs" onClick={() => { setConfirmation(null); setCode(''); }}>Use a different number</button>
        </div>
      )}
      <div id={containerId} />
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
