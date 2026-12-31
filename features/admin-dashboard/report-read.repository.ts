import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { ACTIVE_ASSIGNMENT_STATUSES, assertPermission, hasPermission } from "@/lib/authorization/authorization";
import { prisma } from "@/lib/prisma";
import { reportIdSchema } from "@/features/admin-workflows/workflow.schemas";
import { dateRange, readAssignmentStatus, readPage, readReportFilters, type SearchParams } from "./dashboard-query";

const activeAssignment = { status: { in: [...ACTIVE_ASSIGNMENT_STATUSES] } } satisfies Prisma.ReportAssignmentWhereInput;
const assignedAdmin = { select: { id: true, user: { select: { name: true } } } } satisfies Prisma.AdminDefaultArgs;
const region = { select: { name: true } };

export function reportScope(admin: CurrentAdmin): Prisma.ReportWhereInput {
  assertPermission(admin, "reports.read");
  return admin.role === "OPERATOR" ? { assignments: { some: { adminId: admin.id, ...activeAssignment } } } : {};
}

export function reportSearch(q: string): Prisma.ReportWhereInput[] {
  const contains = { contains: q, mode: "insensitive" } as const;
  return [
    { publicCode: contains }, { title: contains }, { address: contains }, { landmark: contains },
    { province: { name: contains } }, { regency: { name: contains } },
    { district: { name: contains } }, { village: { name: contains } },
  ];
}

export async function listAdminReports(admin: CurrentAdmin, params: SearchParams, mode: "reports" | "verification" | "handling" | "unassigned") {
  if (mode === "verification") assertPermission(admin, "reports.verify");
  if (mode === "handling") assertPermission(admin, "reports.update_handling");
  if (mode === "unassigned") assertPermission(admin, "reports.assign");
  const filters = readReportFilters(params);
  const canAssign = hasPermission(admin, "reports.assign");
  const where: Prisma.ReportWhereInput = {
    AND: [
      reportScope(admin),
      {
        verificationStatus: mode === "verification" ? "PENDING" : mode === "handling" ? "VERIFIED" : filters.verification,
        handlingStatus: filters.handling,
        publicationStatus: admin.role !== "OPERATOR" ? filters.publication : undefined,
        categoryId: filters.category,
        provinceId: filters.province,
        regencyId: filters.regency,
        createdAt: dateRange(filters.from, filters.to),
        OR: filters.q ? reportSearch(filters.q) : undefined,
        assignments: mode === "unassigned"
          ? { none: activeAssignment }
          : canAssign && filters.operator ? { some: { ...activeAssignment, adminId: filters.operator } } : undefined,
      },
    ],
  };
  const page = readPage(params, await prisma.report.count({ where }));
  const items = await prisma.report.findMany({
    where, skip: page.skip, take: page.take,
    orderBy: [{ createdAt: mode === "verification" ? "asc" : "desc" }, { id: "desc" }],
    select: {
      id: true, publicCode: true, title: true, createdAt: true, address: true,
      verificationStatus: true, handlingStatus: true, publicationStatus: true,
      category: region, province: region, regency: region,
      assignments: { where: activeAssignment, take: 1, select: { admin: assignedAdmin } },
    },
  });
  return { items, page, filters };
}

export async function getReportFilterOptions(admin: CurrentAdmin) {
  assertPermission(admin, "reports.read");
  const [categories, provinces, regencies, operators] = await Promise.all([
    prisma.damageCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.province.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.regency.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    hasPermission(admin, "reports.assign") ? listActiveOperators(admin) : [],
  ]);
  return { categories, provinces, regencies, operators };
}

export async function listActiveOperators(admin: CurrentAdmin) {
  assertPermission(admin, "reports.assign");
  return prisma.admin.findMany({
    where: { role: "OPERATOR", isActive: true },
    select: assignedAdmin.select,
    orderBy: [{ user: { name: "asc" } }, { id: "asc" }],
  });
}

export async function getAdminReport(admin: CurrentAdmin, rawId: string) {
  const scope = reportScope(admin);
  const parsed = reportIdSchema.safeParse(rawId);
  if (!parsed.success) return null;
  const report = await prisma.report.findFirst({
    where: { id: parsed.data, ...scope },
    select: {
      id: true, publicCode: true, title: true, description: true, address: true, landmark: true,
      createdAt: true, latitude: true, longitude: true, locationSource: true, accuracyMeters: true,
      category: region, province: region, regency: region, district: region, village: region,
      verificationStatus: true, handlingStatus: true, publicationStatus: true, duplicateOfId: true,
      images: { orderBy: [{ imageType: "asc" }, { sequence: "asc" }, { createdAt: "asc" }], select: { id: true, imageType: true, createdAt: true } },
      assignments: {
        where: admin.role === "OPERATOR" ? { adminId: admin.id } : undefined,
        orderBy: [{ assignedAt: "desc" }, { id: "desc" }],
        select: { id: true, admin: assignedAdmin, status: true, assignedAt: true, completedAt: true },
      },
      statusHistory: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, createdAt: true, statusType: true, oldStatus: true, newStatus: true, notes: true, admin: assignedAdmin },
      },
      duplicates: { where: scope, orderBy: { createdAt: "desc" }, select: { id: true, publicCode: true, title: true } },
    },
  });
  if (!report) return null;
  const primary = report.duplicateOfId ? await prisma.report.findFirst({
    where: { id: report.duplicateOfId, ...scope },
    select: { id: true, publicCode: true, title: true },
  }) : null;
  const { duplicateOfId: _duplicateId, ...visible } = report;
  return { ...visible, primary };
}

export async function listPrimaryReports(admin: CurrentAdmin, reportId: string, term?: string) {
  assertPermission(admin, "reports.mark_duplicate");
  return prisma.report.findMany({
    where: {
      id: { not: reportId }, duplicateOfId: null, verificationStatus: { not: "DUPLICATE" },
      OR: term ? reportSearch(term) : undefined,
    },
    take: 15, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, publicCode: true, title: true },
  });
}

export async function listDashboardAssignments(admin: CurrentAdmin, params: SearchParams) {
  assertPermission(admin, admin.role === "OPERATOR" ? "reports.read" : "reports.assign");
  const status = readAssignmentStatus(params);
  const history = params.view === "history";
  const where: Prisma.ReportAssignmentWhereInput = {
    ...(!history ? activeAssignment : {}),
    adminId: admin.role === "OPERATOR" ? admin.id : undefined,
    AND: status ? [{ status }] : undefined,
  };
  const page = readPage(params, await prisma.reportAssignment.count({ where }));
  const items = await prisma.reportAssignment.findMany({
    where, skip: page.skip, take: page.take, orderBy: [{ assignedAt: "desc" }, { id: "desc" }],
    select: {
      id: true, status: true, assignedAt: true, completedAt: true, admin: assignedAdmin,
      report: { select: {
        id: true, publicCode: true, title: true, address: true, handlingStatus: true, regency: region, province: region,
      } },
    },
  });
  return { items, page, status };
}

export async function getDashboardOverview(admin: CurrentAdmin) {
  const scope = reportScope(admin);
  const canAssign = hasPermission(admin, "reports.assign");
  const canModerate = hasPermission(admin, "comments.moderate");
  const [groups, awaiting, pendingComments, activity] = await Promise.all([
    prisma.report.groupBy({ where: scope, by: ["verificationStatus", "handlingStatus", "publicationStatus"], _count: { _all: true } }),
    canAssign ? prisma.report.count({ where: { verificationStatus: "VERIFIED", assignments: { none: activeAssignment } } }) : null,
    canModerate ? prisma.comment.count({ where: { status: "PENDING" } }) : null,
    prisma.reportStatusHistory.findMany({
      where: { report: scope }, take: 8, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, createdAt: true, statusType: true, newStatus: true, report: { select: { id: true, publicCode: true, title: true } } },
    }),
  ]);
  return { groups, awaiting, pendingComments, activity };
}

export async function getAdminImage(admin: CurrentAdmin, reportId: string, imageId: string) {
  return prisma.reportImage.findFirst({
    where: { id: imageId, reportId, report: reportScope(admin) },
    select: { storageKey: true, mimeType: true },
  });
}
