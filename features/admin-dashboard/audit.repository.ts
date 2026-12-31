import "server-only";
import { z } from "zod";
import { AdminRole, AssignmentStatus, CommentStatus, HandlingStatus, VerificationStatus } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import type { CurrentAdmin } from "@/lib/auth/admin-session";
import { assertPermission } from "@/lib/authorization/authorization";
import { prisma } from "@/lib/prisma";
import { dateRange, readAuditFilters, readPage, type SearchParams } from "./dashboard-query";

const uuid = z.uuid();
const statuses = new Set<string>([
  ...Object.values(VerificationStatus), ...Object.values(HandlingStatus),
  ...Object.values(AssignmentStatus), ...Object.values(CommentStatus),
]);

export function safeAuditMetadata(value: Prisma.JsonValue) {
  if (!value || Array.isArray(value) || typeof value !== "object") return [];
  const summary: { label: string; value: string }[] = [];
  for (const [key, label] of [
    ["previousStatus", "Sebelumnya"], ["newStatus", "Sekarang"],
    ["previousAssignmentNewStatus", "Penugasan sebelumnya"],
  ] as const) {
    const status = value[key];
    if (typeof status === "string" && statuses.has(status)) summary.push({ label, value: status });
  }
  if (typeof value.role === "string" && Object.values<string>(AdminRole).includes(value.role)) {
    summary.push({ label: "Peran", value: value.role });
  }
  for (const [key, label] of [
    ["reportId", "ID laporan"], ["primaryReportId", "ID laporan utama"],
    ["operatorId", "ID operator"], ["previousOperatorId", "ID operator sebelumnya"],
    ["previousAssignmentId", "ID penugasan sebelumnya"],
    ["completionImageId", "ID foto penyelesaian"], ["imageId", "ID foto"],
  ] as const) {
    const id = uuid.safeParse(value[key]);
    if (id.success) summary.push({ label, value: id.data });
  }
  return summary;
}

export async function listAdminAudit(admin: CurrentAdmin, params: SearchParams) {
  assertPermission(admin, "audit_logs.read");
  const filters = readAuditFilters(params);
  const where = {
    adminId: filters.admin, action: filters.action, entityType: filters.entity,
    createdAt: dateRange(filters.from, filters.to),
  } satisfies Prisma.AuditLogWhereInput;
  const [count, admins, actions, entities] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.admin.findMany({ select: { id: true, user: { select: { name: true } } }, orderBy: { user: { name: "asc" } } }),
    prisma.auditLog.groupBy({ by: ["action"], orderBy: { action: "asc" } }),
    prisma.auditLog.groupBy({ by: ["entityType"], orderBy: { entityType: "asc" } }),
  ]);
  const page = readPage(params, count);
  const rows = await prisma.auditLog.findMany({
    where, skip: page.skip, take: page.take, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true, action: true, entityType: true, entityId: true, createdAt: true, metadata: true,
      admin: { select: { user: { select: { name: true } } } },
    },
  });
  return {
    items: rows.map(({ metadata, entityId, ...row }) => ({
      ...row, entityId: uuid.safeParse(entityId).data, metadata: safeAuditMetadata(metadata),
    })),
    filters, page, admins, actions, entities,
  };
}
