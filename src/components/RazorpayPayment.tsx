'use client';
import React, { useState } from 'react';
import { authFetch } from '@/utils/authFetch';

declare global {
  interface Window {
    Razorpay: any;
  }
}

export type Pack = { id: string; label: string; credits: number; rupees: number };

/** Buys one credit pack. The server sets the price and the credits; the browser only names the pack. */
export default function RazorpayPayment({ packs, onPaid }: { packs: Pack[]; onPaid: (balance: number) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCheckout = (): Promise<boolean> => new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

  const buy = async (packId: string) => {
    setBusy(packId); setError(null);
    try {
      if (!(await loadCheckout())) throw new Error('Payment service unavailable. Please try again.');
      const res = await authFetch('/api/create-order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ packId }) });
      const order = await res.json();
      if (!order.success) throw new Error(order.error || 'Could not start payment');

      const rzp = new window.Razorpay({
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY,
        amount: order.amount,
        currency: 'INR',
        name: 'neevv',
        description: packs.find(p => p.id === packId)?.label ?? 'Credits',
        order_id: order.orderId,
        handler: async (response: any) => {
          const v = await authFetch('/api/verify-payment', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: response.razorpay_order_id, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature }),
          });
          const result = await v.json();
          if (result.success) onPaid(result.totalCredits);
          else setError(result.error || 'Payment check failed. Contact support.');
          setBusy(null);
        },
        theme: { color: '#4f6f52' },
        modal: { ondismiss: () => setBusy(null) },
      });
      rzp.open();
    } catch (e: any) {
      setError(e?.message || 'Payment failed. Please try again.');
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {packs.map(p => (
          <button key={p.id} disabled={!!busy} onClick={() => buy(p.id)} className="btn btn-sm btn-outline flex-col h-auto py-2">
            <span className="font-semibold">{p.label}</span>
            <span className="text-xs">₹{p.rupees.toLocaleString('en-IN')}{busy === p.id ? ' · opening…' : ''}</span>
          </button>
        ))}
      </div>
      <p className="text-[11px] opacity-60">Secure payment through Razorpay. Credits are added once the payment is confirmed.</p>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
