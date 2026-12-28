import { getServerEnv } from "./env";

interface WindowBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, WindowBucket>();
const MAX_TRACKED_KEYS = 5_000;

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "127.0.0.1";
}

export function checkRateLimit(
  key: string,
  overrideMax?: number
): RateLimitResult {
  const env = getServerEnv();
  const limit = overrideMax ?? env.RATE_LIMIT_MAX_REQUESTS;
  const windowMs = env.RATE_LIMIT_WINDOW_MS;
  const now = Date.now();

  // Bound memory in long-lived Node servers without needing a background timer
  if (buckets.size > MAX_TRACKED_KEYS) {
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) {
        buckets.delete(k);
      }
    }
  }

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      resetAt,
      retryAfterSeconds: 0,
    };
  }

  existing.count += 1;
  const allowed = existing.count <= limit;
  const remaining = Math.max(0, limit - existing.count);
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((existing.resetAt - now) / 1000));

  return {
    allowed,
    limit,
    remaining,
    resetAt: existing.resetAt,
    retryAfterSeconds,
  };
}

export function resetRateLimitStore() {
  buckets.clear();
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.floor(result.resetAt / 1000)),
  };
  if (!result.allowed) {
    headers["Retry-After"] = String(result.retryAfterSeconds);
  }
  return headers;
}
