import { GUEST_SESSION_MAX_AGE_SECONDS } from "@/features/guest/guest-cookie";
import {
  createGuestWithSession,
  findGuestSessionByTokenHash,
  rotateGuestSessionAtomic,
  touchGuestLastSeen,
  type GuestSessionWithGuest,
} from "@/features/guest/guest.repository";
import {
  generateGuestToken,
  hashGuestToken,
  isValidGuestTokenFormat,
} from "@/features/guest/guest-token";
import type { GuestServiceResolution } from "@/features/guest/guest.types";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const GUEST_LAST_SEEN_THROTTLE_MS = 15 * 60 * 1000; // 15 minutes

export const GUEST_CREATE_RATE_LIMIT = {
  windowSeconds: 60,
  maxRequests: 20,
} as const;

export const GUEST_ROTATE_RATE_LIMIT = {
  windowSeconds: 60,
  maxRequests: 10,
} as const;

export class GuestSessionInvalidError extends Error {
  constructor(message = "Guest session is missing, expired, or revoked.") {
    super(message);
    this.name = "GuestSessionInvalidError";
  }
}

function buildGuestExpiresAt(now: Date): Date {
  return new Date(now.getTime() + GUEST_SESSION_MAX_AGE_SECONDS * 1000);
}

/**
 * Resolves an existing valid guest session from a raw cookie token.
 * Updates `guests.last_seen_at` only when the throttle interval has elapsed.
 */
export async function resolveGuestFromToken(
  rawToken: string | undefined | null,
  now = new Date()
): Promise<GuestSessionWithGuest | null> {
  if (!isValidGuestTokenFormat(rawToken)) {
    return null;
  }

  const tokenHash = hashGuestToken(rawToken);
  const record = await findGuestSessionByTokenHash(tokenHash);
  if (!record) {
    return null;
  }

  if (record.session.revokedAt !== null) {
    return null;
  }

  if (record.session.expiresAt.getTime() <= now.getTime()) {
    return null;
  }

  const elapsedMs = now.getTime() - record.guest.lastSeenAt.getTime();
  if (elapsedMs >= GUEST_LAST_SEEN_THROTTLE_MS) {
    await touchGuestLastSeen(record.guest.id, now);
    return {
      session: record.session,
      guest: {
        ...record.guest,
        lastSeenAt: now,
      },
    };
  }

  return record;
}

/**
 * Resolves the guest from `rawToken`, or creates a new Guest and GuestSession
 * transactionally when missing, expired, or revoked.
 */
export async function resolveOrCreateGuestSession(params: {
  rawToken: string | undefined | null;
  clientIdentifier: string;
  now?: Date;
}): Promise<GuestServiceResolution> {
  const now = params.now ?? new Date();
  const existing = await resolveGuestFromToken(params.rawToken, now);
  if (existing) {
    return {
      guest: existing.guest,
      session: existing.session,
      isNew: false,
    };
  }

  await enforceRateLimit(
    `guest:session:create|${params.clientIdentifier}`,
    GUEST_CREATE_RATE_LIMIT
  );

  const rawToken = generateGuestToken();
  const tokenHash = hashGuestToken(rawToken);
  const expiresAt = buildGuestExpiresAt(now);

  const created = await createGuestWithSession({
    tokenHash,
    expiresAt,
  });

  return {
    guest: created.guest,
    session: created.session,
    isNew: true,
    rawTokenToSet: rawToken,
  };
}

/**
 * Rotates an active guest session token atomically, revoking the old session
 * while preserving the Guest identity and all associated reports/comments.
 */
export async function rotateGuestSessionToken(params: {
  rawToken: string | undefined | null;
  clientIdentifier: string;
  now?: Date;
}): Promise<GuestServiceResolution> {
  const now = params.now ?? new Date();
  const existing = await resolveGuestFromToken(params.rawToken, now);
  if (!existing) {
    throw new GuestSessionInvalidError();
  }

  await enforceRateLimit(
    `guest:session:rotate|${params.clientIdentifier}|${existing.guest.id}`,
    GUEST_ROTATE_RATE_LIMIT
  );

  const newRawToken = generateGuestToken();
  const newTokenHash = hashGuestToken(newRawToken);
  const newExpiresAt = buildGuestExpiresAt(now);

  const rotated = await rotateGuestSessionAtomic({
    oldSessionId: existing.session.id,
    guestId: existing.guest.id,
    newTokenHash,
    newExpiresAt,
    now,
  });

  if (!rotated) {
    throw new GuestSessionInvalidError();
  }

  return {
    guest: rotated.guest,
    session: rotated.session,
    isNew: false,
    rawTokenToSet: newRawToken,
  };
}
