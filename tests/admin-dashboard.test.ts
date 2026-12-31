import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { POST as deactivate } from "@/app/api/admin/admins/[id]/deactivate/route";
import { GET as comments } from "@/app/api/admin/comments/route";
import { PATCH as moderate } from "@/app/api/admin/comments/[commentId]/moderate/route";
import { GET as readImage } from "@/app/api/admin/reports/[reportId]/images/[imageId]/route";
import { POST as uploadImage } from "@/app/api/admin/reports/[reportId]/images/route";
import { listAdminAudit, safeAuditMetadata } from "@/features/admin-dashboard/audit.repository";
import { getAdminReport, getDashboardOverview, listAdminReports, listDashboardAssignments } from "@/features/admin-dashboard/report-read.repository";
import { updateReportHandling } from "@/features/admin-workflows/report-handling.service";
import { getPublicComments } from "@/features/comments/comment.service";
import { MAX_IMAGE_BYTES } from "@/features/public-reporting/public-limits";
import { isSameOrigin } from "@/features/public-reporting/public-reporting.service";
import { getPublicImage } from "@/features/public-reporting/public-reporting.repository";
import type { Prisma } from "@/generated/prisma/client";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { ForbiddenAdminError } from "@/lib/authorization/authorization.types";
import { prisma } from "@/lib/prisma";
import { cleanupTestAdmin, createTestAdmin, signInViaAuthHandler, type TestAdminFixture } from "./test-helpers";

const origin = "http://localhost:3000";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+v1nEAAAAASUVORK5CYII=", "base64");
const storageEnv = {
  S3_ENDPOINT: "http://storage.example.test",
  S3_BUCKET: "m5-test",
  S3_REGION: "us-east-1",
  S3_ACCESS_KEY_ID: "test-access-key",
  S3_SECRET_ACCESS_KEY: "test-secret-key",
};

function actor(fixture: TestAdminFixture): CurrentAdmin {
  return { id: fixture.adminId, userId: fixture.userId, name: fixture.name, email: fixture.email, role: fixture.role };
}

async function session(fixture: TestAdminFixture) {
  const signedIn = await signInViaAuthHandler(fixture.email, fixture.password);
  assert.equal(signedIn.response.status, 200);
  assert.ok(signedIn.cookieHeader);
  return signedIn.cookieHeader;
}

describe("Admin dashboard data and integrations", () => {
  const suffix = randomUUID().slice(0, 8);
  const guestId = randomUUID();
  const categoryId = randomUUID();
  const provinceId = `m5p-${suffix}`;
  const regencyId = `m5r-${suffix}`;
  const users: string[] = [];
  let superAdmin: TestAdminFixture;
  let verifier: TestAdminFixture;
  let operator: TestAdminFixture;
  let otherOperator: TestAdminFixture;
  let operatorCookie: string;
  let superCookie: string;
  let verifierCookie: string;
  let own: Awaited<ReturnType<typeof makeReport>>;
  let foreign: Awaited<ReturnType<typeof makeReport>>;

  async function newAdmin(role: CurrentAdmin["role"], isActive = true) {
    const fixture = await createTestAdmin({ role, isActive });
    users.push(fixture.userId);
    return fixture;
  }

  function makeReport(extra: Partial<Pick<Prisma.ReportUncheckedCreateInput,
    "title" | "address" | "verificationStatus" | "handlingStatus" | "publicationStatus" | "createdAt">> = {}) {
    return prisma.report.create({
      data: {
        guestId, categoryId, provinceId, regencyId,
        publicCode: `M5-${randomUUID().slice(0, 18)}`, title: `Jalan ${suffix}`, description: "Jalan rusak",
        address: `Lokasi ${suffix}`, locationSource: "MANUAL", ...extra,
      },
    });
  }

  before(async () => {
    superAdmin = await newAdmin("SUPER_ADMIN");
    verifier = await newAdmin("VERIFIER");
    operator = await newAdmin("OPERATOR");
    otherOperator = await newAdmin("OPERATOR");
    superCookie = await session(superAdmin);
    verifierCookie = await session(verifier);
    operatorCookie = await session(operator);
    await prisma.guest.create({ data: { id: guestId } });
    await prisma.province.create({ data: { id: provinceId, name: `Provinsi ${suffix}` } });
    await prisma.regency.create({ data: { id: regencyId, provinceId, name: `Kabupaten ${suffix}` } });
    await prisma.damageCategory.create({ data: { id: categoryId, code: `M5-${suffix}`, name: "Jalan retak" } });
    own = await makeReport({ verificationStatus: "VERIFIED", handlingStatus: "IN_PROGRESS" });
    foreign = await makeReport({ publicationStatus: "HIDDEN" });
    await prisma.reportAssignment.createMany({
      data: [
        { reportId: own.id, adminId: operator.adminId },
        { reportId: foreign.id, adminId: operator.adminId, status: "CANCELLED" },
        { reportId: foreign.id, adminId: otherOperator.adminId },
      ],
    });
  });

  after(async () => {
    await cleanupTestAdmin(users);
    await prisma.comment.deleteMany({ where: { guestId } });
    await prisma.report.deleteMany({ where: { guestId } });
    await prisma.damageCategory.deleteMany({ where: { id: categoryId } });
    await prisma.regency.deleteMany({ where: { id: regencyId } });
    await prisma.province.deleteMany({ where: { id: provinceId } });
    await prisma.guest.deleteMany({ where: { id: guestId } });
  });

  it("searches report codes, titles and locations with filters and bounded stable pagination", async () => {
    const marker = `Filter ${suffix}`;
    const rows = await Promise.all(Array.from({ length: 17 }, (_, index) => makeReport({
      title: `${marker} ${index}`, address: `Terminal ${suffix}`,
      createdAt: new Date("2026-08-12T12:00:00Z"), publicationStatus: "HIDDEN",
    })));
    const query = {
      q: marker, publication: "HIDDEN", category: categoryId, province: provinceId, regency: regencyId,
      verification: "PENDING", handling: "NOT_STARTED", from: "2026-08-12", to: "2026-08-12",
    };
    const first = await listAdminReports(actor(superAdmin), query, "reports");
    const second = await listAdminReports(actor(verifier), { ...query, page: "2" }, "reports");
    assert.equal(first.page.count, 17);
    assert.equal(first.items.length, 15);
    assert.equal(second.items.length, 2);
    assert.equal(new Set([...first.items, ...second.items].map((row) => row.id)).size, 17);
    assert.deepEqual((await listAdminReports(actor(superAdmin), { q: rows[0]!.publicCode }, "reports")).items.map((row) => row.id), [rows[0]!.id]);
    assert.equal((await listAdminReports(actor(superAdmin), { q: `Terminal ${suffix}` }, "reports")).page.count, 17);
    assert.equal((await listAdminReports(actor(superAdmin), { q: marker, to: "2026-08-11" }, "reports")).page.count, 0);
  });

  it("uses the incoming host when Next normalizes a loopback request URL", () => {
    const request = (host: string, origin: string) => new NextRequest("http://127.0.0.1:3000/api/admin/admins", {
      headers: { host, origin },
    });
    assert.equal(isSameOrigin(request("127.0.0.1:3000", "http://127.0.0.1:3000")), true);
    assert.equal(isSameOrigin(request("127.0.0.1:3000", "http://localhost:3000")), false);
    assert.equal(isSameOrigin(request("127.0.0.1:3000", "https://example.test")), false);
    assert.equal(isSameOrigin(request("example.test@127.0.0.1:3000", "http://127.0.0.1:3000")), false);
  });

  it("scopes operator reports, detail, counts and history to their own assignments", async () => {
    const current = actor(operator);
    assert.deepEqual((await listAdminReports(current, { operator: otherOperator.adminId }, "reports")).items.map((row) => row.id), [own.id]);
    assert.equal(await getAdminReport(current, foreign.id), null);
    assert.equal((await getAdminReport(current, own.id))?.id, own.id);
    assert.equal((await getAdminReport(actor(verifier), foreign.id))?.id, foreign.id);
    assert.equal((await getAdminReport(actor(superAdmin), "invalid-id")), null);
    await assert.rejects(listAdminReports(current, {}, "verification"), ForbiddenAdminError);
    await assert.rejects(listAdminReports(actor(verifier), {}, "handling"), ForbiddenAdminError);
    const overview = await getDashboardOverview(current);
    assert.equal(overview.groups.reduce((sum, group) => sum + group._count._all, 0), 1);
    assert.equal(overview.pendingComments, null);
    const active = await listDashboardAssignments(current, {});
    const history = await listDashboardAssignments(current, { view: "history" });
    assert.deepEqual(active.items.map((row) => row.report.id), [own.id]);
    assert.equal(history.items.length, 2);
    assert.ok(history.items.every(({ admin }) => admin.id === operator.adminId));
    await assert.rejects(listDashboardAssignments(actor(verifier), {}), ForbiddenAdminError);
  });

  it("filters the M4 moderation queue, preserves public visibility and detects stale status decisions", async () => {
    const fixture = await prisma.comment.create({
      data: { reportId: own.id, guestId, displayName: "Warga", content: `Komentar ${suffix}` },
    });
    const queue = (status: string, cookie: string) => comments(new NextRequest(`${origin}/api/admin/comments?status=${status}`, {
      headers: { cookie },
    }), undefined);
    assert.equal((await queue("PENDING", operatorCookie)).status, 403);
    assert.equal((await queue("invalid", verifierCookie)).status, 400);
    assert.ok((await (await queue("PENDING", verifierCookie)).json()).data.items.some((item: { id: string }) => item.id === fixture.id));
    assert.equal((await getPublicComments(own.publicCode, undefined, 10))?.items.length, 0);
    const decide = (action: string, expectedStatus: string, cookie = verifierCookie) => moderate(new NextRequest(
      `${origin}/api/admin/comments/${fixture.id}/moderate`, {
        method: "PATCH", headers: { cookie, origin, "content-type": "application/json" },
        body: JSON.stringify({ action, expectedStatus }),
      },
    ), { params: Promise.resolve({ commentId: fixture.id }) });
    assert.equal((await decide("reject", "PENDING", operatorCookie)).status, 403);
    assert.equal((await decide("reject", "PENDING")).status, 200);
    assert.equal((await decide("approve", "PENDING")).status, 409);
    assert.ok((await (await queue("REJECTED", verifierCookie)).json()).data.items.some((item: { id: string }) => item.id === fixture.id));
    assert.equal((await decide("approve", "REJECTED")).status, 200);
    assert.equal((await getPublicComments(own.publicCode, undefined, 10))?.items.length, 1);
    assert.equal((await decide("hide", "APPROVED")).status, 200);
    assert.equal((await getPublicComments(own.publicCode, undefined, 10))?.items.length, 0);
    assert.ok((await (await queue("HIDDEN", superCookie)).json()).data.items.some((item: { id: string }) => item.id === fixture.id));
    assert.equal((await decide("approve", "HIDDEN")).status, 200);
    assert.ok((await (await queue("APPROVED", verifierCookie)).json()).data.items.some((item: { id: string }) => item.id === fixture.id));
  });

  it("pages moderated comments with an anchor that moves between status queues", async () => {
    const [first, second] = await prisma.$transaction([
      prisma.comment.create({ data: { reportId: own.id, guestId, displayName: "A", content: "Pertama", createdAt: new Date("2025-01-01") } }),
      prisma.comment.create({ data: { reportId: own.id, guestId, displayName: "B", content: "Kedua", createdAt: new Date("2025-01-02") } }),
    ]);
    const getQueue = (query: string) => comments(new NextRequest(`${origin}/api/admin/comments?pageSize=1&${query}`, {
      headers: { cookie: verifierCookie },
    }), undefined);
    const initial = (await (await getQueue("status=PENDING")).json()).data;
    assert.equal(initial.items[0].id, first.id);
    await moderate(new NextRequest(`${origin}/api/admin/comments/${first.id}/moderate`, {
      method: "PATCH", headers: { cookie: verifierCookie, origin, "content-type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    }), { params: Promise.resolve({ commentId: first.id }) });
    const next = (await (await getQueue(`status=PENDING&cursor=${encodeURIComponent(initial.nextCursor)}`)).json()).data;
    assert.equal(next.items[0].id, second.id);
  });

  it("exposes only allowlisted audit metadata and rejects unauthorized log access", async () => {
    const sensitive = "never-present-in-rendered-metadata";
    const id = randomUUID();
    await prisma.auditLog.create({
      data: { adminId: superAdmin.adminId, action: "REPORT_HANDLING_UPDATED", entityType: "Report", entityId: own.id,
        metadata: { newStatus: "IN_PROGRESS", reportId: own.id, completionImageId: id, reason: sensitive, token: sensitive } },
    });
    await assert.rejects(listAdminAudit(actor(operator), {}), ForbiddenAdminError);
    await assert.rejects(listAdminAudit(actor(verifier), {}), ForbiddenAdminError);
    const result = await listAdminAudit(actor(superAdmin), { admin: superAdmin.adminId, entity: "Report", action: "REPORT_HANDLING_UPDATED" });
    assert.equal(result.page.count, 1);
    assert.ok(result.items[0]?.metadata.some(({ value }) => value === id));
    assert.equal(JSON.stringify(result.items).includes(sensitive), false);
    assert.deepEqual(safeAuditMetadata({ newStatus: sensitive, reportId: sensitive, role: sensitive }), []);
  });

  function upload(reportId: string, kind: string, cookie: string, type = "image/png", bytes: Uint8Array = png) {
    return uploadImage(new NextRequest(`${origin}/api/admin/reports/${reportId}/images?type=${kind}`, {
      method: "POST", headers: { cookie, origin, "content-type": type },
      body: new Uint8Array(bytes),
    }), { params: Promise.resolve({ reportId }) });
  }

  it("rejects unauthenticated, inactive, forbidden, oversized and invalid image uploads", async () => {
    assert.equal((await upload(own.id, "PROGRESS", "")).status, 401);
    assert.equal((await upload(own.id, "PROGRESS", verifierCookie)).status, 403);
    assert.equal((await upload(foreign.id, "PROGRESS", operatorCookie)).status, 403);
    assert.equal((await upload(randomUUID(), "PROGRESS", superCookie)).status, 404);
    assert.equal((await upload(own.id, "INITIAL", superCookie)).status, 400);
    assert.equal((await upload(own.id, "PROGRESS", superCookie, "image/svg+xml")).status, 400);
    assert.equal((await upload(own.id, "PROGRESS", superCookie, "image/jpeg")).status, 400);
    assert.equal((await upload(own.id, "PROGRESS", superCookie, "image/png", png.subarray(0, 16))).status, 400);
    assert.equal((await upload(own.id, "PROGRESS", superCookie, "image/png", new Uint8Array(MAX_IMAGE_BYTES + 1))).status, 413);

    const inactive = await newAdmin("OPERATOR");
    const cookie = await session(inactive);
    await prisma.admin.update({ where: { id: inactive.adminId }, data: { isActive: false } });
    assert.equal((await upload(own.id, "PROGRESS", cookie)).status, 401);
  });

  it("verifies storage before persistence, serves images privately, and accepts an uploaded completion image", async (t) => {
    const oldEnvironment = Object.fromEntries(Object.keys(storageEnv).map((key) => [key, process.env[key]]));
    Object.assign(process.env, storageEnv);
    t.after(() => {
      for (const [key, value] of Object.entries(oldEnvironment)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    const objects = new Map<string, Headers>();
    let available = false;
    t.mock.method(globalThis, "fetch", async (input: URL, init: RequestInit) => {
      assert.equal(input.hostname, "storage.example.test");
      if (init.method === "PUT") {
        objects.set(input.pathname, new Headers(init.headers));
        return new Response(null, { status: 200 });
      }
      if (init.method === "DELETE") {
        objects.delete(input.pathname);
        return new Response(null, { status: 204 });
      }
      const object = objects.get(input.pathname);
      if (!available || !object) return new Response(null, { status: 404 });
      if (init.method === "HEAD") {
        object.set("content-length", String(png.length));
        return new Response(null, { headers: object });
      }
      return new Response(new Uint8Array(png), { headers: { "content-type": "image/png" } });
    });

    assert.equal((await upload(own.id, "PROGRESS", operatorCookie)).status, 503);
    assert.equal(await prisma.reportImage.count({ where: { reportId: own.id } }), 0);
    assert.equal(objects.size, 0);
    available = true;
    const progress = await upload(own.id, "PROGRESS", operatorCookie);
    const completion = await upload(own.id, "COMPLETION", operatorCookie);
    assert.equal(progress.status, 201);
    assert.equal(completion.status, 201);
    const { data: image } = await completion.json();
    assert.equal("storageKey" in image, false);
    assert.equal(await getPublicImage(image.id), null);
    const read = (reportId: string, cookie: string) => readImage(new NextRequest(
      `${origin}/api/admin/reports/${reportId}/images/${image.id}`, { headers: { cookie } },
    ), { params: Promise.resolve({ reportId, imageId: image.id }) });
    assert.equal((await read(own.id, "")).status, 401);
    assert.equal((await read(foreign.id, superCookie)).status, 404);
    const otherCookie = await session(otherOperator);
    assert.equal((await read(own.id, otherCookie)).status, 404);
    const response = await read(own.id, operatorCookie);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
    const handled = await updateReportHandling(actor(operator), own.id, {
      expectedStatus: "IN_PROGRESS", status: "COMPLETED", completionImageId: image.id,
    });
    assert.equal(handled.handlingStatus, "COMPLETED");
  });

  it("serializes competing Super Admin deactivations and preserves one active account", async () => {
    const other = await newAdmin("SUPER_ADMIN");
    const otherCookie = await session(other);
    const request = (adminId: string, cookie: string) => deactivate(new NextRequest(
      `${origin}/api/admin/admins/${adminId}/deactivate`, { method: "POST", headers: { origin, cookie } },
    ), { params: Promise.resolve({ id: adminId }) });
    assert.equal((await request(other.adminId, verifierCookie)).status, 403);
    assert.equal((await request(superAdmin.adminId.toUpperCase(), superCookie)).status, 400);
    const result = await Promise.all([request(other.adminId, superCookie), request(superAdmin.adminId, otherCookie)]);
    assert.deepEqual(result.map(({ status }) => status).sort(), [200, 403]);
    const ids = [superAdmin.adminId, other.adminId];
    assert.equal(await prisma.admin.count({ where: { id: { in: ids }, isActive: true } }), 1);
    const inactive = await prisma.admin.findFirstOrThrow({ where: { id: { in: ids }, isActive: false } });
    assert.equal(await prisma.session.count({ where: { userId: inactive.userId } }), 0);
  });
});
