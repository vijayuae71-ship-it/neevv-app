'use client';

import { useEffect, useState } from 'react';
import { useEdition } from './useEdition';
import { useAuth } from './useAuth';
import { authFetch } from '@/utils/authFetch';
import { setSheetStyle } from '@/utils/sheetStyle';

/**
 * Puts the practice's name and logo on neevv studio's drawing sheets. On neevv.in the sheets keep their own look.
 * `key` is '' until the sheets can be drawn, and changes when they must be drawn again.
 */
export function useSheetStyle(): { key: string; practice: string } {
  const studio = useEdition() === 'architect';
  const { user, loading } = useAuth();
  const signedIn = !!user && !user.isAnonymous;
  const [state, setState] = useState({ key: '', practice: '' });
  useEffect(() => {
    let here = true;
    const use = async (pro: { businessName?: string; logo?: string } | null) => {
      const practice = pro?.businessName?.trim() || '', logo = pro?.logo || undefined;
      await setSheetStyle(studio ? { practice, logo } : null);
      if (here) setState({ key: studio ? `studio ${practice} ${logo?.length ?? 0} ${logo?.slice(-24) ?? ''}` : 'neevv', practice });
    };
    if (!studio) void use(null);
    else if (!loading) {
      if (!signedIn) void use(null);
      else authFetch('/api/pro-profile').then((r) => r.json()).then((d) => d.pro ?? null).catch(() => null).then((pro) => { if (here) void use(pro); });
    }
    return () => { here = false; };
  }, [studio, signedIn, loading]);
  return state;
}
