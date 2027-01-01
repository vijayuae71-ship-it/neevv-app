'use client';

import { EditionContext } from '@/hooks/useEdition';
import type { Edition } from '@/utils/edition';
import HomeApp from './HomeApp';

/** The front page of one site. The server already knows which site it is, so its words are in the page that arrives. */
export function FrontPage({ edition }: { edition: Edition }) {
  return <EditionContext.Provider value={edition}><HomeApp front={edition} /></EditionContext.Provider>;
}
