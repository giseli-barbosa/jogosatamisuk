// apps/server/src/realtime/rateLimit.ts
export class TokenBucket {
  private tokens: number;
  private last: number;

  constructor(private readonly capacity: number, private readonly refillPerSecond: number) {
    this.tokens = capacity;
    this.last = Date.now();
  }

  take(): boolean {
    const now = Date.now();
    const elapsed = (now - this.last) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

const buckets = new Map<string, TokenBucket>();
let sweepTimer: NodeJS.Timeout | null = null;

export function allow(
  socketId: string,
  event: string,
  capacity: number,
  refillPerSecond: number
): boolean {
  const key = socketId + ":" + event;
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = new TokenBucket(capacity, refillPerSecond);
    buckets.set(key, bucket);
  }
  return bucket.take();
}

export function dropSocket(socketId: string): void {
  const prefix = socketId + ":";
  const keys = Array.from(buckets.keys());
  for (let i = 0; i < keys.length; i += 1) {
    if (keys[i].startsWith(prefix)) buckets.delete(keys[i]);
  }
}

export function startRateLimitSweep(
  getAliveSocketIds: () => Iterable<string>,
  intervalMs = 10 * 60_000
): () => void {
  if (sweepTimer) clearInterval(sweepTimer);
  sweepTimer = setInterval(() => {
    const alive = new Set<string>(getAliveSocketIds());
    const keys = Array.from(buckets.keys());
    for (let i = 0; i < keys.length; i += 1) {
      const socketId = keys[i].split(":")[0];
      if (!alive.has(socketId)) buckets.delete(keys[i]);
    }
  }, intervalMs);
  sweepTimer.unref();
  return () => {
    if (sweepTimer) {
      clearInterval(sweepTimer);
      sweepTimer = null;
    }
  };
}

export function stopRateLimitSweep(): void {
  if (sweepTimer) {
    clearInterval(sweepTimer);
    sweepTimer = null;
  }
}

export function resetRateLimits(): void {
  buckets.clear();
}

export function bucketCount(): number {
  return buckets.size;
}