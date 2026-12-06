import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { isAdmin } from '@/utils/admin';
import { getAdminDb } from '@/lib/firebase-admin';
import { USD_INR } from '@/utils/costLog';

export const dynamic = 'force-dynamic';

const LIMIT = 8000;

/** GET ?days=30: what the AI calls cost, by action and by day, next to the credits given away, spent and bought. Admin only. */
export async function GET(request: NextRequest) {
  const auth = await verifyAuth(request);
  if (isAuthError(auth)) return auth;
  if (!isAdmin(auth)) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const days = Math.min(90, Math.max(1, Math.floor(Number(request.nextUrl.searchParams.get('days'))) || 30));
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const db = getAdminDb();
  try {
    const [costs, ledger] = await Promise.all([
      db.collection('api_costs').where('at', '>=', since).limit(LIMIT).get(),
      db.collection('credit_ledger').where('at', '>=', since).limit(LIMIT).get(),
    ]);
    const byAction: Record<string, { calls: number; failed: number; inr: number }> = {};
    const byDay: Record<string, number> = {};
    const byUser: Record<string, number> = {};
    let total = 0;
    costs.forEach(d => {
      const c = d.data();
      const a = (byAction[c.action] ??= { calls: 0, failed: 0, inr: 0 });
      a.calls++; if (c.ok === false) a.failed++; a.inr += c.inr ?? 0;
      total += c.inr ?? 0;
      const day = String(c.at).slice(0, 10);
      byDay[day] = (byDay[day] ?? 0) + (c.inr ?? 0);
      byUser[c.userId] = (byUser[c.userId] ?? 0) + (c.inr ?? 0);
    });
    const credits = { free: 0, bought: 0, spentPictures: 0, spentClips: 0 };
    ledger.forEach(d => {
      const e = d.data();
      const r = String(e.reason);
      if (r === 'welcome' || r === 'beta-topup' || r === 'admin-grant') credits.free += e.delta;
      else if (r.startsWith('purchase')) credits.bought += e.delta;
      else if (r === 'restyle') credits.spentPictures++;
      else if (r === 'walkthrough') credits.spentClips++;
    });
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const restyleInr = byAction.restyle?.inr ?? 0;
    return NextResponse.json({
      success: true, days, usdInr: USD_INR, truncated: costs.size >= LIMIT || ledger.size >= LIMIT,
      totalInr: r2(total),
      byAction: Object.entries(byAction).map(([action, v]) => ({ action, calls: v.calls, failed: v.failed, inr: r2(v.inr) })).sort((a, b) => b.inr - a.inr),
      byDay: Object.entries(byDay).sort().map(([day, inr]) => ({ day, inr: r2(inr) })),
      topUsers: Object.entries(byUser).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([u, inr]) => ({ user: u.slice(0, 6) + '…', inr: r2(inr) })),
      credits,
      /** All picture costs (kept or not) divided by pictures customers kept. */
      costPerKeptPicture: credits.spentPictures ? r2(restyleInr / credits.spentPictures) : null,
    });
  } catch (e: any) {
    console.error('Cost report failed:', e?.message);
    return NextResponse.json({ error: 'Could not build the report.' }, { status: 500 });
  }
}
