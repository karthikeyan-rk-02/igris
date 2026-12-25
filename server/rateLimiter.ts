interface RateBucket {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  private readonly windowMs: number;
  private readonly maxRequests: number;

  constructor(windowMs: number, maxRequests: number) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
  }

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const cutoff = now - this.windowMs;
    const existing = this.buckets.get(key);
    const active = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(key, { timestamps: active });
      return { allowed: false, retryAfterSec };
    }

    active.push(now);
    this.buckets.set(key, { timestamps: active });

    // Periodically prune stale IP entries to keep memory bounded
    if (this.buckets.size > 2000) {
      for (const [entryKey, bucket] of this.buckets.entries()) {
        if (bucket.timestamps.every((t) => t <= cutoff)) {
          this.buckets.delete(entryKey);
        }
      }
    }

    return { allowed: true, retryAfterSec: 0 };
  }
}
