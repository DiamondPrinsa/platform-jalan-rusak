import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, describe, it } from "node:test";
import {
  GUEST_SESSION_COOKIE_NAME,
  GUEST_SESSION_MAX_AGE_SECONDS,
  getGuestCookieAttributes,
} from "@/features/guest/guest-cookie";
import {
  GuestSessionInvalidError,
  resolveGuestFromToken,
  resolveOrCreateGuestSession,
  rotateGuestSessionToken,
} from "@/features/guest/guest.service";
import { hashGuestToken } from "@/features/guest/guest-token";
import { prisma } from "@/lib/prisma";
import { RateLimitExceededError } from "@/lib/security/rate-limit";
import { clearRateLimits } from "./test-helpers";

describe("Guest Identity & Session Management", () => {
  const createdGuestIds: string[] = [];
  const createdReportIds: string[] = [];
  const createdRegionCodes: { provinceId?: string; regencyId?: string } = {};

  beforeEach(async () => {
    await clearRateLimits();
  });

  after(async () => {
    if (createdReportIds.length > 0) {
      await prisma.report.deleteMany({
        where: { id: { in: createdReportIds } },
      });
    }
    if (createdRegionCodes.regencyId) {
      await prisma.regency.deleteMany({
        where: { id: createdRegionCodes.regencyId },
      });
    }
    if (createdRegionCodes.provinceId) {
      await prisma.province.deleteMany({
        where: { id: createdRegionCodes.provinceId },
      });
    }
    if (createdGuestIds.length > 0) {
      await prisma.guestSession.deleteMany({
        where: { guestId: { in: createdGuestIds } },
      });
      await prisma.guest.deleteMany({
        where: { id: { in: createdGuestIds } },
      });
    }
    await clearRateLimits();
    await prisma.$disconnect();
  });

  it("creates a Guest and stores only SHA-256 hash in PostgreSQL", async () => {
    const result = await resolveOrCreateGuestSession({
      rawToken: undefined,
      clientIdentifier: "127.0.0.1",
    });
    createdGuestIds.push(result.guest.id);

    assert.equal(result.isNew, true);
    assert.ok(result.rawTokenToSet);
    assert.ok(result.rawTokenToSet.length >= 43); // 32 bytes in base64url

    const dbSession = await prisma.guestSession.findUnique({
      where: { id: result.session.id },
      select: { tokenHash: true, guestId: true, revokedAt: true },
    });

    assert.ok(dbSession);
    assert.equal(dbSession.guestId, result.guest.id);
    assert.equal(dbSession.revokedAt, null);
    assert.notEqual(dbSession.tokenHash, result.rawTokenToSet);
    assert.equal(dbSession.tokenHash, hashGuestToken(result.rawTokenToSet));
  });

  it("uses __Host-guest_session cookie attributes conforming to RFC 6265bis", () => {
    assert.equal(GUEST_SESSION_COOKIE_NAME, "__Host-guest_session");
    const attrs = getGuestCookieAttributes();
    assert.equal(attrs.httpOnly, true);
    assert.equal(attrs.secure, true);
    assert.equal(attrs.sameSite, "lax");
    assert.equal(attrs.path, "/");
    assert.equal(attrs.maxAge, GUEST_SESSION_MAX_AGE_SECONDS);
    assert.equal("domain" in attrs, false);
  });

  it("resolves the same Guest for an existing valid token and throttles lastSeenAt writes", async () => {
    const t0 = new Date();
    const created = await resolveOrCreateGuestSession({
      rawToken: undefined,
      clientIdentifier: "127.0.0.1",
      now: t0,
    });
    createdGuestIds.push(created.guest.id);

    // 5 minutes later: within 15m throttle window -> no DB write, same guest
    const t1 = new Date(created.guest.lastSeenAt.getTime() + 5 * 60 * 1000);
    const same = await resolveOrCreateGuestSession({
      rawToken: created.rawTokenToSet,
      clientIdentifier: "127.0.0.1",
      now: t1,
    });
    assert.equal(same.isNew, false);
    assert.equal(same.guest.id, created.guest.id);
    assert.equal(same.rawTokenToSet, undefined);
    assert.equal(
      same.guest.lastSeenAt.getTime(),
      created.guest.lastSeenAt.getTime()
    );

    // 20 minutes after DB lastSeenAt: updates lastSeenAt
    const t2 = new Date(created.guest.lastSeenAt.getTime() + 20 * 60 * 1000);
    const refreshed = await resolveOrCreateGuestSession({
      rawToken: created.rawTokenToSet,
      clientIdentifier: "127.0.0.1",
      now: t2,
    });
    assert.equal(refreshed.guest.id, created.guest.id);
    assert.equal(refreshed.guest.lastSeenAt.getTime(), t2.getTime());
  });

  it("rejects expired and revoked guest tokens", async () => {
    const created = await resolveOrCreateGuestSession({
      rawToken: undefined,
      clientIdentifier: "127.0.0.1",
    });
    createdGuestIds.push(created.guest.id);

    // Expire session while respecting chk_guest_sessions_expires_after_created
    await prisma.guestSession.update({
      where: { id: created.session.id },
      data: {
        createdAt: new Date(Date.now() - 20_000),
        expiresAt: new Date(Date.now() - 10_000),
      },
    });

    assert.equal(await resolveGuestFromToken(created.rawTokenToSet), null);

    // Restore expiry, then revoke session
    await prisma.guestSession.update({
      where: { id: created.session.id },
      data: {
        expiresAt: new Date(Date.now() + 86_400_000),
        revokedAt: new Date(),
      },
    });

    assert.equal(await resolveGuestFromToken(created.rawTokenToSet), null);
    await assert.rejects(
      () =>
        rotateGuestSessionToken({
          rawToken: created.rawTokenToSet,
          clientIdentifier: "127.0.0.1",
        }),
      (err: unknown) => err instanceof GuestSessionInvalidError
    );
  });

  it("rotates token atomically, preserves Guest identity, rejects old token, and keeps linked reports intact", async () => {
    const created = await resolveOrCreateGuestSession({
      rawToken: undefined,
      clientIdentifier: "127.0.0.1",
    });
    createdGuestIds.push(created.guest.id);

    // Create minimal geographic master + category + report linked to this Guest
    const suffix = randomUUID().slice(0, 6);
    const provinceId = `T${suffix.slice(0, 4)}`;
    const regencyId = `T${suffix}`;
    createdRegionCodes.provinceId = provinceId;
    createdRegionCodes.regencyId = regencyId;

    await prisma.province.create({ data: { id: provinceId, name: "Test Province" } });
    await prisma.regency.create({
      data: { id: regencyId, provinceId, name: "Test Regency" },
    });

    const category = await prisma.damageCategory.findFirst({
      select: { id: true },
    });
    assert.ok(category);

    const report = await prisma.report.create({
      data: {
        publicCode: `RPT-${suffix.toUpperCase()}`,
        guestId: created.guest.id,
        categoryId: category.id,
        title: "Test Pothole Report",
        description: "Test report to verify guest session rotation preserves reports.",
        address: "Jl. Test No. 1",
        locationSource: "MANUAL",
        provinceId,
        regencyId,
      },
      select: { id: true, guestId: true },
    });
    createdReportIds.push(report.id);

    const rotated = await rotateGuestSessionToken({
      rawToken: created.rawTokenToSet,
      clientIdentifier: "127.0.0.1",
    });

    assert.equal(rotated.guest.id, created.guest.id);
    assert.ok(rotated.rawTokenToSet);
    assert.notEqual(rotated.rawTokenToSet, created.rawTokenToSet);

    // Old token is revoked and rejected
    assert.equal(await resolveGuestFromToken(created.rawTokenToSet), null);
    // New token resolves same Guest
    const resolvedNew = await resolveGuestFromToken(rotated.rawTokenToSet);
    assert.ok(resolvedNew);
    assert.equal(resolvedNew.guest.id, created.guest.id);

    // Report remains linked to the same Guest
    const persistedReport = await prisma.report.findUnique({
      where: { id: report.id },
      select: { guestId: true },
    });
    assert.equal(persistedReport?.guestId, created.guest.id);
  });

  it("enforces rate limiting on guest session creation", async () => {
    const clientIp = "203.0.113.55";
    for (let i = 0; i < 20; i += 1) {
      const created = await resolveOrCreateGuestSession({
        rawToken: undefined,
        clientIdentifier: clientIp,
      });
      createdGuestIds.push(created.guest.id);
    }

    await assert.rejects(
      () =>
        resolveOrCreateGuestSession({
          rawToken: undefined,
          clientIdentifier: clientIp,
        }),
      (err: unknown) => err instanceof RateLimitExceededError
    );
  });
});
