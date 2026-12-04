import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyAuth, isAuthError } from '@/lib/auth-middleware';
import { grantPurchase } from '@/utils/credits';

export const dynamic = 'force-dynamic';

/** Checks the Razorpay signature, then adds the pack's credits once. Credits come from the stored order. */
export async function POST(req: NextRequest) {
  const auth = await verifyAuth(req);
  if (isAuthError(auth)) return auth;
  try {
    const { orderId, paymentId, signature } = await req.json();
    if (!orderId || !paymentId || !signature) return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });

    const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
    if (!RAZORPAY_KEY_SECRET) return NextResponse.json({ success: false, error: 'Payment not configured' }, { status: 500 });

    const expected = crypto.createHmac('sha256', RAZORPAY_KEY_SECRET).update(orderId + '|' + paymentId).digest('hex');
    if (expected !== signature) return NextResponse.json({ success: false, error: 'Invalid payment signature' }, { status: 400 });

    const order = await getAdminDb().collection('payment_orders').doc(String(orderId)).get();
    if (!order.exists || order.data()?.userId !== auth.userId) return NextResponse.json({ success: false, error: 'Order not found' }, { status: 404 });

    const result = await grantPurchase(auth.userId, String(orderId), String(paymentId), String(order.data()?.packId));
    return NextResponse.json({ success: true, totalCredits: result.balance, added: result.credits });
  } catch (error: unknown) {
    console.error('Verify payment failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ success: false, error: 'Could not add your credits. If money was taken, contact support.' }, { status: 500 });
  }
}
