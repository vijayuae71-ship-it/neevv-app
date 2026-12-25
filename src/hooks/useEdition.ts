'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import { editionForHost, type Edition } from '@/utils/edition';

// Before the first paint in the browser, so the professional site never flashes the homeowner page.
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** The edition for this site. Starts as the homeowner edition, then reads the address in the browser. */
export function useEdition(): Edition {
  const [edition, setEdition] = useState<Edition>('personal');
  useBrowserLayoutEffect(() => {
    const next = editionForHost(window.location.host, window.location.search);
    // neevv studio colours and font for every screen (see globals.css)
    document.documentElement.classList.toggle('studio', next === 'architect');
    setEdition(next);
  }, []);
  return edition;
}
