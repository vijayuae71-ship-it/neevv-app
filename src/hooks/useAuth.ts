'use client';

import { useState, useEffect, useCallback } from 'react';
import { 
  onAuthStateChanged, 
  signInWithPopup,
  linkWithPopup, 
  signOut as firebaseSignOut,
  User 
} from 'firebase/auth';
import { auth, googleProvider } from '@/lib/firebase';

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  /**
   * Google sign-in. A visitor who is still anonymous is linked to their Google account, so their
   * projects and credits stay with them. If that Google account already exists, sign in to it.
   */
  const signInWithGoogle = useCallback(async () => {
    try {
      const current = auth.currentUser;
      if (current?.isAnonymous) {
        try {
          const linked = await linkWithPopup(current, googleProvider);
          return linked.user;
        } catch (e: any) {
          if (e?.code !== 'auth/credential-already-in-use' && e?.code !== 'auth/email-already-in-use') throw e;
        }
      }
      const result = await signInWithPopup(auth, googleProvider);
      return result.user;
    } catch (error: any) {
      console.error('Sign-in error:', error);
      throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await firebaseSignOut(auth);
    } catch (error: any) {
      console.error('Sign-out error:', error);
      throw error;
    }
  }, []);

  const getIdToken = useCallback(async () => {
    if (!user) return null;
    return user.getIdToken();
  }, [user]);

  return { user, loading, signInWithGoogle, signOut, getIdToken };
}
