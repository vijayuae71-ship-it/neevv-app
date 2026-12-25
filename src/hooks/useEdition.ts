'use client';

import { useEffect, useState } from 'react';
import { editionForHost, type Edition } from '@/utils/edition';

/** The edition for this site. Starts as the homeowner edition, then reads the address in the browser. */
export function useEdition(): Edition {
  const [edition, setEdition] = useState<Edition>('personal');
  useEffect(() => {
    setEdition(editionForHost(window.location.host, window.location.search, window.location.pathname));
  }, []);
  return edition;
}
