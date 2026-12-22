import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { ReportQuery } from "./public-reporting.schemas";

const publicReportSelect = {
  publicCode: true,
  title: true,
  description: true,
  address: true,
  landmark: true,
  latitude: true,
  longitude: true,
  locationSource: true,
  accuracyMeters: true,
  verificationStatus: true,
  handlingStatus: true,
  createdAt: true,
  category: { select: { name: true } },
  province: { select: { name: true } },
  regency: { select: { name: true } },
  district: { select: { name: true } },
  village: { select: { name: true } },
  images: {
    where: { imageType: "INITIAL" as const },
    orderBy: { sequence: "asc" as const },
    take: 4,
    select: { id: true, mimeType: true, width: true, height: true, sequence: true },
  },
} satisfies Prisma.ReportSelect;

export async function listPublicReports(query: ReportQuery) {
  const where: Prisma.ReportWhereInput = {
    publicationStatus: "PUBLISHED",
    ...(query.province ? { provinceId: query.province } : {}),
    ...(query.regency ? { regencyId: query.regency } : {}),
    ...(query.category ? { categoryId: query.category } : {}),
    ...(query.verification ? { verificationStatus: query.verification } : {}),
    ...(query.handling ? { handlingStatus: query.handling } : {}),
    ...(query.q ? {
      OR: [
        { publicCode: { contains: query.q, mode: "insensitive" } },
        { title: { contains: query.q, mode: "insensitive" } },
        { address: { contains: query.q, mode: "insensitive" } },
        { landmark: { contains: query.q, mode: "insensitive" } },
      ],
    } : {}),
  };
  const orderBy = query.sort === "oldest"
    ? [{ createdAt: "asc" as const }, { id: "asc" as const }]
    : [{ createdAt: "desc" as const }, { id: "desc" as const }];
  const [items, total] = await prisma.$transaction([
    prisma.report.findMany({
      where, orderBy, take: query.pageSize,
      skip: (query.page - 1) * query.pageSize,
      select: publicReportSelect,
    }),
    prisma.report.count({ where }),
  ]);
  return { items, total, page: query.page, pageSize: query.pageSize, pages: Math.ceil(total / query.pageSize) };
}

export async function getPublicReport(publicCode: string) {
  const report = await prisma.report.findFirst({
    where: { publicCode, publicationStatus: "PUBLISHED" },
    select: {
      ...publicReportSelect,
      statusHistory: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { statusType: true, oldStatus: true, newStatus: true, createdAt: true },
      },
    },
  });
  if (!report) return null;
  const verificationStatuses = new Set(["PENDING", "VERIFIED", "REJECTED", "DUPLICATE"]);
  const handlingStatuses = new Set(["NOT_STARTED", "UNDER_REVIEW", "PROPOSED", "BUDGET_PROPOSED", "BUDGET_APPROVED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]);
  const statusHistory = report.statusHistory.filter((item) => {
    const allowed = item.statusType === "VERIFICATION" ? verificationStatuses : item.statusType === "HANDLING" ? handlingStatuses : null;
    return allowed !== null && allowed.has(item.newStatus) && (!item.oldStatus || allowed.has(item.oldStatus));
  }).reverse();
  return { ...report, statusHistory };
}

export async function getPublicSummary() {
  const where = { publicationStatus: "PUBLISHED" as const };
  const [total, pending, inProgress, completed, latest] = await prisma.$transaction([
    prisma.report.count({ where }),
    prisma.report.count({ where: { ...where, verificationStatus: "PENDING" } }),
    prisma.report.count({ where: { ...where, handlingStatus: { in: ["UNDER_REVIEW", "PROPOSED", "BUDGET_PROPOSED", "BUDGET_APPROVED", "IN_PROGRESS"] } } }),
    prisma.report.count({ where: { ...where, handlingStatus: "COMPLETED" } }),
    prisma.report.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3, select: publicReportSelect }),
  ]);
  return { total, pending, inProgress, completed, latest };
}

export async function createPublishedReport(guestId: string, input: import("./public-reporting.schemas").ReportSubmission, imageFacts: Map<string, { mimeType: string; sizeBytes: number; width: number; height: number }>) {
  const category = await prisma.damageCategory.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } });
  if (!category) throw new Error("INVALID_CATEGORY");

  const [regency, district, village] = await Promise.all([
    prisma.regency.findFirst({ where: { id: input.regencyId, provinceId: input.provinceId }, select: { id: true } }),
    input.districtId ? prisma.district.findFirst({ where: { id: input.districtId, regencyId: input.regencyId }, select: { id: true } }) : null,
    input.villageId && input.districtId ? prisma.village.findFirst({ where: { id: input.villageId, districtId: input.districtId }, select: { id: true } }) : null,
  ]);
  const province = await prisma.province.findUnique({ where: { id: input.provinceId }, select: { id: true } });
  if (!province || !regency || (input.districtId && !district) || (input.villageId && !village)) throw new Error("INVALID_LOCATION_HIERARCHY");
  if ((input.latitude === null) !== (input.longitude === null)) throw new Error("INVALID_COORDINATES");

  const images = input.images.map(({ storageKey }) => {
    const facts = imageFacts.get(storageKey);
    if (!facts) throw new Error("INVALID_IMAGE_REFERENCE");
    return { storageKey, imageType: "INITIAL" as const, ...facts };
  });
  const token = createHash("sha256").update(`${guestId}:${input.requestId}`).digest("hex").slice(0, 16).toUpperCase();
  const publicCode = `JLR-${new Date().getUTCFullYear()}-${token}`;

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.report.findUnique({ where: { publicCode }, select: { publicCode: true, guestId: true } });
      if (existing) {
        if (existing.guestId !== guestId) throw new Error("REPORT_IDEMPOTENCY_CONFLICT");
        return { publicCode: existing.publicCode };
      }
      const report = await tx.report.create({
      data: {
        publicCode, guestId, categoryId: category.id,
        title: input.title, description: input.description,
        address: input.address, landmark: input.landmark || null,
        latitude: input.latitude, longitude: input.longitude,
        locationSource: input.locationSource, accuracyMeters: input.accuracyMeters,
        provinceId: input.provinceId, regencyId: input.regencyId,
        districtId: input.districtId || null, villageId: input.villageId || null,
        verificationStatus: "PENDING", handlingStatus: "NOT_STARTED", publicationStatus: "PUBLISHED",
        images: { create: images.map((image, sequence) => ({ ...image, sequence })) },
      },
      select: { publicCode: true },
      });
      return report;
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      const existing = await prisma.report.findUnique({ where: { publicCode }, select: { publicCode: true, guestId: true } });
      if (existing?.guestId === guestId) return { publicCode: existing.publicCode };
    }
    throw error;
  }
}

export async function getPublicImage(imageId: string) {
  return prisma.reportImage.findFirst({
    where: { id: imageId, imageType: "INITIAL", report: { publicationStatus: "PUBLISHED" } },
    select: { storageKey: true, mimeType: true },
  });
}

export async function getPublicLookups() {
  const [categories, provinces] = await Promise.all([
    prisma.damageCategory.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, take: 200, select: { id: true, name: true } }),
    prisma.province.findMany({ orderBy: { name: "asc" }, take: 100, select: { id: true, name: true } }),
  ]);
  return { categories, provinces };
}

export async function getPublicFilterOptions() {
  const [categories, provinces, regencies] = await Promise.all([
    prisma.damageCategory.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, take: 200, select: { id: true, name: true } }),
    prisma.province.findMany({ orderBy: { name: "asc" }, take: 100, select: { id: true, name: true } }),
    prisma.regency.findMany({ orderBy: [{ name: "asc" }, { id: "asc" }], take: 1000, select: { id: true, name: true, province: { select: { name: true } } } }),
  ]);
  return { categories, provinces, regencies };
}

export async function getRegions(level: "regencies" | "districts" | "villages", parentId: string) {
  if (level === "regencies") return prisma.regency.findMany({ where: { provinceId: parentId }, orderBy: { name: "asc" }, take: 1000, select: { id: true, name: true } });
  if (level === "districts") return prisma.district.findMany({ where: { regencyId: parentId }, orderBy: { name: "asc" }, take: 1000, select: { id: true, name: true } });
  return prisma.village.findMany({ where: { districtId: parentId }, orderBy: { name: "asc" }, take: 1000, select: { id: true, name: true } });
}
