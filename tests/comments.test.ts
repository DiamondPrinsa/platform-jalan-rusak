import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { prisma } from "@/lib/prisma";
import { createTestAdmin, cleanupTestAdmin, clearRateLimits } from "@/tests/test-helpers";
import { publicCommentInputSchema, moderateCommentSchema } from "@/features/comments/comment.schemas";
import { getPublicComments, moderateComment, submitPublicComment, DuplicateCommentError } from "@/features/comments/comment.service";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { readLimitedJson } from "@/lib/security/limited-json";

describe("Public comments and moderation", () => {
  const suffix = randomUUID().slice(0, 8);
  const guestId = randomUUID();
  const provinceId = `cmt-p-${suffix}`;
  const regencyId = `cmt-r-${suffix}`;
  const categoryId = randomUUID();
  const publishedCode = `CMT-${suffix}-PUB`;
  const hiddenCode = `CMT-${suffix}-HID`;
  const commentIds: string[] = [];
  let adminUsers: string[] = [];
  let admin: CurrentAdmin;
  let verifier: CurrentAdmin;

  before(async () => {
    const superAdmin = await createTestAdmin({ role: "SUPER_ADMIN" });
    const verifierAdmin = await createTestAdmin({ role: "VERIFIER" });
    adminUsers = [superAdmin.userId, verifierAdmin.userId];
    admin = { id: superAdmin.adminId, userId: superAdmin.userId, name: superAdmin.name, email: superAdmin.email, role: superAdmin.role };
    verifier = { id: verifierAdmin.adminId, userId: verifierAdmin.userId, name: verifierAdmin.name, email: verifierAdmin.email, role: verifierAdmin.role };
    await prisma.guest.create({ data: { id: guestId } });
    await prisma.province.create({ data: { id: provinceId, name: `Province ${suffix}` } });
    await prisma.regency.create({ data: { id: regencyId, provinceId, name: `Regency ${suffix}` } });
    await prisma.damageCategory.create({ data: { id: categoryId, code: `CMT-${suffix}`, name: `Category ${suffix}` } });
    const report = await prisma.report.create({ data: {
      publicCode: publishedCode, guestId, categoryId, title: "Jalan rusak", description: "Laporan uji komentar", address: "Jalan uji",
      locationSource: "MANUAL", provinceId, regencyId, verificationStatus: "PENDING", handlingStatus: "NOT_STARTED", publicationStatus: "PUBLISHED",
    }, select: { id: true } });
    await prisma.report.create({ data: {
      publicCode: hiddenCode, guestId, categoryId, title: "Laporan tersembunyi", description: "Tidak publik", address: "Jalan uji",
      locationSource: "MANUAL", provinceId, regencyId, verificationStatus: "PENDING", handlingStatus: "NOT_STARTED", publicationStatus: "HIDDEN",
    } });
    const comments = await prisma.comment.createManyAndReturn({ data: [
      { reportId: report.id, guestId, displayName: "Warga A", content: "Tolong segera diperbaiki", status: "APPROVED", createdAt: new Date("2026-12-01T00:00:00Z") },
      { reportId: report.id, guestId, displayName: "Warga A2", content: "Perlu perbaikan secepatnya", status: "APPROVED", createdAt: new Date("2026-12-01T01:00:00Z") },
      { reportId: report.id, guestId, displayName: "Warga B", content: "Komentar menunggu", status: "PENDING", createdAt: new Date("2026-12-02T00:00:00Z") },
      { reportId: report.id, guestId, displayName: "Warga C", content: "Komentar ditolak", status: "REJECTED", createdAt: new Date("2026-12-03T00:00:00Z") },
      { reportId: report.id, guestId, displayName: "Warga D", content: "Komentar tersembunyi", status: "HIDDEN", createdAt: new Date("2026-12-04T00:00:00Z") },
    ] });
    commentIds.push(...comments.map((comment) => comment.id));
  });

  after(async () => {
    await prisma.auditLog.deleteMany({ where: { entityType: "Comment", entityId: { in: commentIds } } });
    await prisma.comment.deleteMany({ where: { id: { in: commentIds } } });
    await prisma.report.deleteMany({ where: { publicCode: { in: [publishedCode, hiddenCode] } } });
    await prisma.guest.deleteMany({ where: { id: guestId } });
    await prisma.damageCategory.deleteMany({ where: { id: categoryId } });
    await prisma.regency.deleteMany({ where: { id: regencyId } });
    await prisma.province.deleteMany({ where: { id: provinceId } });
    await cleanupTestAdmin(adminUsers);
    await clearRateLimits();
  });

  it("lists only approved comments with public fields and stable cursor paging", async () => {
    const first = await getPublicComments(publishedCode, undefined, 1);
    assert.ok(first);
    assert.equal(first.items.length, 1);
    assert.deepEqual(Object.keys(first.items[0]!).sort(), ["content", "createdAt", "displayName"]);
    assert.ok(first.nextCursor);
    const next = await getPublicComments(publishedCode, first.nextCursor, 10);
    assert.equal(next?.items.length, 1);
    assert.equal(next?.nextCursor, null);
    assert.equal(await getPublicComments(hiddenCode, undefined, 10), null);
  });

  it("validates Unicode text and rejects client-controlled identity and status", () => {
    const valid = publicCommentInputSchema.safeParse({ displayName: "  Siti Nurhaliza  ", content: "  Jalan ini perlu diperbaiki 🙏  ", website: "" });
    assert.equal(valid.success, true);
    assert.equal(publicCommentInputSchema.safeParse({ displayName: "A", content: "Hai", guestId: randomUUID() }).success, false);
    assert.equal(publicCommentInputSchema.safeParse({ displayName: "Nama", content: "Komentar", status: "APPROVED" }).success, false);
    assert.equal(publicCommentInputSchema.safeParse({ displayName: "Nama\u0000", content: "Komentar valid" }).success, false);
    assert.equal(publicCommentInputSchema.safeParse({ displayName: "Nama", content: "Komentar \ud800 tidak valid" }).success, false);
    assert.equal(moderateCommentSchema.safeParse({ status: "APPROVED" }).success, false);
  });

  it("rejects oversized streamed JSON bodies", async () => {
    const result = await readLimitedJson(new Request("http://localhost", { method: "POST", body: JSON.stringify({ comment: "x".repeat(2048) }) }), 128);
    assert.deepEqual(result, { ok: false, reason: "too-large" });
  });

  it("creates comments as pending and rejects normalized duplicate content", async () => {
    await clearRateLimits();
    const headers = new Headers({ origin: "http://localhost:3000" });
    const input = { publicCode: publishedCode, guestId, displayName: "Pengguna", content: "Jalan berlubang di dekat pasar", headers };
    await submitPublicComment(input);
    const stored = await prisma.comment.findFirst({ where: { guestId, report: { publicCode: publishedCode }, content: input.content }, select: { id: true, status: true } });
    assert.equal(stored?.status, "PENDING");
    if (stored) commentIds.push(stored.id);
    await assert.rejects(submitPublicComment({ ...input, content: "  jalan   berlubang di dekat pasar " }), DuplicateCommentError);
  });

  it("enforces moderator role, transition rules, and atomic audit records", async () => {
    const pending = await prisma.comment.findFirst({ where: { report: { publicCode: publishedCode }, content: "Komentar menunggu" }, select: { id: true } });
    assert.ok(pending);
    const pendingId = pending.id;
    const approved = await moderateComment({ admin: verifier, commentId: pendingId, action: "approve", reason: "Sesuai panduan" });
    assert.equal(approved.status, "APPROVED");
    const audit = await prisma.auditLog.findFirst({ where: { entityType: "Comment", entityId: pendingId }, select: { adminId: true, action: true, metadata: true } });
    assert.equal(audit?.adminId, verifier.id);
    assert.equal(audit?.action, "COMMENT_APPROVE");
    await assert.rejects(moderateComment({ admin: verifier, commentId: pendingId, action: "reject" }));
    const operator = { ...admin, role: "OPERATOR" as const };
    await assert.rejects(moderateComment({ admin: operator, commentId: pendingId, action: "hide" }));
  });
});
