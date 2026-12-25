import { NextResponse, type NextRequest } from 'next/server';

/**
 * One site. The architect edition is neevv.in/architects.
 * - architects.neevv.in sends people to neevv.in/architects (same path).
 * - /architects and /architects/* are served by the app's normal pages, with the prefix removed.
 */
export function middleware(req: NextRequest) {
  const url = req.nextUrl.clone();
  const host = (req.headers.get('host') || '').toLowerCase();

  if (host.startsWith('architects.')) {
    const path = url.pathname === '/' ? '' : url.pathname;
    return NextResponse.redirect(new URL(`https://neevv.in/architects${path}${url.search}`), 308);
  }

  if (url.pathname === '/architects' || url.pathname.startsWith('/architects/')) {
    url.pathname = url.pathname.slice('/architects'.length) || '/';
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  // Skip Next internals, API routes and files with an extension (images, video, fonts).
  matcher: ['/((?!_next/|api/|.*\\..*).*)'],
};
