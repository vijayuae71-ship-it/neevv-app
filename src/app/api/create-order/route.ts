import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { PACKS } from '@/utils/credits';
import { getProfile } from '@/utils/customerProfile';

export const dynamic = 'force-dynamic';

/** Starts a Razorpay order for one credit pack. The price and credits come from the server's pack list. */
export async function POST(req: NextRequest) {
  const auth = await verifyAuth(req);
  if (isAuthError(auth)) return auth;
  try {
    if (!auth.signedIn) return NextResponse.json({ success: false, code: 'signin_required', error: 'Please sign in with Google to buy credits.' }, { status: 403 });
    const { packId } = await req.json();
    const pack = PACKS[String(packId)];
    if (!pack) return NextResponse.json({ success: false, error: 'Please choose a credit pack.' }, { status: 400 });
    if (!(await getProfile(auth.userId))) {
      return NextResponse.json({ success: false, code: 'profile_required', error: 'Please add your details before buying credits.' }, { status: 403 });
    }

    const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
    const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
    if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
      return NextResponse.json({ success: false, error: 'Payment not configured' }, { status: 500 });
    }

    const orderRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Basic ' + Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64'),
      },
      body: JSON.stringify({
        amount: pack.paise,
        currency: 'INR',
        receipt: `neevv_${Date.now()}`,
        notes: { packId: String(packId) },
      }),
    });
    const order = await orderRes.json();
    if (order.error || !order.id) {
      return NextResponse.json({ success: false, error: order.error?.description || 'Could not start payment' }, { status: 500 });
    }

    // remember what this order buys, so the verification step never trusts the browser for it
    await getAdminDb().collection('payment_orders').doc(order.id).set({
      userId: auth.userId, packId: String(packId), credits: pack.credits, paise: pack.paise, granted: false, createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, orderId: order.id, amount: order.amount, currency: order.currency });
  } catch (error: any) {
    console.error('Create order failed:', error?.message);
    return NextResponse.json({ success: false, error: 'Could not start payment. Please try again.' }, { status: 500 });
  }
}
