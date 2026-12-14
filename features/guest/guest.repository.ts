import { prisma } from "@/lib/prisma";
import type { GuestIdentity, GuestSessionRecord } from "@/features/guest/guest.types";

export interface GuestSessionWithGuest {
  session: GuestSessionRecord;
  guest: GuestIdentity;
}

export async function findGuestSessionByTokenHash(
  tokenHash: string
): Promise<GuestSessionWithGuest | null> {
  const row = await prisma.guestSession.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      guestId: true,
      expiresAt: true,
      revokedAt: true,
      createdAt: true,
      guest: {
        select: {
          id: true,
          createdAt: true,
          lastSeenAt: true,
        },
      },
    },
  });

  if (!row) {
    return null;
  }

  return {
    session: {
      id: row.id,
      guestId: row.guestId,
      expiresAt: row.expiresAt,
      revokedAt: row.revokedAt,
      createdAt: row.createdAt,
    },
    guest: row.guest,
  };
}

export async function createGuestWithSession(params: {
  tokenHash: string;
  expiresAt: Date;
}): Promise<GuestSessionWithGuest> {
  return prisma.$transaction(async (tx) => {
    const guest = await tx.guest.create({
      data: {},
      select: {
        id: true,
        createdAt: true,
        lastSeenAt: true,
      },
    });

    const session = await tx.guestSession.create({
      data: {
        guestId: guest.id,
        tokenHash: params.tokenHash,
        expiresAt: params.expiresAt,
      },
      select: {
        id: true,
        guestId: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });

    return { guest, session };
  });
}

export async function touchGuestLastSeen(
  guestId: string,
  lastSeenAt: Date
): Promise<void> {
  await prisma.guest.update({
    where: { id: guestId },
    data: { lastSeenAt },
    select: { id: true },
  });
}

/**
 * Atomically revokes an active guest session and inserts a replacement session
 * preserving the same Guest identity.
 */
export async function rotateGuestSessionAtomic(params: {
  oldSessionId: string;
  guestId: string;
  newTokenHash: string;
  newExpiresAt: Date;
  now: Date;
}): Promise<GuestSessionWithGuest | null> {
  return prisma.$transaction(async (tx) => {
    const revoked = await tx.guestSession.updateMany({
      where: {
        id: params.oldSessionId,
        guestId: params.guestId,
        revokedAt: null,
        expiresAt: { gt: params.now },
      },
      data: {
        revokedAt: params.now,
      },
    });

    if (revoked.count !== 1) {
      return null;
    }

    const session = await tx.guestSession.create({
      data: {
        guestId: params.guestId,
        tokenHash: params.newTokenHash,
        expiresAt: params.newExpiresAt,
      },
      select: {
        id: true,
        guestId: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });

    const guest = await tx.guest.update({
      where: { id: params.guestId },
      data: { lastSeenAt: params.now },
      select: {
        id: true,
        createdAt: true,
        lastSeenAt: true,
      },
    });

    return { guest, session };
  });
}
