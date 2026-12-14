import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, describe, it } from "node:test";
import { getCurrentAdminFromHeaders } from "@/lib/auth/admin-session";
import {
  bootstrapSuperAdmin,
  provisionAdminBySuperAdmin,
} from "@/lib/auth/admin-provisioning";
import { auth } from "@/lib/auth/auth";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { prisma } from "@/lib/prisma";
import {
  cleanupTestAdmin,
  clearRateLimits,
  createTestAdmin,
  signInViaAuthHandler,
} from "./test-helpers";

describe("Admin Authentication & Provisioning", () => {
  const createdUserIds: string[] = [];

  beforeEach(async () => {
    await clearRateLimits();
  });

  after(async () => {
    await cleanupTestAdmin(createdUserIds);
    await clearRateLimits();
    await prisma.$disconnect();
  });

  it("authenticates an active administrator with valid credentials and sets secure cookie attributes", async () => {
    const admin = await createTestAdmin({ role: "SUPER_ADMIN" });
    createdUserIds.push(admin.userId);

    const { response, cookieHeader } = await signInViaAuthHandler(
      admin.email,
      admin.password
    );
    assert.equal(response.status, 200);

    const setCookie = response.headers.get("set-cookie") ?? "";
    assert.ok(setCookie.includes("HttpOnly"));
    assert.ok(setCookie.includes("SameSite=Lax"));
    assert.ok(setCookie.includes("Path=/"));

    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(JSON.stringify(body).includes("passwordHash"), false);
    assert.equal(JSON.stringify(body).includes(admin.password), false);

    const headers = new Headers({ cookie: cookieHeader });
    const currentAdmin = await getCurrentAdminFromHeaders(headers);
    assert.ok(currentAdmin);
    assert.equal(currentAdmin.id, admin.adminId);
    assert.equal(currentAdmin.userId, admin.userId);
    assert.equal(currentAdmin.email, admin.email);
    assert.equal(currentAdmin.role, "SUPER_ADMIN");
  });

  it("returns the same generic 401 error for invalid password and unknown email", async () => {
    const admin = await createTestAdmin({ role: "VERIFIER" });
    createdUserIds.push(admin.userId);

    const invalidPass = await signInViaAuthHandler(
      admin.email,
      "WrongPassword123!"
    );
    assert.equal(invalidPass.response.status, 401);
    const invalidPassBody = (await invalidPass.response.json()) as {
      code?: string;
      message?: string;
    };

    const unknownEmail = await signInViaAuthHandler(
      `missing-${randomUUID().slice(0, 8)}@example.test`,
      "WrongPassword123!"
    );
    assert.equal(unknownEmail.response.status, 401);
    const unknownEmailBody = (await unknownEmail.response.json()) as {
      code?: string;
      message?: string;
    };

    assert.equal(invalidPassBody.code, "INVALID_EMAIL_OR_PASSWORD");
    assert.equal(unknownEmailBody.code, "INVALID_EMAIL_OR_PASSWORD");
    assert.equal(invalidPassBody.message, unknownEmailBody.message);
  });

  it("rejects inactive administrators on login and revokes access immediately if deactivated mid-session", async () => {
    const inactive = await createTestAdmin({
      role: "OPERATOR",
      isActive: false,
    });
    createdUserIds.push(inactive.userId);

    const inactiveAttempt = await signInViaAuthHandler(
      inactive.email,
      inactive.password
    );
    assert.equal(inactiveAttempt.response.status, 401);
    assert.equal(inactiveAttempt.cookieHeader, "");

    const sessionCount = await prisma.session.count({
      where: { userId: inactive.userId },
    });
    assert.equal(sessionCount, 0);

    // Active admin logs in, then is deactivated
    const active = await createTestAdmin({ role: "OPERATOR", isActive: true });
    createdUserIds.push(active.userId);

    const { response, cookieHeader } = await signInViaAuthHandler(
      active.email,
      active.password
    );
    assert.equal(response.status, 200);

    const headers = new Headers({ cookie: cookieHeader });
    assert.ok(await getCurrentAdminFromHeaders(headers));

    await prisma.admin.update({
      where: { id: active.adminId },
      data: { isActive: false },
    });

    assert.equal(await getCurrentAdminFromHeaders(headers), null);
  });

  it("revokes session on logout and rejects reuse of revoked or expired sessions", async () => {
    const admin = await createTestAdmin({ role: "VERIFIER" });
    createdUserIds.push(admin.userId);

    const { response, cookieHeader } = await signInViaAuthHandler(
      admin.email,
      admin.password
    );
    assert.equal(response.status, 200);
    const headers = new Headers({ cookie: cookieHeader });
    assert.ok(await getCurrentAdminFromHeaders(headers));

    // Logout revokes session
    const signOutRes = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-out", {
        method: "POST",
        headers: {
          cookie: cookieHeader,
          origin: "http://localhost:3000",
        },
      })
    );
    assert.equal(signOutRes.status, 200);
    assert.equal(await getCurrentAdminFromHeaders(headers), null);

    // Log in again, then expire the session in DB
    const secondLogin = await signInViaAuthHandler(admin.email, admin.password);
    assert.equal(secondLogin.response.status, 200);
    const secondHeaders = new Headers({ cookie: secondLogin.cookieHeader });
    assert.ok(await getCurrentAdminFromHeaders(secondHeaders));

    await prisma.session.updateMany({
      where: { userId: admin.userId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    assert.equal(await getCurrentAdminFromHeaders(secondHeaders), null);
  });

  it("disables public administrator sign-up", async () => {
    const email = `public-signup-${randomUUID().slice(0, 8)}@example.test`;
    const signUpRes = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          name: "Public Attacker",
          email,
          password: "VeryStrongPassword123!",
        }),
      })
    );

    assert.equal(signUpRes.status, 400);
    const body = (await signUpRes.json()) as { code?: string };
    assert.equal(body.code, "EMAIL_PASSWORD_SIGN_UP_DISABLED");

    const user = await prisma.user.findUnique({ where: { email } });
    assert.equal(user, null);
  });

  it("rate-limits excessive login attempts via PostgreSQL storage", async () => {
    const email = `ratelimit-${randomUUID().slice(0, 8)}@example.test`;
    for (let i = 0; i < 10; i += 1) {
      const res = await signInViaAuthHandler(email, "InvalidPassword123!");
      assert.equal(res.response.status, 401);
    }

    const blocked = await signInViaAuthHandler(email, "InvalidPassword123!");
    assert.equal(blocked.response.status, 429);
  });

  it("allows only SUPER_ADMIN to provision new administrators and keeps bootstrap idempotent", async () => {
    const superAdmin = await createTestAdmin({ role: "SUPER_ADMIN" });
    const verifier = await createTestAdmin({ role: "VERIFIER" });
    createdUserIds.push(superAdmin.userId, verifier.userId);

    const superLogin = await signInViaAuthHandler(
      superAdmin.email,
      superAdmin.password
    );
    const verifierLogin = await signInViaAuthHandler(
      verifier.email,
      verifier.password
    );

    const newOperatorEmail = `op-${randomUUID().slice(0, 8)}@example.test`;

    await assert.rejects(
      () =>
        provisionAdminBySuperAdmin({
          requestHeaders: new Headers({ cookie: verifierLogin.cookieHeader }),
          input: {
            name: "Unauthorized Create",
            email: newOperatorEmail,
            password: "StrongPassword123!",
            role: "OPERATOR",
          },
        }),
      (err: unknown) => err instanceof ForbiddenAdminError
    );

    const provisioned = await provisionAdminBySuperAdmin({
      requestHeaders: new Headers({ cookie: superLogin.cookieHeader }),
      input: {
        name: "Field Operator",
        email: newOperatorEmail,
        password: "StrongPassword123!",
        role: "OPERATOR",
      },
    });
    createdUserIds.push(provisioned.userId);
    assert.equal(provisioned.role, "OPERATOR");
    assert.equal(provisioned.email, newOperatorEmail);

    const opLogin = await signInViaAuthHandler(
      newOperatorEmail,
      "StrongPassword123!"
    );
    assert.equal(opLogin.response.status, 200);

    // Bootstrap idempotency check
    const bootstrapEmail = `boot-${randomUUID().slice(0, 8)}@example.test`;
    const first = await bootstrapSuperAdmin({
      name: "Bootstrap Admin",
      email: bootstrapEmail,
      password: "BootstrapPassword123!",
    });
    assert.equal(first.created, true);

    const createdUser = await prisma.user.findUnique({
      where: { email: bootstrapEmail },
      select: { id: true },
    });
    assert.ok(createdUser);
    createdUserIds.push(createdUser.id);

    const second = await bootstrapSuperAdmin({
      name: "Changed Name",
      email: bootstrapEmail,
      password: "DifferentPassword123!",
    });
    assert.equal(second.created, false);
  });
});
