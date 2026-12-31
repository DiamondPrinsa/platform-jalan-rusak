import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { ZodError } from "zod";
import { PATCH as verifyRoute } from "@/app/api/admin/reports/[reportId]/verification/route";
import { PATCH as handlingRoute } from "@/app/api/admin/reports/[reportId]/handling/route";
import { PATCH as assignmentRoute } from "@/app/api/admin/reports/[reportId]/assignment/route";
import { manageReportAssignment } from "@/features/admin-workflows/report-assignment.service";
import { updateReportHandling } from "@/features/admin-workflows/report-handling.service";
import { verifyReport } from "@/features/admin-workflows/report-verification.service";
import { WorkflowError } from "@/features/admin-workflows/workflow.errors";
import { getPublicReport } from "@/features/public-reporting/public-reporting.repository";
import type { Prisma } from "@/generated/prisma/client";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { prisma } from "@/lib/prisma";
import { cleanupTestAdmin, createTestAdmin, signInViaAuthHandler, type TestAdminFixture } from "./test-helpers";

function toCurrentAdmin(fixture: TestAdminFixture): CurrentAdmin {
  const { adminId, userId, name, email, role } = fixture;
  return { id: adminId, userId, name, email, role };
}

function workflowError(code: WorkflowError["code"]) {
  return (error: unknown) => error instanceof WorkflowError && error.code === code;
}

function assertOneDecision(results: PromiseSettledResult<unknown>[]) {
  const successes = results.filter((result) => result.status === "fulfilled");
  const failures = results.filter((result) => result.status === "rejected");
  assert.equal(successes.length, 1);
  assert.equal(failures.length, 1);
  const reason: unknown = failures[0]!.reason;
  assert.equal(reason instanceof WorkflowError ? reason.code : reason, "CONFLICT");
}

describe("Admin report workflows", () => {
  const suffix = randomUUID().slice(0, 8);
  const guestId = randomUUID();
  const categoryId = randomUUID();
  const provinceId = `m5ap-${suffix}`;
  const regencyId = `m5ar-${suffix}`;
  const adminUserIds: string[] = [];
  let superAdmin: CurrentAdmin;
  let verifier: CurrentAdmin;
  let operator: CurrentAdmin;
  let otherOperator: CurrentAdmin;
  let inactiveOperator: CurrentAdmin;
  let superAdminFixture: TestAdminFixture;
  let verifierFixture: TestAdminFixture;
  let operatorFixture: TestAdminFixture;

  async function createAdmin(role: CurrentAdmin["role"], isActive = true) {
    const fixture = await createTestAdmin({ role, isActive });
    adminUserIds.push(fixture.userId);
    return fixture;
  }

  before(async () => {
    superAdminFixture = await createAdmin("SUPER_ADMIN");
    superAdmin = toCurrentAdmin(superAdminFixture);
    verifierFixture = await createAdmin("VERIFIER");
    verifier = toCurrentAdmin(verifierFixture);
    operatorFixture = await createAdmin("OPERATOR");
    operator = toCurrentAdmin(operatorFixture);
    otherOperator = toCurrentAdmin(await createAdmin("OPERATOR"));
    inactiveOperator = toCurrentAdmin(await createAdmin("OPERATOR", false));
    await prisma.guest.create({ data: { id: guestId } });
    await prisma.province.create({ data: { id: provinceId, name: "Test province" } });
    await prisma.regency.create({ data: { id: regencyId, provinceId, name: "Test regency" } });
    await prisma.damageCategory.create({ data: { id: categoryId, code: `M5A-${suffix}`, name: "Test damage" } });
  });

  after(async () => {
    await cleanupTestAdmin(adminUserIds);
    await prisma.report.deleteMany({ where: { guestId, duplicateOfId: { not: null } } });
    await prisma.report.deleteMany({ where: { guestId } });
    await prisma.damageCategory.deleteMany({ where: { id: categoryId } });
    await prisma.regency.deleteMany({ where: { id: regencyId } });
    await prisma.province.deleteMany({ where: { id: provinceId } });
    await prisma.guest.deleteMany({ where: { id: guestId } });
  });

  function createReport(
    status: Partial<Pick<Prisma.ReportUncheckedCreateInput, "verificationStatus" | "handlingStatus" | "publicationStatus">> = {},
  ) {
    return prisma.report.create({
      data: {
        publicCode: `M5A-${randomUUID().slice(0, 16)}`,
        guestId, categoryId, provinceId, regencyId,
        title: "Test report", description: "Test damage details", address: "Test road", locationSource: "MANUAL",
        ...status,
      },
    });
  }

  function attachImage(reportId: string, imageType: "COMPLETION" | "INITIAL") {
    return prisma.reportImage.create({
      data: { reportId, imageType, storageKey: `test/${randomUUID()}.jpg`, mimeType: "image/jpeg", sizeBytes: 512 },
    });
  }

  function assign(reportId: string, adminId = operator.id) {
    return manageReportAssignment(superAdmin, reportId, { action: "assign", operatorId: adminId });
  }

  it("verifies and rejects pending reports with attributed history and safe audit metadata", async () => {
    const verified = await createReport({ publicationStatus: "HIDDEN" });
    const rejected = await createReport();
    const reason = "Pengajuan di luar wilayah.";
    assert.equal((await verifyReport(verifier, verified.id, { action: "verify" })).verificationStatus, "VERIFIED");
    assert.equal((await verifyReport(superAdmin, rejected.id, { action: "reject", reason })).verificationStatus, "REJECTED");
    assert.equal(await getPublicReport(verified.publicCode), null);
    const publicReport = await getPublicReport(rejected.publicCode);
    assert.equal(publicReport?.verificationStatus, "REJECTED");
    assert.equal("notes" in publicReport!.statusHistory[0]!, false);

    const history = await prisma.reportStatusHistory.findMany({ where: { reportId: rejected.id } });
    assert.deepEqual(history.map(({ adminId, oldStatus, newStatus, notes }) => ({ adminId, oldStatus, newStatus, notes })), [
      { adminId: superAdmin.id, oldStatus: "PENDING", newStatus: "REJECTED", notes: reason },
    ]);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityType: "Report", entityId: rejected.id } });
    assert.equal(audit.adminId, superAdmin.id);
    assert.equal(audit.action, "REPORT_REJECTED");
    assert.deepEqual(audit.metadata, { previousStatus: "PENDING", newStatus: "REJECTED" });
  });

  it("rejects missing reasons, missing reports, invalid state changes, and operator verification", async () => {
    const report = await createReport();
    await assert.rejects(verifyReport(verifier, report.id, { action: "reject", reason: "   " }), ZodError);
    await assert.rejects(verifyReport(verifier, report.id, { action: "reject", reason: "Invalid\0text" }), ZodError);
    await assert.rejects(verifyReport(verifier, report.id, { action: "reject" }), ZodError);
    await assert.rejects(verifyReport(verifier, randomUUID(), { action: "verify" }), workflowError("NOT_FOUND"));
    await assert.rejects(verifyReport(operator, report.id, { action: "verify" }), ForbiddenAdminError);
    await verifyReport(superAdmin, report.id, { action: "verify" });
    await assert.rejects(verifyReport(verifier, report.id, { action: "reject", reason: "Alasan" }), workflowError("CONFLICT"));
    assert.equal(await prisma.reportStatusHistory.count({ where: { reportId: report.id } }), 1);
  });

  it("preserves both records and rejects missing primaries, self-reference, chains, and cycles", async () => {
    const primary = await createReport();
    const duplicate = await createReport();
    const third = await createReport();
    const duplicateAction = (reportId: string, primaryReportId: string) =>
      verifyReport(verifier, reportId, { action: "mark_duplicate", primaryReportId });
    await assert.rejects(duplicateAction(duplicate.id, randomUUID()), workflowError("INVALID_INPUT"));
    await assert.rejects(duplicateAction(duplicate.id, duplicate.id.toUpperCase()), workflowError("INVALID_INPUT"));
    assert.equal((await duplicateAction(duplicate.id, primary.id)).duplicateOfId, primary.id);
    await assert.rejects(duplicateAction(third.id, duplicate.id), workflowError("CONFLICT"));
    await assert.rejects(duplicateAction(primary.id, third.id), workflowError("CONFLICT"));
    await assert.rejects(duplicateAction(primary.id, duplicate.id), workflowError("CONFLICT"));
    assert.equal(await prisma.report.count({ where: { id: { in: [primary.id, duplicate.id] } } }), 2);
  });

  it("allows only one concurrent verification and prevents reciprocal duplicates", async () => {
    const report = await createReport();
    assertOneDecision(await Promise.allSettled([
      verifyReport(verifier, report.id, { action: "verify" }),
      verifyReport(superAdmin, report.id, { action: "reject", reason: "Di luar wilayah" }),
    ]));
    assert.equal(await prisma.reportStatusHistory.count({ where: { reportId: report.id } }), 1);
    assert.equal(await prisma.auditLog.count({ where: { entityType: "Report", entityId: report.id } }), 1);

    const a = await createReport();
    const b = await createReport();
    assertOneDecision(await Promise.allSettled([
      verifyReport(verifier, a.id, { action: "mark_duplicate", primaryReportId: b.id }),
      verifyReport(superAdmin, b.id, { action: "mark_duplicate", primaryReportId: a.id }),
    ]));
    assert.equal(await prisma.report.count({
      where: { id: { in: [a.id, b.id] }, verificationStatus: "DUPLICATE" },
    }), 1);
  });

  it("requires verification, validates forward transitions, and permits budget bypass", async () => {
    const pending = await createReport();
    await assert.rejects(updateReportHandling(superAdmin, pending.id, {
      expectedStatus: "NOT_STARTED", status: "UNDER_REVIEW",
    }), workflowError("CONFLICT"));
    const report = await createReport({ verificationStatus: "VERIFIED" });
    await assert.rejects(updateReportHandling(superAdmin, report.id, {
      expectedStatus: "NOT_STARTED", status: "IN_PROGRESS",
    }), workflowError("CONFLICT"));
    for (const [expectedStatus, status] of [
      ["NOT_STARTED", "UNDER_REVIEW"], ["UNDER_REVIEW", "PROPOSED"], ["PROPOSED", "IN_PROGRESS"],
    ]) {
      assert.equal((await updateReportHandling(superAdmin, report.id, { expectedStatus, status })).handlingStatus, status);
    }
    const budgeted = await createReport({ verificationStatus: "VERIFIED", handlingStatus: "PROPOSED" });
    for (const [expectedStatus, status] of [
      ["PROPOSED", "BUDGET_PROPOSED"], ["BUDGET_PROPOSED", "BUDGET_APPROVED"], ["BUDGET_APPROVED", "IN_PROGRESS"],
    ]) {
      assert.equal((await updateReportHandling(superAdmin, budgeted.id, { expectedStatus, status })).handlingStatus, status);
    }
  });

  it("requires a cancellation reason and treats CANCELLED as terminal", async () => {
    const report = await createReport({ verificationStatus: "VERIFIED" });
    await assert.rejects(updateReportHandling(superAdmin, report.id, {
      expectedStatus: "NOT_STARTED", status: "CANCELLED",
    }), ZodError);
    assert.equal((await updateReportHandling(superAdmin, report.id.toUpperCase(), {
      expectedStatus: "NOT_STARTED", status: "CANCELLED", reason: "Lokasi sudah ditangani.",
    })).handlingStatus, "CANCELLED");
    assert.equal(await prisma.auditLog.count({ where: { entityType: "Report", entityId: report.id } }), 1);
    await assert.rejects(updateReportHandling(superAdmin, report.id, {
      expectedStatus: "CANCELLED", status: "IN_PROGRESS", reason: "Uji",
    }), workflowError("CONFLICT"));
  });

  it("requires same-report completion documentation and a reasoned Super Admin reopening", async () => {
    const report = await createReport({ verificationStatus: "VERIFIED", handlingStatus: "IN_PROGRESS" });
    const other = await createReport();
    const initial = await attachImage(report.id, "INITIAL");
    const unrelated = await attachImage(other.id, "COMPLETION");
    const completion = await attachImage(report.id, "COMPLETION");
    const input = { expectedStatus: "IN_PROGRESS", status: "COMPLETED" };
    await assign(report.id);
    await assert.rejects(updateReportHandling(operator, report.id, input), ZodError);
    for (const image of [initial, unrelated]) {
      await assert.rejects(updateReportHandling(operator, report.id, {
        ...input, completionImageId: image.id,
      }), workflowError("INVALID_INPUT"));
    }
    assert.equal((await updateReportHandling(operator, report.id, {
      ...input, completionImageId: completion.id,
    })).handlingStatus, "COMPLETED");
    const reopening = { expectedStatus: "COMPLETED", status: "IN_PROGRESS" };
    await assert.rejects(updateReportHandling(operator, report.id, { ...reopening, reason: "Uji" }), ForbiddenAdminError);
    await assert.rejects(updateReportHandling(superAdmin, report.id, reopening), workflowError("INVALID_INPUT"));
    assert.equal((await updateReportHandling(superAdmin, report.id, {
      ...reopening, reason: "Kerusakan muncul kembali.",
    })).handlingStatus, "IN_PROGRESS");
    const history = await prisma.reportStatusHistory.findMany({ where: { reportId: report.id } });
    assert.deepEqual(new Set(history.map((row) => row.adminId)), new Set([operator.id, superAdmin.id]));
    assert.equal(await prisma.auditLog.count({ where: { entityId: report.id, entityType: "Report" } }), 2);
  });

  it("checks active operator ownership and prevents concurrent handling changes", async () => {
    const report = await createReport({ verificationStatus: "VERIFIED" });
    const progress = { expectedStatus: "NOT_STARTED", status: "UNDER_REVIEW" };
    await assign(report.id);
    await assert.rejects(updateReportHandling(otherOperator, report.id, progress), ForbiddenAdminError);
    await assert.rejects(updateReportHandling(verifier, report.id, progress), ForbiddenAdminError);
    assertOneDecision(await Promise.allSettled([
      updateReportHandling(operator, report.id, progress),
      updateReportHandling(superAdmin, report.id, { expectedStatus: "NOT_STARTED", status: "CANCELLED", reason: "Uji" }),
    ]));
    assert.equal(await prisma.reportStatusHistory.count({ where: { reportId: report.id } }), 1);
  });

  it("requires authorized assignment and an active operator", async () => {
    const report = await createReport();
    await assert.rejects(assign(report.id, inactiveOperator.id), workflowError("INVALID_INPUT"));
    await assert.rejects(assign(report.id, verifier.id), workflowError("INVALID_INPUT"));
    await assert.rejects(assign(report.id, randomUUID()), workflowError("INVALID_INPUT"));
    await assert.rejects(manageReportAssignment(operator, report.id, {
      action: "assign", operatorId: operator.id,
    }), ForbiddenAdminError);
    assert.equal((await assign(report.id)).status, "ASSIGNED");
    await assert.rejects(assign(report.id, otherOperator.id), workflowError("CONFLICT"));
  });

  it("reassigns atomically, preserves history, and removes the former operator's access", async () => {
    const report = await createReport({ verificationStatus: "VERIFIED" });
    const first = await assign(report.id);
    const next = await manageReportAssignment(superAdmin, report.id, {
      action: "reassign", assignmentId: first.id, operatorId: otherOperator.id,
    });
    assert.notEqual(next.id, first.id);
    assert.equal(next.adminId, otherOperator.id);
    assert.equal((await prisma.reportAssignment.findUniqueOrThrow({ where: { id: first.id } })).status, "CANCELLED");
    await assert.rejects(manageReportAssignment(superAdmin, report.id, {
      action: "reassign", assignmentId: first.id, operatorId: operator.id,
    }), workflowError("CONFLICT"));
    await assert.rejects(updateReportHandling(operator, report.id, {
      expectedStatus: "NOT_STARTED", status: "UNDER_REVIEW",
    }), ForbiddenAdminError);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "REPORT_REASSIGNED", entityId: next.id } });
    assert.equal(audit.adminId, superAdmin.id);
    assert.deepEqual(audit.metadata, {
      reportId: report.id, operatorId: otherOperator.id, newStatus: "ASSIGNED",
      previousAssignmentId: first.id, previousOperatorId: operator.id, previousStatus: "ASSIGNED",
      previousAssignmentNewStatus: "CANCELLED",
    });
  });

  it("allows only valid assignment lifecycle transitions on an operator's own active row", async () => {
    const report = await createReport();
    const otherReport = await createReport();
    const assignment = await assign(report.id);
    const start = { action: "update_status", assignmentId: assignment.id, expectedStatus: "ASSIGNED", status: "IN_PROGRESS" };
    await assert.rejects(manageReportAssignment(otherOperator, report.id, start), ForbiddenAdminError);
    await assert.rejects(manageReportAssignment(operator, otherReport.id, start), ForbiddenAdminError);
    await assert.rejects(manageReportAssignment(operator, report.id, { ...start, status: "COMPLETED" }), workflowError("CONFLICT"));
    assert.equal((await manageReportAssignment(operator, report.id, start)).status, "IN_PROGRESS");
    const completed = await manageReportAssignment(operator, report.id, {
      ...start, expectedStatus: "IN_PROGRESS", status: "COMPLETED",
    });
    assert.equal(completed.status, "COMPLETED");
    assert.ok(completed.completedAt);
    await assert.rejects(manageReportAssignment(operator, report.id, start), workflowError("CONFLICT"));
    const replacement = await assign(report.id, otherOperator.id);
    assert.equal((await manageReportAssignment(superAdmin, report.id, {
      ...start, assignmentId: replacement.id, status: "CANCELLED",
    })).status, "CANCELLED");
  });

  it("prevents concurrent assignments and enforces one active assignment even outside the service", async () => {
    const report = await createReport();
    assertOneDecision(await Promise.allSettled([assign(report.id), assign(report.id, otherOperator.id)]));
    const active = await prisma.reportAssignment.findMany({ where: { reportId: report.id } });
    assert.equal(active.length, 1);
    assert.equal(await prisma.auditLog.count({ where: { action: "REPORT_ASSIGNED", entityId: active[0]!.id } }), 1);

    const differentAdmin = active[0]!.adminId === operator.id ? otherOperator.id : operator.id;
    await assert.rejects(prisma.reportAssignment.create({
      data: { reportId: report.id, adminId: differentAdmin, status: "IN_PROGRESS" },
    }), { code: "P2002" });
  });

  it("exposes guarded, same-origin JSON mutations without accepting client-supplied actor identity", async () => {
    const report = await createReport();
    const superAdminSession = await signInViaAuthHandler(superAdminFixture.email, superAdminFixture.password);
    const verifierSession = await signInViaAuthHandler(verifierFixture.email, verifierFixture.password);
    const operatorSession = await signInViaAuthHandler(operatorFixture.email, operatorFixture.password);
    assert.ok(superAdminSession.cookieHeader);
    assert.ok(verifierSession.cookieHeader);
    assert.ok(operatorSession.cookieHeader);

    const context = { params: Promise.resolve({ reportId: report.id }) };
    function request(
      module: string,
      cookie = "",
      data: unknown = { action: "verify" },
      origin = "http://localhost:3000",
    ) {
      return new NextRequest(`http://localhost:3000/api/admin/reports/${report.id}/${module}`, {
        method: "PATCH",
        headers: { cookie, origin, "content-type": "application/json" },
        body: JSON.stringify(data),
      });
    }

    assert.equal((await verifyRoute(request("verification"), context)).status, 401);
    assert.equal((await verifyRoute(request("verification", operatorSession.cookieHeader), context)).status, 403);
    assert.equal((await verifyRoute(request("verification", verifierSession.cookieHeader, { action: "verify" }, ""), context)).status, 403);
    assert.equal((await verifyRoute(request("verification", verifierSession.cookieHeader, { action: "verify" }, "https://example.test"), context)).status, 403);
    assert.equal((await verifyRoute(request("verification", verifierSession.cookieHeader, {
      action: "verify", adminId: superAdmin.id,
    }), context)).status, 400);
    assert.equal((await verifyRoute(request("verification", verifierSession.cookieHeader), context)).status, 200);
    assert.equal((await verifyRoute(request("verification", verifierSession.cookieHeader), context)).status, 409);
    assert.equal((await handlingRoute(request("handling", operatorSession.cookieHeader, {
      expectedStatus: "NOT_STARTED", status: "UNDER_REVIEW",
    }), context)).status, 403);
    assert.equal((await assignmentRoute(request("assignment", operatorSession.cookieHeader, {
      action: "assign", operatorId: operator.id,
    }), context)).status, 403);
    const assignment = await assignmentRoute(request("assignment", superAdminSession.cookieHeader, {
      action: "assign", operatorId: operator.id,
    }), context);
    assert.equal(assignment.status, 200);
    assert.equal((await assignment.json()).data.adminId, operator.id);

    const handling = await handlingRoute(request("handling", operatorSession.cookieHeader, {
      expectedStatus: "NOT_STARTED", status: "UNDER_REVIEW",
    }), context);
    assert.equal(handling.status, 200);
    assert.equal((await handling.json()).data.handlingStatus, "UNDER_REVIEW");
  });
});
