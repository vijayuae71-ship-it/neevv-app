'use client';
import { RecaptchaVerifier, linkWithPhoneNumber, signInWithPhoneNumber, type ConfirmationResult } from 'firebase/auth';
import { auth } from './firebase';

let verifier: RecaptchaVerifier | null = null;

/** Clears the hidden human check so the next try starts fresh. */
export function resetPhoneCheck() {
  try { verifier?.clear(); } catch { /* already cleared */ }
  verifier = null;
}

/**
 * Sends a one-time code to an Indian mobile number. For a visitor who is still anonymous, the number is
 * linked to that account, so their projects and credits stay with it.
 */
export async function sendOtp(mobile10: string, containerId: string): Promise<ConfirmationResult> {
  if (!/^[6-9]\d{9}$/.test(mobile10)) throw Object.assign(new Error('Enter a valid 10-digit mobile number.'), { code: 'local/invalid-number' });
  if (!verifier) verifier = new RecaptchaVerifier(auth, containerId, { size: 'invisible' });
  const phone = `+91${mobile10}`;
  const current = auth.currentUser;
  try {
    return current?.isAnonymous ? await linkWithPhoneNumber(current, phone, verifier) : await signInWithPhoneNumber(auth, phone, verifier);
  } catch (e: any) {
    // this number already belongs to an account: sign in to that account instead
    if (e?.code === 'auth/credential-already-in-use') {
      resetPhoneCheck();
      verifier = new RecaptchaVerifier(auth, containerId, { size: 'invisible' });
      return signInWithPhoneNumber(auth, phone, verifier);
    }
    throw e;
  }
}

/** A short, plain message for the phone sign-in errors customers can meet. */
export function phoneError(e: any): string {
  switch (e?.code) {
    case 'local/invalid-number':
    case 'auth/invalid-phone-number': return 'Enter a valid 10-digit mobile number.';
    case 'auth/invalid-verification-code': return 'That code is not right. Check the SMS and try again.';
    case 'auth/code-expired': return 'That code has expired. Send a new one.';
    case 'auth/too-many-requests': return 'Too many tries. Please wait a few minutes.';
    case 'auth/quota-exceeded': return 'Codes cannot be sent right now. Please try again later.';
    case 'auth/operation-not-allowed': return 'Mobile sign-in is not switched on yet. Please use Google.';
    case 'auth/captcha-check-failed': return 'The security check did not finish. Please try again.';
    default: return 'Could not send the code. Please try again.';
  }
}
