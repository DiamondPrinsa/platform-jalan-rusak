import { prisma } from "@/lib/prisma";

export interface RateLimitRule {
  windowSeconds: number;
  maxRequests: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number | null;
}

interface RateLimitRow {
  count: number;
  last_request: bigint | number;
}

export class RateLimitExceededError extends Error {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, message = "Too many requests. Please try again later.") {
    super(message);
    this.name = "RateLimitExceededError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Atomically checks and increments a rate-limit bucket in PostgreSQL (`rate_limits`).
 * Safe across multiple application instances.
 */
export async function consumeRateLimit(
  key: string,
  rule: RateLimitRule
): Promise<RateLimitDecision> {
  const nowMs = Date.now();
  const windowMs = rule.windowSeconds * 1000;

  const rows = await prisma.$queryRaw<RateLimitRow[]>`
    INSERT INTO "rate_limits" ("id", "key", "count", "last_request")
    VALUES (gen_random_uuid(), ${key}, 1, ${BigInt(nowMs)})
    ON CONFLICT ("key") DO UPDATE
    SET
      "count" = CASE
        WHEN ${BigInt(nowMs)} - "rate_limits"."last_request" >= ${BigInt(windowMs)} THEN 1
        ELSE "rate_limits"."count" + 1
      END,
      "last_request" = CASE
        WHEN ${BigInt(nowMs)} - "rate_limits"."last_request" >= ${BigInt(windowMs)} THEN ${BigInt(nowMs)}
        ELSE "rate_limits"."last_request"
      END
    RETURNING "count", "last_request"
  `;

  const row = rows[0];
  if (!row) {
    return { allowed: true, count: 1, retryAfterSeconds: null };
  }

  const lastRequestMs = Number(row.last_request);
  const count = Number(row.count);

  if (count > rule.maxRequests) {
    const remainingMs = Math.max(1000, lastRequestMs + windowMs - nowMs);
    return {
      allowed: false,
      count,
      retryAfterSeconds: Math.ceil(remainingMs / 1000),
    };
  }

  return {
    allowed: true,
    count,
    retryAfterSeconds: null,
  };
}

export async function enforceRateLimit(
  key: string,
  rule: RateLimitRule
): Promise<void> {
  const decision = await consumeRateLimit(key, rule);
  if (!decision.allowed) {
    throw new RateLimitExceededError(decision.retryAfterSeconds ?? rule.windowSeconds);
  }
}
