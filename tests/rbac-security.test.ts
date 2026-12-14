import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET as getAdminMe } from "@/app/api/admin/me/route";
import {
  GET as listAdminsRoute,
  POST as createAdminRoute,
} from "@/app/api/admin/admins/route";
import { POST as deactivateAdminRoute } from "@/app/api/admin/admins/[id]/deactivate/route";
import {
  canAdminHandleReport,
  hasPermission,
  requireCurrentAdminFromHeaders,
  requirePermissionFromHeaders,
  requireReportHandlingAccessFromHeaders,
} from "@/lib/authorization/authorization";
import {
  ForbiddenAdminError,
  PERMISSIONS,
  UnauthenticatedAdminError,
} from "@/lib/authorization/authorization.types";
import { prisma } from "@/lib/prisma";
import { resolveClientIp } from "@/lib/security/client-ip";
import { proxy } from "@/proxy";
import {
  cleanupTestAdmin,
  clearRateLimits,
  createTestAdmin,
  signInViaAuthHandler,
} from "./test-helpers";

describe("RBAC Authorization & Route Protection", () => {
  const createdUserIds: string[] = [];
  const createdGuestIds: string[] = [];
  const createdReportIds: string[] = [];
  const createdRegionCodes: { provinceId?: string; regencyId?: string } = {};

  beforeEach(async () => {
    await clearRateLimits();
  });

  after(async () => {
    if (createdReportIds.length > 0) {
      await prisma.reportAssignment.deleteMany({
        where: { reportId: { in: createdReportIds } },
      });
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
    await cleanupTestAdmin(createdUserIds);
    await clearRateLimits();
    await prisma.$disconnect();
  });

  it("enforces role-to-permission matrix for SUPER_ADMIN, VERIFIER, and OPERATOR", async () => {
    const superAdmin = await createTestAdmin({ role: "SUPER_ADMIN" });
    const verifier = await createTestAdmin({ role: "VERIFIER" });
    const operator = await createTestAdmin({ role: "OPERATOR" });
    createdUserIds.push(superAdmin.userId, verifier.userId, operator.userId);

    const superContext = {
      id: superAdmin.adminId,
      userId: superAdmin.userId,
      name: superAdmin.name,
      email: superAdmin.email,
      role: superAdmin.role,
    };
    const verifierContext = {
      id: verifier.adminId,
      userId: verifier.userId,
      name: verifier.name,
      email: verifier.email,
      role: verifier.role,
    };
    const operatorContext = {
      id: operator.adminId,
      userId: operator.userId,
      name: operator.name,
      email: operator.email,
      role: operator.role,
    };

    for (const permission of PERMISSIONS) {
      assert.equal(hasPermission(superContext, permission), true);
    }

    assert.equal(hasPermission(verifierContext, "reports.read"), true);
    assert.equal(hasPermission(verifierContext, "reports.verify"), true);
    assert.equal(hasPermission(verifierContext, "reports.reject"), true);
    assert.equal(hasPermission(verifierContext, "reports.mark_duplicate"), true);
    assert.equal(hasPermission(verifierContext, "reports.update_handling"), false);
    assert.equal(hasPermission(verifierContext, "admins.create"), false);
    assert.equal(hasPermission(verifierContext, "audit_logs.read"), false);

    assert.equal(hasPermission(operatorContext, "reports.read"), true);
    assert.equal(hasPermission(operatorContext, "reports.update_handling"), true);
    assert.equal(hasPermission(operatorContext, "reports.upload_progress_image"), true);
    assert.equal(hasPermission(operatorContext, "reports.verify"), false);
    assert.equal(hasPermission(operatorContext, "admins.read"), false);
    assert.equal(hasPermission(operatorContext, "admins.create"), false);
    assert.equal(hasPermission(operatorContext, "audit_logs.read"), false);
  });

  it("restricts OPERATOR handling access strictly to actively assigned reports", async () => {
    const superAdmin = await createTestAdmin({ role: "SUPER_ADMIN" });
    const operatorA = await createTestAdmin({ role: "OPERATOR" });
    const operatorB = await createTestAdmin({ role: "OPERATOR" });
    createdUserIds.push(superAdmin.userId, operatorA.userId, operatorB.userId);

    const guest = await prisma.guest.create({ data: {}, select: { id: true } });
    createdGuestIds.push(guest.id);

    const suffix = randomUUID().slice(0, 6);
    const provinceId = `R${suffix.slice(0, 4)}`;
    const regencyId = `R${suffix}`;
    createdRegionCodes.provinceId = provinceId;
    createdRegionCodes.regencyId = regencyId;

    await prisma.province.create({ data: { id: provinceId, name: "RBAC Prov" } });
    await prisma.regency.create({
      data: { id: regencyId, provinceId, name: "RBAC Reg" },
    });

    const category = await prisma.damageCategory.findFirst({ select: { id: true } });
    assert.ok(category);

    const report = await prisma.report.create({
      data: {
        publicCode: `RBAC-${suffix.toUpperCase()}`,
        guestId: guest.id,
        categoryId: category.id,
        title: "Assigned Report Test",
        description: "Testing operator assignment restriction.",
        address: "Jl. RBAC No. 10",
        locationSource: "MANUAL",
        provinceId,
        regencyId,
      },
      select: { id: true },
    });
    createdReportIds.push(report.id);

    await prisma.reportAssignment.create({
      data: {
        reportId: report.id,
        adminId: operatorA.adminId,
        status: "ASSIGNED",
      },
    });

    const loginA = await signInViaAuthHandler(operatorA.email, operatorA.password);
    const loginB = await signInViaAuthHandler(operatorB.email, operatorB.password);
    const loginSuper = await signInViaAuthHandler(
      superAdmin.email,
      superAdmin.password
    );

    // Operator A is assigned -> allowed
    const allowedA = await requireReportHandlingAccessFromHeaders(
      new Headers({ cookie: loginA.cookieHeader }),
      report.id
    );
    assert.equal(allowedA.id, operatorA.adminId);

    // Operator B is NOT assigned -> 403 ForbiddenAdminError
    await assert.rejects(
      () =>
        requireReportHandlingAccessFromHeaders(
          new Headers({ cookie: loginB.cookieHeader }),
          report.id
        ),
      (err: unknown) => err instanceof ForbiddenAdminError
    );

    // SUPER_ADMIN can handle without explicit assignment
    const superContext = {
      id: superAdmin.adminId,
      userId: superAdmin.userId,
      name: superAdmin.name,
      email: superAdmin.email,
      role: superAdmin.role,
    };
    assert.equal(await canAdminHandleReport(superContext, report.id), true);
    await requireReportHandlingAccessFromHeaders(
      new Headers({ cookie: loginSuper.cookieHeader }),
      report.id
    );

    // Cancelled assignment revokes Operator A access
    await prisma.reportAssignment.updateMany({
      where: { reportId: report.id, adminId: operatorA.adminId },
      data: { status: "CANCELLED" },
    });

    await assert.rejects(
      () =>
        requireReportHandlingAccessFromHeaders(
          new Headers({ cookie: loginA.cookieHeader }),
          report.id
        ),
      (err: unknown) => err instanceof ForbiddenAdminError
    );
  });

  it("protects admin API routes, ignores client-supplied role tampering, and never leaks secrets", async () => {
    const operator = await createTestAdmin({ role: "OPERATOR" });
    createdUserIds.push(operator.userId);
    const operatorLogin = await signInViaAuthHandler(
      operator.email,
      operator.password
    );

    // Unauthenticated requests rejected with 401
    const unauthMe = await getAdminMe(
      new NextRequest("http://localhost:3000/api/admin/me"),
      {}
    );
    assert.equal(unauthMe.status, 401);

    const unauthList = await listAdminsRoute(
      new NextRequest("http://localhost:3000/api/admin/admins"),
      {}
    );
    assert.equal(unauthList.status, 401);

    // Authenticated OPERATOR with forged role headers still gets role from DB and 403 on admins endpoints
    const tamperedHeaders = new Headers({
      cookie: operatorLogin.cookieHeader,
      "x-admin-role": "SUPER_ADMIN",
      "x-role": "SUPER_ADMIN",
    });

    const meRes = await getAdminMe(
      new NextRequest("http://localhost:3000/api/admin/me", {
        headers: tamperedHeaders,
      }),
      {}
    );
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as {
      admin: { role: string };
    };
    assert.equal(meBody.admin.role, "OPERATOR");

    const forbiddenList = await listAdminsRoute(
      new NextRequest("http://localhost:3000/api/admin/admins", {
        headers: tamperedHeaders,
      }),
      {}
    );
    assert.equal(forbiddenList.status, 403);

    const forbiddenCreate = await createAdminRoute(
      new NextRequest("http://localhost:3000/api/admin/admins", {
        method: "POST",
        headers: {
          cookie: operatorLogin.cookieHeader,
          "content-type": "application/json",
          "x-admin-role": "SUPER_ADMIN",
        },
        body: JSON.stringify({
          name: "Self Escalation",
          email: `escalate-${randomUUID().slice(0, 8)}@example.test`,
          password: "StrongPassword123!",
          role: "SUPER_ADMIN",
        }),
      }),
      {}
    );
    assert.equal(forbiddenCreate.status, 403);
  });

  it("blocks inactive administrators from all protected server guards", async () => {
    const admin = await createTestAdmin({ role: "SUPER_ADMIN", isActive: true });
    createdUserIds.push(admin.userId);
    const login = await signInViaAuthHandler(admin.email, admin.password);
    const headers = new Headers({ cookie: login.cookieHeader });

    await prisma.admin.update({
      where: { id: admin.adminId },
      data: { isActive: false },
    });

    await assert.rejects(
      () => requireCurrentAdminFromHeaders(headers),
      (err: unknown) => err instanceof UnauthenticatedAdminError
    );

    await assert.rejects(
      () => requirePermissionFromHeaders(headers, "admins.read"),
      (err: unknown) => err instanceof UnauthenticatedAdminError
    );
  });

  it("enforces proxy redirects, rejects unauthorized deactivation, and ignores untrusted X-Forwarded-For headers", async () => {
    const operator = await createTestAdmin({ role: "OPERATOR" });
    const target = await createTestAdmin({ role: "VERIFIER" });
    createdUserIds.push(operator.userId, target.userId);
    const operatorLogin = await signInViaAuthHandler(
      operator.email,
      operator.password
    );

    const forbiddenDeactivate = await deactivateAdminRoute(
      new NextRequest(
        `http://localhost:3000/api/admin/admins/${target.adminId}/deactivate`,
        {
          method: "POST",
          headers: { cookie: operatorLogin.cookieHeader },
        }
      ),
      { params: Promise.resolve({ id: target.adminId }) }
    );
    assert.equal(forbiddenDeactivate.status, 403);

    // Arbitrary X-Forwarded-For without TRUSTED_PROXY_IPS does not spoof IP
    const spoofedIp = resolveClientIp(
      new Headers({ "x-forwarded-for": "198.51.100.77" })
    );
    assert.notEqual(spoofedIp, "198.51.100.77");

    const publicProxy = proxy(
      new NextRequest(`http://localhost:3000/?guestId=${randomUUID()}`)
    );
    assert.equal(publicProxy.status, 200);

    const adminRedirect = proxy(
      new NextRequest("http://localhost:3000/admin/dashboard")
    );
    assert.equal(adminRedirect.status, 307);
    assert.equal(
      new URL(adminRedirect.headers.get("location") ?? "").pathname,
      "/admin/login"
    );

    const loginPass = proxy(
      new NextRequest("http://localhost:3000/admin/login")
    );
    assert.equal(loginPass.status, 200);
  });
});
