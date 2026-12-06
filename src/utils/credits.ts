import { getAdminDb } from '@/lib/firebase-admin';

/**
 * Credit wallet (server only). Credits are spent only on new AI work; a repeat of an identical
 * request is served from the saved result and costs nothing.
 *
 * Prices here are placeholders for the beta. Change them in this file only.
 */
export const WELCOME_CREDITS = 50;
/** Beta only: credits added automatically once the customer has filled in their details. Set to 0 to switch off. */
export const BETA_TOPUP_CREDITS = 100;
export const COSTS = { restyle: 15, walkthrough: 30 } as const;
export type CreditAction = keyof typeof COSTS;

/** Credit packs sold through Razorpay. Amounts are in paise. The browser sends only the pack id. */
export const PACKS: Record<string, { label: string; credits: number; paise: number }> = {
  starter: { label: '100 credits', credits: 100, paise: 9900 },
  standard: { label: '300 credits', credits: 300, paise: 24900 },
  pro: { label: '1000 credits', credits: 1000, paise: 69900 },
};

export type Wallet = { balance: number; welcomeGranted: boolean };

/**
 * Reads the balance and grants the welcome credits once per user.
 * Only a real sign-in (Google) gets them: automatic anonymous accounts would let anyone
 * clear their browser and start again.
 */
export async function ensureWallet(userId: string, signedIn: boolean): Promise<Wallet> {
  const db = getAdminDb();
  const ref = db.collection('credits').doc(userId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() || {};
    if (data.welcomeGranted || !signedIn) return { balance: Number(data.balance ?? data.credits ?? 0), welcomeGranted: !!data.welcomeGranted };
    const balance = Number(data.balance ?? data.credits ?? 0) + WELCOME_CREDITS;
    tx.set(ref, { balance, welcomeGranted: true, userId, updatedAt: new Date().toISOString() }, { merge: true });
    tx.set(db.collection('credit_ledger').doc(), { userId, delta: WELCOME_CREDITS, reason: 'welcome', balanceAfter: balance, at: new Date().toISOString() });
    return { balance, welcomeGranted: true };
  });
}

export async function getBalance(userId: string, signedIn: boolean): Promise<number> {
  return (await ensureWallet(userId, signedIn)).balance;
}

/**
 * Takes the credits for one action. Returns false if the balance is too low (nothing is taken).
 * Use refund() if the AI call fails after this.
 */
export async function spend(userId: string, action: CreditAction, ref: string, signedIn: boolean): Promise<{ ok: boolean; balance: number }> {
  await ensureWallet(userId, signedIn);
  const db = getAdminDb();
  const wallet = db.collection('credits').doc(userId);
  const cost = COSTS[action];
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(wallet);
    const balance = Number(snap.data()?.balance ?? 0);
    if (balance < cost) return { ok: false, balance };
    const next = balance - cost;
    tx.set(wallet, { balance: next, updatedAt: new Date().toISOString() }, { merge: true });
    tx.set(db.collection('credit_ledger').doc(), { userId, delta: -cost, reason: action, ref, balanceAfter: next, at: new Date().toISOString() });
    return { ok: true, balance: next };
  });
}

/** Gives back the credits for an action whose AI call failed. */
export async function refund(userId: string, action: CreditAction, ref: string): Promise<void> {
  const db = getAdminDb();
  const wallet = db.collection('credits').doc(userId);
  const cost = COSTS[action];
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(wallet);
    const next = Number(snap.data()?.balance ?? 0) + cost;
    tx.set(wallet, { balance: next, updatedAt: new Date().toISOString() }, { merge: true });
    tx.set(db.collection('credit_ledger').doc(), { userId, delta: cost, reason: `refund-${action}`, ref, balanceAfter: next, at: new Date().toISOString() });
  });
}

/** Beta: adds the top-up once, when the customer's details are saved. Returns the credits added (0 if already done). */
export async function grantBetaTopup(userId: string, signedIn: boolean): Promise<{ added: number; balance: number }> {
  await ensureWallet(userId, signedIn);
  if (!signedIn || BETA_TOPUP_CREDITS <= 0) return { added: 0, balance: (await getBalance(userId, signedIn)) };
  const db = getAdminDb();
  const wallet = db.collection('credits').doc(userId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(wallet);
    const data = snap.data() || {};
    const balance = Number(data.balance ?? 0);
    if (data.betaTopupGranted) return { added: 0, balance };
    const next = balance + BETA_TOPUP_CREDITS;
    tx.set(wallet, { balance: next, betaTopupGranted: true, updatedAt: new Date().toISOString() }, { merge: true });
    tx.set(db.collection('credit_ledger').doc(), { userId, delta: BETA_TOPUP_CREDITS, reason: 'beta-topup', balanceAfter: next, at: new Date().toISOString() });
    return { added: BETA_TOPUP_CREDITS, balance: next };
  });
}

/** Admin only (the caller checks): adds test credits to the owner's own wallet and records it in the history. */
export async function grantAdmin(userId: string, amount: number): Promise<number> {
  const db = getAdminDb();
  const wallet = db.collection('credits').doc(userId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(wallet);
    const next = Number(snap.data()?.balance ?? 0) + amount;
    tx.set(wallet, { balance: next, userId, updatedAt: new Date().toISOString() }, { merge: true });
    tx.set(db.collection('credit_ledger').doc(), { userId, delta: amount, reason: 'admin-grant', balanceAfter: next, at: new Date().toISOString() });
    return next;
  });
}

/** Adds credits for a verified payment. Runs once per order id. */
export async function grantPurchase(userId: string, orderId: string, paymentId: string, packId: string): Promise<{ balance: number; credits: number }> {
  const pack = PACKS[packId];
  if (!pack) throw new Error('Unknown pack');
  const db = getAdminDb();
  const order = db.collection('payment_orders').doc(orderId);
  const wallet = db.collection('credits').doc(userId);
  return db.runTransaction(async (tx) => {
    const o = await tx.get(order);
    if (!o.exists) throw new Error('Unknown order');
    const od = o.data()!;
    if (od.userId !== userId) throw new Error('Order does not belong to this user');
    if (od.granted) {
      const w = await tx.get(wallet);
      return { balance: Number(w.data()?.balance ?? 0), credits: 0 };
    }
    const w = await tx.get(wallet);
    const balance = Number(w.data()?.balance ?? 0) + pack.credits;
    tx.set(wallet, { balance, updatedAt: new Date().toISOString() }, { merge: true });
    tx.set(order, { granted: true, paymentId, grantedAt: new Date().toISOString() }, { merge: true });
    tx.set(db.collection('credit_ledger').doc(), { userId, delta: pack.credits, reason: `purchase-${packId}`, ref: paymentId, balanceAfter: balance, at: new Date().toISOString() });
    return { balance, credits: pack.credits };
  });
}
