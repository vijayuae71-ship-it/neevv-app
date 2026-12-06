import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { isAdmin } from '@/utils/admin';
import { grantAdmin } from '@/utils/credits';

export const dynamic = 'force-dynamic';

/** POST { amount }: an admin adds test credits to their own account (1 to 1000). Anyone else gets a 403. */
export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!isAdmin(auth)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const { amount } = await request.json().catch(() => ({ amount: 100 }));
  const n = Math.floor(Number(amount));
  if (!(n >= 1 && n <= 1000)) return NextResponse.json({ error: 'Choose an amount from 1 to 1000.' }, { status: 400 });
  const balance = await grantAdmin(auth.userId, n);
  console.log(`Admin credits added: ${n}`);
  return NextResponse.json({ success: true, added: n, balance });
}
