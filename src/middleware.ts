import { NextResponse, type NextRequest } from 'next/server';
import { editionForHost } from '@/utils/edition';

/** neevv.in and architects.neevv.in share the address "/". This picks the front page that belongs to the site. */
export function middleware(req: NextRequest) {
  // Firebase Hosting passes on the address the person typed in these headers
  const host = req.headers.get('x-fh-requested-host') || req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  if (editionForHost(host, req.nextUrl.search) !== 'architect') return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = '/studio-home';
  return NextResponse.rewrite(url);
}

export const config = { matcher: '/' };
