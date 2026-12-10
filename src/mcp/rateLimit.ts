/**
 * Fixed-window request limit per API key. Each key may make `limit` requests per `windowMs`.
 * State is in memory, so each server instance counts on its own: with several Cloud Run instances
 * a key can make up to limit x instances requests a minute. Keep the instance count low, or move the
 * counts to a shared store, before relying on this for billing.
 */
export class KeyRateLimiter {
  private windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number = 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Returns null if the request is allowed, or the seconds to wait before retrying. */
  check(key: string): number | null {
    const t = this.now();
    if (this.windows.size > 10_000) this.prune(t);
    const w = this.windows.get(key);
    if (!w || t - w.start >= this.windowMs) {
      this.windows.set(key, { start: t, count: 1 });
      return null;
    }
    if (w.count < this.limit) {
      w.count++;
      return null;
    }
    return Math.max(1, Math.ceil((w.start + this.windowMs - t) / 1000));
  }

  private prune(t: number): void {
    for (const [k, w] of this.windows) if (t - w.start >= this.windowMs) this.windows.delete(k);
  }
}
