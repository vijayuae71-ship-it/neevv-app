'use client';

import { useEffect } from 'react';
import { Reconnect } from '@/components/ErrorBoundary';
import { reloadOnce } from '@/utils/firstPaint';

/** The last resort, when even the frame around the pages failed. Without it the browser shows a bare "Application error". */
export default function GlobalError({ error }: { error: Error }) {
  useEffect(() => { console.error(error); reloadOnce(); }, [error]);
  return <html lang="en"><body style={{ margin: 0 }}><Reconnect /></body></html>;
}
