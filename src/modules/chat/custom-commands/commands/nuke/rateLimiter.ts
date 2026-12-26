export function waitAbortable(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (milliseconds <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
  });
}

/**
 * Token-bucket rate limiter for Kick moderation calls.
 * Allows short bursts for fast spam response while pacing sustained waves and backing off on HTTP 429.
 */
export class NukeRateLimiter {
  private readonly capacity: number;
  private readonly refillIntervalMs: number;
  private tokens: number;
  private lastRefillAt = Date.now();
  private backoffUntil = 0;
  private consecutiveRateLimits = 0;

  constructor(capacity = 6, refillIntervalMs = 240) {
    this.capacity = capacity;
    this.refillIntervalMs = refillIntervalMs;
    this.tokens = capacity;
  }

  get isBackingOff(): boolean {
    return this.backoffUntil > Date.now();
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = now - this.lastRefillAt;
    if (elapsed < this.refillIntervalMs) return;
    const added = Math.floor(elapsed / this.refillIntervalMs);
    this.tokens = Math.min(this.capacity, this.tokens + added);
    this.lastRefillAt += added * this.refillIntervalMs;
  }

  recordSuccess(): void {
    this.consecutiveRateLimits = 0;
  }

  recordRateLimit(retryAfterMs: number | null): number {
    this.consecutiveRateLimits = Math.min(4, this.consecutiveRateLimits + 1);
    const now = Date.now();
    const delayMs = Math.max(1500 * 2 ** (this.consecutiveRateLimits - 1), retryAfterMs ?? 0, this.backoffUntil - now);
    this.tokens = 0;
    this.lastRefillAt = now;
    this.backoffUntil = now + delayMs;
    return delayMs;
  }

  async acquire(signal: AbortSignal): Promise<boolean> {
    while (!signal.aborted) {
      const now = Date.now();
      if (this.backoffUntil > now) {
        await waitAbortable(this.backoffUntil - now, signal);
        continue;
      }

      this.refill();
      if (this.tokens >= 1) {
        this.tokens -= 1;
        return true;
      }

      const waitMs = Math.max(25, this.refillIntervalMs - (now - this.lastRefillAt));
      await waitAbortable(waitMs, signal);
    }

    return false;
  }
}
