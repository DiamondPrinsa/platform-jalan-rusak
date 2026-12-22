import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { prisma } from "@/lib/prisma";
import { createPublishedReport, getPublicReport, listPublicReports } from "@/features/public-reporting/public-reporting.repository";
import { reportQuerySchema, reportSubmissionSchema } from "@/features/public-reporting/public-reporting.schemas";
import { inspectImage } from "@/features/public-reporting/image-validation";

describe("Public reporting", () => {
  const suffix = randomUUID().slice(0, 8);
  const guestId = randomUUID();
  const provinceId = `m3p-${suffix}`;
  const regencyId = `m3r-${suffix}`;
  const categoryId = randomUUID();
  const reportCodes = [`M3-${suffix}-NEW`, `M3-${suffix}-OLD`, `M3-${suffix}-HID`, `M3-${suffix}-REM`];
  const additionalReportCodes: string[] = [];

  before(async () => {
    await prisma.guest.create({ data: { id: guestId } });
    await prisma.province.create({ data: { id: provinceId, name: `Test Province ${suffix}` } });
    await prisma.regency.create({ data: { id: regencyId, provinceId, name: `Test Regency ${suffix}` } });
    await prisma.damageCategory.create({ data: { id: categoryId, code: `M3-${suffix}`, name: `Test Category ${suffix}` } });
    const base = {
      guestId, categoryId, address: "Jalan Uji Coba", locationSource: "MANUAL" as const,
      provinceId, regencyId, verificationStatus: "PENDING" as const, handlingStatus: "NOT_STARTED" as const,
    };
    await prisma.report.createMany({ data: [
      { ...base, publicCode: reportCodes[0]!, title: "Laporan baru", description: "Deskripsi laporan terbaru", createdAt: new Date("2026-12-13T12:00:00Z") },
      { ...base, publicCode: reportCodes[1]!, title: "Laporan lama", description: "Deskripsi laporan lebih lama", createdAt: new Date("2026-12-12T12:00:00Z") },
      { ...base, publicCode: reportCodes[2]!, title: "Rahasia tersembunyi", description: "Tidak boleh terlihat", publicationStatus: "HIDDEN", createdAt: new Date("2026-12-14T12:00:00Z") },
      { ...base, publicCode: reportCodes[3]!, title: "Sudah dihapus", description: "Tidak boleh terlihat", publicationStatus: "REMOVED", createdAt: new Date("2026-12-14T13:00:00Z") },
    ] });
  });

  after(async () => {
    await prisma.report.deleteMany({ where: { publicCode: { in: reportCodes } } });
    await prisma.report.deleteMany({ where: { publicCode: { in: additionalReportCodes } } });
    await prisma.guest.deleteMany({ where: { id: guestId } });
    await prisma.damageCategory.deleteMany({ where: { id: categoryId } });
    await prisma.regency.deleteMany({ where: { id: regencyId } });
    await prisma.province.deleteMany({ where: { id: provinceId } });
  });

  it("lists only published reports and selects no guest or internal fields", async () => {
    const result = await listPublicReports(reportQuerySchema.parse({ q: `M3-${suffix}` }));
    assert.equal(result.total, 2);
    assert.deepEqual(result.items.map((report) => report.publicCode), [reportCodes[0], reportCodes[1]]);
    const row = result.items[0] as unknown as Record<string, unknown>;
    assert.equal("guestId" in row, false);
    assert.equal("id" in row, false);
    assert.equal("statusHistory" in row, false);
    assert.equal("publicationStatus" in row, false);
  });

  it("applies filters and stable bounded pagination", async () => {
    const filtered = await listPublicReports(reportQuerySchema.parse({ province: provinceId, category: categoryId, q: "baru" }));
    assert.equal(filtered.total, 1);
    assert.equal(filtered.items[0]?.publicCode, reportCodes[0]);
    const first = await listPublicReports(reportQuerySchema.parse({ q: `M3-${suffix}`, page: 1, pageSize: 1 }));
    const second = await listPublicReports(reportQuerySchema.parse({ q: `M3-${suffix}`, page: 2, pageSize: 1 }));
    assert.equal(first.items.length, 1);
    assert.equal(second.items.length, 1);
    assert.notEqual(first.items[0]?.publicCode, second.items[0]?.publicCode);
    const oldest = await listPublicReports(reportQuerySchema.parse({ q: `M3-${suffix}`, sort: "oldest" }));
    assert.equal(oldest.items[0]?.publicCode, reportCodes[1]);
  });

  it("hides non-published reports behind the same not-found result", async () => {
    assert.ok(await getPublicReport(reportCodes[0]!));
    assert.equal(await getPublicReport(reportCodes[2]!), null);
    assert.equal(await getPublicReport(reportCodes[3]!), null);
    assert.equal(await getPublicReport(`M3-unknown-${suffix}`), null);
  });

  it("rejects unsafe filters, invalid coordinate pairs, and duplicate photo references", () => {
    assert.equal(reportQuerySchema.safeParse({ page: "-1", pageSize: "100000" }).success, false);
    const valid = {
      requestId: randomUUID(), title: "Jalan retak di dekat pasar", description: "Kerusakan cukup lebar dan mengganggu pengguna jalan.", categoryId,
      address: "Jalan Uji Coba", landmark: "Pasar", provinceId, regencyId, districtId: "", villageId: "",
      latitude: 91, longitude: 106, locationSource: "MANUAL", accuracyMeters: null,
      images: [{ storageKey: `public-reports/${guestId}/test` }],
    };
    assert.equal(reportSubmissionSchema.safeParse(valid).success, false);
    assert.equal(reportSubmissionSchema.safeParse({ ...valid, latitude: null, longitude: 106 }).success, false);
    assert.equal(reportSubmissionSchema.safeParse({ ...valid, latitude: null, longitude: null, images: [valid.images[0], valid.images[0]] }).success, false);
    const withUntrustedGuestId = reportSubmissionSchema.parse({ ...valid, latitude: null, longitude: null, guestId: randomUUID() });
    assert.equal("guestId" in withUntrustedGuestId, false);
  });

  it("creates published reports and initial image metadata transactionally with idempotent retries", async () => {
    const storageKey = `public-reports/${guestId}/fixture-${suffix}`;
    const input = reportSubmissionSchema.parse({
      requestId: randomUUID(), title: "Lubang besar dekat halte", description: "Lubang lebar menutupi sisi kiri jalan dan mengganggu pengendara.",
      categoryId, address: "Jalan Uji Coba", landmark: "Halte uji", provinceId, regencyId, districtId: "", villageId: "",
      latitude: -6.2, longitude: 106.8, locationSource: "MANUAL", accuracyMeters: null, images: [{ storageKey }],
    });
    const facts = new Map([[storageKey, { mimeType: "image/jpeg", sizeBytes: 1200, width: 640, height: 480 }]]);
    const first = await createPublishedReport(guestId, input, facts);
    additionalReportCodes.push(first.publicCode);
    const retry = await createPublishedReport(guestId, input, facts);
    assert.equal(retry.publicCode, first.publicCode);
    const stored = await prisma.report.findUnique({ where: { publicCode: first.publicCode }, select: { guestId: true, verificationStatus: true, handlingStatus: true, publicationStatus: true, images: { select: { storageKey: true, imageType: true, sizeBytes: true } } } });
    assert.deepEqual(stored, {
      guestId, verificationStatus: "PENDING", handlingStatus: "NOT_STARTED", publicationStatus: "PUBLISHED",
      images: [{ storageKey, imageType: "INITIAL", sizeBytes: 1200 }],
    });
  });

  it("rejects unknown categories and inconsistent geographic hierarchy", async () => {
    const imageFacts = new Map<string, { mimeType: string; sizeBytes: number; width: number; height: number }>();
    const valid = reportSubmissionSchema.parse({
      requestId: randomUUID(), title: "Lubang besar dekat halte", description: "Lubang lebar menutupi sisi kiri jalan dan mengganggu pengendara.",
      categoryId, address: "Jalan Uji Coba", provinceId, regencyId, districtId: "", villageId: "",
      latitude: null, longitude: null, locationSource: "MANUAL", accuracyMeters: null, images: [{ storageKey: `public-reports/${guestId}/test` }],
    });
    await assert.rejects(createPublishedReport(guestId, { ...valid, categoryId: randomUUID() }, imageFacts), /INVALID_CATEGORY/);
    await assert.rejects(createPublishedReport(guestId, { ...valid, regencyId: "unrelated" }, imageFacts), /INVALID_LOCATION_HIERARCHY/);
    await assert.rejects(createPublishedReport(guestId, valid, imageFacts), /INVALID_IMAGE_REFERENCE/);
  });

  it("checks image signatures and dimensions instead of trusting MIME labels", () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    png.set([0x49, 0x48, 0x44, 0x52], 12);
    new DataView(png.buffer).setUint32(16, 320);
    new DataView(png.buffer).setUint32(20, 240);
    assert.deepEqual(inspectImage(png), { mimeType: "image/png", width: 320, height: 240, sizeBytes: 24 });
    assert.equal(inspectImage(new Uint8Array([0, 1, 2, 3])), null);
  });
});
